// Une base vide devient l'application prête, en une fois ; une coupure ne laisse rien ; un second passage ne touche à rien.
import { spawn } from "node:child_process"
import { join } from "node:path"
import { afterAll, afterEach, beforeAll, expect, it } from "vitest"
import { config } from "#server/config.ts"
import { accessTable, drawPins, isGuessable, OPENED } from "./accesses.ts"
import { prepare } from "./prepare.ts"
import { emptyDatabase, everyRow, freshServer, query, relations } from "./support.ts"

const cleanups: (() => Promise<void> | void)[] = []
beforeAll(() => void cleanups.push(freshServer()))
afterEach(async () => {
  while (cleanups.length > 1) await cleanups.pop()?.()
})
afterAll(() => cleanups.pop()?.())

async function database(): Promise<string> {
  const { url, drop } = await emptyDatabase()
  cleanups.push(drop)
  return url
}

/** Le programme tel que le serveur le lance. */
function run(url: string, args: string[] = [], env: Record<string, string> = {}) {
  const { encryption, secretKeyBase, storage } = config()
  const child = spawn(process.execPath, [join(import.meta.dirname, "main.ts"), ...args], {
    env: {
      PATH: process.env.PATH,
      NODE_ENV: "production",
      RAILWAY_ENVIRONMENT_NAME: "Staging",
      DATABASE_URL: url,
      SECRET_KEY_BASE: secretKeyBase,
      ACTIVE_RECORD_ENCRYPTION_PRIMARY_KEY: encryption.primaryKey,
      ACTIVE_RECORD_ENCRYPTION_DETERMINISTIC_KEY: encryption.deterministicKey,
      ACTIVE_RECORD_ENCRYPTION_KEY_DERIVATION_SALT: encryption.keyDerivationSalt,
      ACTIVE_STORAGE_SERVICE: "local",
      STORAGE_ROOT: storage.root,
      ...env,
    },
  })
  let output = ""
  child.stdout.on("data", (chunk) => (output += chunk))
  child.stderr.on("data", (chunk) => (output += chunk))
  const done = new Promise<{ code: number | null; output: string }>((resolve) => child.on("close", (code) => resolve({ code, output })))
  return { child, done }
}

it("base vide : prête et accès affichés une fois ; ensuite rien ne change, sauf --renew", async () => {
  const url = await database()
  const first = await run(url).done
  expect(first.output).toMatch(/PREPARATION OK : \d+ lignes, 10 fichiers/)
  expect(first.code).toBe(0)
  const codes = (output: string) =>
    [...output.matchAll(/^\S.* {2}(01000\d{5}) {2}(\d{4})$/gm)].map(([, contact, pin]) => `${contact} ${pin}`)
  expect(codes(first.output)).toHaveLength(OPENED.length)

  const rows = await everyRow(url)
  const second = await run(url).done
  expect(second).toEqual({ code: 0, output: "PREPARATION OK : base déjà prête, rien n'a changé\n" })
  expect(await everyRow(url)).toEqual(rows)

  const renewed = await run(url, ["--renew"]).done
  expect(renewed.code).toBe(0)
  expect(codes(renewed.output).map((line) => line.split(" ")[0])).toEqual(codes(first.output).map((line) => line.split(" ")[0]))
  expect(codes(renewed.output)).not.toEqual(codes(first.output))
})

it.each(["schema", "data", "keys", "files"] as const)(
  "coupure après l'étape « %s » : la base reste vide, la reprise réussit",
  async (stop) => {
    const url = await database()
    const cut = prepare(url, {
      onStep: (step) => {
        if (step === stop) throw new Error("coupure")
      },
    })
    await expect(cut).rejects.toThrow("coupure")
    expect(await relations(url)).toBe(0)
    expect((await prepare(url)).status).toBe("prepared")
    expect((await prepare(url)).status).toBe("ready")
  },
)

it("processus tué en plein chargement : la base reste vide, le redémarrage réussit", async () => {
  const url = await database()
  const { child, done } = run(url)
  const isWorking = async () =>
    (
      await query(
        url,
        "SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND granted AND database = (SELECT oid FROM pg_database WHERE datname = current_database())",
      )
    ).length > 0
  while (!(await isWorking())) await new Promise((resolve) => setTimeout(resolve, 20))
  await new Promise((resolve) => setTimeout(resolve, 400))
  child.kill("SIGKILL")
  expect(await done).toEqual({ code: null, output: "" })
  await expect.poll(isWorking).toBe(false)
  expect(await relations(url)).toBe(0)
  expect((await run(url).done).code).toBe(0)
})

it("deux préparations en même temps : une seule remplit la base", async () => {
  const url = await database()
  const done = await Promise.all([prepare(url), prepare(url)])
  expect(done.map(({ status }) => status).sort()).toEqual(["prepared", "ready"])
})

it("une base qui a déjà des tables sans la marque est refusée, intacte", async () => {
  const url = await database()
  await query(url, "CREATE TABLE users AS SELECT 'à quelqu''un' AS name")
  const { code, output } = await run(url).done
  expect(code).toBe(1)
  expect(output).toContain("rien n'a été écrit")
  expect(await everyRow(url)).toEqual(['users: ("à quelqu\'un")'])
})

it("une base prête sur un autre schéma est refusée, intacte, même avec --renew", async () => {
  const url = await database()
  await prepare(url)
  await query(url, "UPDATE preparation.done SET schema_sha256 = 'autre'")
  const rows = await everyRow(url)
  for (const args of [[], ["--renew"]]) {
    const { code, output } = await run(url, args).done
    expect(code).toBe(1)
    expect(output).toContain("PREPARATION ECHEC : schema.sql a changé")
    expect(output).toContain("Rien n'a été écrit")
  }
  expect(await everyRow(url)).toEqual(rows)
})

it("refuse la production, un environnement de développement et une option inconnue", async () => {
  const url = await database()
  expect((await run(url, [], { RAILWAY_ENVIRONMENT_NAME: "Production", ACTIVE_STORAGE_SERVICE: "local" }).done).code).toBe(1)
  expect((await run(url, [], { NODE_ENV: "development" }).done).output).toContain("NODE_ENV=production attendu")
  expect((await run(url, ["--reset"]).done).output).toContain("--renew")
  expect(await relations(url)).toBe(0)
})

it("les codes tirés sont distincts et ne se devinent pas", () => {
  expect(["1111", "1234", "9876", "2468"].map(isGuessable)).toEqual([true, true, true, true])
  expect(["1357", "0420", "9012"].map(isGuessable)).toEqual([false, false, false])
  const pins = drawPins(500)
  expect(new Set(pins).size).toBe(500)
  expect(pins.every((pin) => /^\d{4}$/.test(pin) && !isGuessable(pin))).toBe(true)
  expect(accessTable([{ role: "Élève", name: "Awa", contact: "0100012345", pin: "0420" }]).split("\n")[1]).toMatch(
    /^Élève +Awa +0100012345 +0420$/,
  )
})
