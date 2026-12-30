import { randomBytes, randomInt } from "node:crypto"
import { createRequire } from "node:module"
import { join } from "node:path"
import { type CookieJar, keyGenerator, secretDigest } from "@lnclass/rails-compat"
import type { ClientBase } from "pg"
import { RehearsalError } from "./lines.ts"
import { Browser } from "./web.ts"

export const ROLES = { student: "eleves", teacher: "enseignants", school_admin: "directions", team: "equipe" } as const
export type Role = keyof typeof ROLES
export type Visitor = { role: Role; browser: Browser }

/** Les comptes vus le plus récemment, cinq par rôle : une vraie page d'accueil a un vrai passé. L'équipe entre avec son second facteur. */
const RECENT = `
  select users.id, users.role from users
  where users.role = $1 and users.anonymized_at is null
    and (users.role <> 'team' or exists (select 1 from totp_credentials t where t.user_id = users.id and t.confirmed_at is not null))
  order by (select max(last_seen_at) from sessions where sessions.user_id = users.id) desc nulls last, users.id
  limit 5`

/** Ouvre une session par compte dans la copie, avec un cookie signé comme Rails le signe. Aucun code secret n'est lu. */
export const openVisitors = async (client: ClientBase, host: string, secretKeyBase: string, jar: CookieJar): Promise<Visitor[]> => {
  const digests = secretDigest(keyGenerator(secretKeyBase))
  const visitors: Visitor[] = []
  for (const role of Object.keys(ROLES) as Role[]) {
    const { rows } = await client.query<{ id: string }>(RECENT, [role])
    for (const { id } of rows) {
      const token = randomBytes(32).toString("base64url")
      await client.query(
        `insert into sessions (user_id, token_digest, created_at, last_seen_at, second_factor_verified_at)
         values ($1, $2, now() at time zone 'utc', now() at time zone 'utc', case when $3 then now() at time zone 'utc' end)`,
        [id, digests.digest(token), role === "team"],
      )
      visitors.push({ role, browser: new Browser(host, new Map([["session_token", jar.writeSigned("session_token", token)]])) })
    }
  }
  return visitors
}

export type Credentials = { contact: string; pin: string }

/** Un compte de la copie reçoit un code secret au hasard : on peut alors se connecter pour de vrai, sans connaître celui de la personne. */
export const borrowAccount = async (client: ClientBase, directory: string): Promise<Credentials> => {
  const { hash } = createRequire(join(directory, "package.json"))("@node-rs/bcrypt") as {
    hash: (text: string, options: { cost: number; version: string }) => Promise<string>
  }
  const pin = String(randomInt(1000, 10_000))
  const { rows } = await client.query<{ contact: string }>(
    `update users set pin_digest = $1 where id = (
       select id from users where role = 'student' and anonymized_at is null and contact is not null order by created_at desc, id limit 1
     ) returning contact`,
    [await hash(pin, { cost: 12, version: "2a" })],
  )
  if (!rows[0]) throw new RehearsalError("compte")
  return { contact: rows[0].contact, pin }
}

const LOGIN = "/login"
const isLogin = (path: string): boolean => path.startsWith(LOGIN) || path === "/"

/** Une connexion refusée redirige aussi : seul le cookie d'une nouvelle session fait foi. */
const mustBeOpen = (browser: Browser, status: number, expected: readonly number[]): void => {
  if (!expected.includes(status)) throw new RehearsalError("statut", { statut: status })
  if (!browser.cookies.has("session_token")) throw new RehearsalError("session")
}

export type SignIn = (browser: Browser, server: string, credentials: Credentials) => Promise<void>
/** Comme la page de Rails : un formulaire et son jeton. */
export const signInToRails: SignIn = async (browser, server, { contact, pin }) => {
  const page = await browser.get(server, LOGIN)
  if (page.status !== 200) throw new RehearsalError("statut", { statut: page.status })
  mustBeOpen(browser, await browser.post(server, "/session", { "session[contact]": contact, "session[pin]": pin }), [302, 303])
}
/** Comme la page de Node. */
export const signInToNode: SignIn = async (browser, server, credentials) => {
  mustBeOpen(browser, await browser.postJson(server, "/api/session", credentials), [200])
}

/** L'accueil du compte, ou un échec : `session` quand le serveur renvoie à la connexion. */
export const home = async (browser: Browser, server: string): Promise<string> => {
  const page = await browser.get(server, "/")
  if (page.status !== 200) throw new RehearsalError("statut", { statut: page.status })
  if (isLogin(page.path)) throw new RehearsalError("session")
  return page.path
}

/** Le bouton « Se déconnecter » de la dernière page de Rails lue. Node l'accepte aussi : la page était ouverte avant la bascule. */
export const signOut = async (browser: Browser, server: string): Promise<void> => {
  const status = await browser.post(server, "/session", { _method: "delete" })
  if (status !== 303 && status !== 302) throw new RehearsalError("statut", { statut: status })
}

/** L'autre serveur doit refuser la session fermée : on lui rend les cookies d'avant la déconnexion. */
export const mustBeClosed = async (browser: Browser, server: string, path: string): Promise<void> => {
  const page = await browser.get(server, path)
  if (!isLogin(page.path)) throw new RehearsalError("session")
}
export const copyOf = (host: string, browser: Browser): Browser => new Browser(host, new Map(browser.cookies))
