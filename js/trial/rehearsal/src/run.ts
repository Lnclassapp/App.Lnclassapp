import { mkdtempSync } from "node:fs"
import { connect } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { activeRecordEncryption, cookieJar, keyGenerator } from "@lnclass/rails-compat"
import pg from "pg"
import { checkCards, checkTotp } from "../../dry-run/src/secrets.ts"
import { countPins, countSessions } from "../../dry-run/src/shapes.ts"
import {
  borrowAccount,
  copyOf,
  home,
  mustBeClosed,
  openVisitors,
  ROLES,
  type SignIn,
  signInToNode,
  signInToRails,
  signOut,
  type Visitor,
} from "./accounts.ts"
import { COPY_NAME, countRows, type Rows, shrunk, total } from "./copy.ts"
import { CAUSES, type Cause, causeOf, line, type Numbers, RehearsalError, type Step } from "./lines.ts"
import { NodeApp } from "./node-app.ts"
import { Browser, pause, waitUp } from "./web.ts"

const TIMEOUTS = { restored: 1200, rails: 300 }
/** Une adresse d'Internet, sans nom à résoudre : si elle répond, une notification ou un e-mail pourrait partir. */
const OUTSIDE = { host: "1.1.1.1", port: 443 }

export type Rehearsal = {
  env: NodeJS.ProcessEnv
  print: (text: string) => void
  outside?: { host: string; port: number }
}

export const rehearse = async ({ env, print, outside = OUTSIDE }: Rehearsal): Promise<boolean> => {
  const setting = (name: string): string => env[name] ?? ""
  const rails = setting("RAILS_URL")
  const host = setting("APP_HOSTS")
  const directory = setting("APP_DIRECTORY")
  const database = { host: setting("PGHOST"), port: env.PGPORT ?? "5432", user: setting("PGUSER"), name: setting("PGDATABASE") }
  const node = new NodeApp({
    directory,
    scratch: mkdtempSync(join(tmpdir(), "repetition-")),
    port: Number(env.NODE_PORT ?? 8081),
    database,
  })
  const secretKeyBase = setting("SECRET_KEY_BASE")
  const jar = cookieJar(keyGenerator(secretKeyBase))
  const client = new pg.Client({ ...connection(database), statement_timeout: 120_000 })
  client.on("error", () => undefined) // la requête suivante échoue et le dit

  let [steps, failures] = [0, 0]
  const step = async (name: Step, work: () => Promise<Numbers>): Promise<boolean> => {
    steps++
    const start = performance.now()
    const seconds = (): number => (performance.now() - start) / 1000
    try {
      const numbers = await work()
      print(line(name, true, { secondes: seconds(), ...numbers }))
      return true
    } catch (error) {
      failures++
      const numbers = error instanceof RehearsalError ? error.numbers : {}
      print(line(name, false, { secondes: seconds(), ...numbers }, causeOf(error)))
      return false
    }
  }
  const end = async (): Promise<boolean> => {
    await node.stop().catch(() => undefined) // le conteneur s'arrête juste après
    await client.end().catch(() => undefined)
    print(line("fin", failures === 0, { etapes: steps, echecs: failures }))
    return failures === 0
  }

  // Sans ces étapes, rien de ce qui suit n'a de sens : on s'arrête.
  if (!(await step("reseau-ferme", () => mustBeUnreachable(outside)))) return end()
  if (!(await step("sauvegarde", () => restored({ ...database, name: env.VERDICT_DATABASE ?? "postgres" })))) return end()
  let before: Rows = new Map()
  const counted = await step("lignes-avant", async () => {
    await client.connect()
    const { rows } = await client.query<{ name: string }>("select current_database() as name")
    if (!COPY_NAME.test(rows[0]?.name ?? "")) throw new RehearsalError("ecart")
    before = await countRows(client)
    return { tables: before.size, lignes: total(before) }
  })
  if (!counted) return end()
  const booted = await step("rails-demarre", async () => {
    await waitUp(rails, TIMEOUTS.rails)
    return {}
  })
  if (!booted) return end()

  const ciphers = activeRecordEncryption({
    primaryKey: setting("ACTIVE_RECORD_ENCRYPTION_PRIMARY_KEY"),
    deterministicKey: setting("ACTIVE_RECORD_ENCRYPTION_DETERMINISTIC_KEY"),
    keyDerivationSalt: setting("ACTIVE_RECORD_ENCRYPTION_KEY_DERIVATION_SALT"),
  })
  await step("cartes", async () => {
    const cards = await checkCards(client, ciphers.deterministic)
    const numbers = { total: cards.total, lisibles: cards.readable, conformes: cards.same_ciphertext }
    if (cards.readable !== cards.total) throw new RehearsalError("cle", numbers)
    return whole(cards.expected_shape === cards.total && cards.same_ciphertext === cards.total, numbers)
  })
  await step("seconds-facteurs", async () => {
    const totp = await checkTotp(client, ciphers.randomized)
    const numbers = { total: totp.total, lisibles: totp.readable, conformes: totp.expected_shape }
    if (totp.readable !== totp.total) throw new RehearsalError("cle", numbers)
    return whole(totp.expected_shape === totp.total, numbers)
  })
  await step("sessions", async () => {
    const { total: all, live, expected_shape } = await countSessions(client)
    return whole(expected_shape === live, { total: all, vivantes: live, conformes: expected_shape })
  })
  await step("codes-secrets", async () => {
    const pins = await countPins(client)
    const good = pins.expected_shape + pins.other_cost
    return whole(good === pins.total && pins.total > 0, { total: pins.total, conformes: good })
  })

  // Le contenu d'une page ne se compare pas ici (tools/compare le fait sur des données inventées) : seulement où elle mène.
  let visitors: Visitor[] = []
  const paths = new Map<Visitor, string>()
  const pages = (name: Step, server: string) =>
    step(name, async () => {
      if (visitors.length === 0) visitors = await openVisitors(client, host, secretKeyBase, jar)
      const numbers: Numbers = {}
      let failure: RehearsalError | null = null
      for (const visitor of visitors) {
        try {
          const path = await home(visitor.browser, server)
          if (path !== (paths.get(visitor) ?? path)) throw new RehearsalError("ecart")
          paths.set(visitor, path)
          const kind = ROLES[visitor.role]
          numbers[kind] = (numbers[kind] ?? 0) + 1
        } catch (error) {
          failure ??= error instanceof RehearsalError ? error : new RehearsalError(causeOf(error))
        }
      }
      if (visitors.length === 0) throw new RehearsalError("compte")
      if (failure) throw new RehearsalError(failure.cause, { ...failure.numbers, ...numbers })
      return numbers
    })

  // Une personne connectée avant la bascule, et qui le reste jusqu'au bout.
  const kept = new Browser(host)
  let credentials: Awaited<ReturnType<typeof borrowAccount>> | null = null
  const account = async () => (credentials ??= await borrowAccount(client, directory))
  const switchTo = (name: Step, change: () => Promise<string>) =>
    step(name, async () => {
      await home(kept, await change())
      return {}
    })
  const toNode = async (): Promise<string> => {
    await node.start(0)
    return node.url
  }
  /** Connexion écrite par l'un et lue par l'autre ; déconnexion écrite par l'autre et lue par le premier. */
  const crossed = (name: Step, signIn: SignIn, writer: string, reader: string) =>
    step(name, async () => {
      const browser = new Browser(host)
      await signIn(browser, writer, await account())
      const path = await home(browser, writer)
      if ((await home(browser, reader)) !== path) throw new RehearsalError("ecart")
      const former = copyOf(host, browser)
      await signOut(browser, reader)
      await mustBeClosed(former, writer, path)
      return {}
    })

  await pages("pages-rails", rails)
  await step("connexion-rails", async () => {
    await signInToRails(kept, rails, await account())
    await home(kept, rails)
    return {}
  })
  if (await switchTo("bascule-vers-node", toNode)) {
    await pages("pages-node", node.url)
    await crossed("ecrit-node-lu-rails", signInToNode, node.url, rails)
    await crossed("ecrit-rails-lu-node", signInToRails, rails, node.url)
  }
  await switchTo("retour-a-rails", async () => {
    await node.stop()
    return rails
  })
  await pages("pages-rails-retour", rails)
  if (await switchTo("seconde-bascule", toNode)) await pages("pages-node-retour", node.url)
  await step("lignes-apres", async () => {
    const after = await countRows(client)
    const numbers = { tables: after.size, lignes: total(after), tables_en_baisse: shrunk(before, after) }
    return whole(numbers.tables_en_baisse === 0, numbers, "ecart")
  })
  // En dernier : les tâches de fond peuvent effacer ce qui a expiré.
  await step("taches-node", async () => {
    await node.stop()
    await node.start(1)
    await pause(10_000)
    if (!node.alive) throw new RehearsalError("arret")
    const { rows } = await client.query<{ n: string }>("select count(*) as n from pg_tables where schemaname = 'lnclass_js_jobs'")
    if (Number(rows[0]?.n) === 0) throw new RehearsalError("schema")
    await node.stop()
    return {}
  })
  return end()
}

