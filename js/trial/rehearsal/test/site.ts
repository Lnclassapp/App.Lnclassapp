import { randomBytes } from "node:crypto"
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs"
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import { join } from "node:path"
import { text } from "node:stream/consumers"
import { cookieJar, keyGenerator, secretDigest } from "@lnclass/rails-compat"
import pg from "pg"

/** Tient lieu de Rails et de Node : il lit les sessions dans la base et bavarde. Chaque page, chaque en-tête et son journal citent la personne. */
export const site = (database: pg.ClientConfig, secretKeyBase: string): Server => {
  const pool = new pg.Pool(database)
  const jar = cookieJar(keyGenerator(secretKeyBase))
  const digests = secretDigest(keyGenerator(secretKeyBase))
  const person = async (request: IncomingMessage) => {
    const cookie = /session_token=([^;]+)/.exec(request.headers.cookie ?? "")?.[1]
    const token = cookie && jar.readSigned("session_token", cookie)
    if (typeof token !== "string") return undefined
    const { rows } = await pool.query(
      "select users.*, sessions.id as session from users join sessions on user_id = users.id where token_digest = $1",
      [digests.digest(token)],
    )
    return rows[0]
  }
  const answer = async (request: IncomingMessage, response: ServerResponse) => {
    const body = await text(request)
    const to = (location: string, headers = {}) => response.writeHead(303, { location, ...headers }).end()
    if (request.url === "/up") return response.end()
    const found = await person(request)
    console.log(found, request.headers.cookie, body)
    console.error(new Error(JSON.stringify(found)))
    if (request.method === "POST" && body.includes("_method=delete")) {
      await pool.query("delete from sessions where id = $1", [found.session])
      return to("/login")
    }
    if (request.method === "POST") {
      const contact = /\b07\d{8}\b/.exec(body)?.[0]
      const token = randomBytes(32).toString("base64url")
      await pool.query(
        `insert into sessions (user_id, token_digest, created_at, last_seen_at)
         select id, $1, now() at time zone 'utc', now() at time zone 'utc' from users where contact = $2`,
        [digests.digest(token), contact],
      )
      response.setHeader("set-cookie", `session_token=${jar.writeSigned("session_token", token)}; Path=/; HttpOnly`)
      return request.url === "/api/session" ? response.end(JSON.stringify({ contact })) : to("/")
    }
    if (request.url === "/" && found) return to(`/${found.role}`, { "x-person": found.contact })
    if (request.url !== "/login" && !found) return to("/login")
    response.end(`<meta name="csrf-token" content="jeton"> ${JSON.stringify(found)}`)
  }
  // Une panne cite la ligne refusée, comme une page d'erreur bavarde.
  return createServer((request, response) => {
    answer(request, response).catch((error) => {
      console.error(error)
      response.writeHead(500).end(JSON.stringify(error))
    })
  })
}

/** Un dossier d'application comme celui de l'image : le rôle, le serveur, bcrypt. */
export const nodeFolder = (directory: string): void => {
  for (const folder of ["deploy", "src/server", "node_modules/@node-rs"]) mkdirSync(join(directory, folder), { recursive: true })
  writeFileSync(join(directory, "package.json"), '{ "type": "module" }')
  symlinkSync(new URL("../node_modules/@node-rs/bcrypt", import.meta.url).pathname, join(directory, "node_modules/@node-rs/bcrypt"))
  writeFileSync(
    join(directory, "deploy/role.ts"),
    'import { writeFileSync } from "node:fs"\nwriteFileSync(process.env.ROLE_PASSWORD_FILE, "aucun")\nconsole.log(process.env)\n',
  )
  writeFileSync(join(directory, "src/server/main.ts"), `import ${JSON.stringify(new URL("node.ts", import.meta.url).href)}\n`)
}