const whole = (complete: boolean, numbers: Numbers, cause: Cause = "forme"): Numbers => {
  if (!complete) throw new RehearsalError(cause, numbers)
  return numbers
}

const connection = (database: { host: string; port: string; user: string; name: string }): pg.ClientConfig => ({
  host: database.host,
  port: Number(database.port),
  user: database.user,
  database: database.name,
  ...(process.env.PGPASSWORD ? { password: process.env.PGPASSWORD } : {}),
})

const mustBeUnreachable = (target: { host: string; port: number }): Promise<Numbers> =>
  new Promise((resolve, reject) => {
    const socket = connect({ ...target, timeout: 5000 })
    const closed = (): void => {
      socket.destroy()
      resolve({})
    }
    socket.on("connect", () => {
      socket.destroy()
      reject(new RehearsalError("ouvert"))
    })
    socket.on("timeout", closed)
    socket.on("error", closed)
  })

type Restored = { cause: string | null; age_minutes: number; taille_mo: number; secondes: number }
/** Le service « restore » écrit son verdict à côté de la copie, dans la base « postgres » : une seule ligne, des nombres. */
const restored = async (database: Parameters<typeof connection>[0]): Promise<Numbers> => {
  const end = performance.now() + TIMEOUTS.restored * 1000
  while (performance.now() < end) {
    const found = await lookUp(database)
    if (found) {
      const numbers = { age_minutes: found.age_minutes, taille_mo: found.taille_mo, secondes: found.secondes }
      if (found.cause !== null) throw new RehearsalError(CAUSES.find((cause) => cause === found.cause) ?? "autre", numbers)
      return numbers
    }
    await pause(1000)
  }
  throw new RehearsalError("delai")
}
const lookUp = async (database: Parameters<typeof connection>[0]): Promise<Restored | undefined> => {
  const client = new pg.Client(connection(database))
  client.on("error", () => undefined)
  try {
    await client.connect()
    const { rows } = await client.query<Restored>("select cause, age_minutes, taille_mo, secondes from restauration")
    return rows[0]
  } catch {
    return undefined // pas encore prêt
  } finally {
    await client.end().catch(() => undefined)
  }
}
