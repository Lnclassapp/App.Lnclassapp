// Preuve en direct, dans les deux sens, par HTTP. Demande Ruby : voir ../rails/README.md.
import { randomBytes, randomInt } from "node:crypto"
import {
  cookieJar,
  csrfToken,
  ensureCsrfSecret,
  formCsrfToken,
  keyGenerator,
  newSession,
  putFlash,
  readCsrfSecret,
  readSession,
  takeFlash,
  verifiedRequest,
  writeSession,
} from "../../src/index.ts"
import { vectors } from "../vectors.ts"
import { startRails } from "./rails-server.ts"

const jar = cookieJar(keyGenerator(vectors.secret_key_base))
const rails = await startRails()
let failures = 0
const check = (label: string, passed: boolean): void => {
  console.log(`${passed ? "OUI" : "NON"}  ${label}`)
  if (!passed) failures++
}
const tokensOf = (html: string): string[] =>
  [...html.matchAll(/name="(?:csrf-token" content|authenticity_token" value)="([^"]+)"/g)].map((match) => match[1] ?? "")
const notice = (html: string): string | undefined => /<p id="notice">(.*?)<\/p>/.exec(html)?.[1]
const forms = { method: "POST", path: "/forms" }

try {
  // Rails écrit, Node relit.
  const page = await rails.call({ method: "GET", path: "/form" })
  const session = readSession(jar, page.session)
  const [meta = "", postForm = "", patchForm = ""] = tokensOf(page.body)
  const accepts = (method: string, path: string, formToken: string, origin = rails.baseUrl): boolean =>
    verifiedRequest(session, { method, path, baseUrl: rails.baseUrl, origin, formToken, headerToken: undefined })
  check("Node accepte le jeton de la page Rails", accepts("POST", "/forms", meta))
  check(
    "Node accepte les jetons des deux formulaires Rails",
    accepts("POST", "/forms", postForm) && accepts("PATCH", "/forms/%C3%A9%20a", patchForm),
  )
  check("Node refuse le jeton d'un formulaire sur l'autre", !accepts("PATCH", "/forms/%C3%A9%20a", postForm))

  const sent = await rails.call({ ...forms, session: page.session, form: { authenticity_token: postForm } })
  const { flash } = takeFlash(readSession(jar, sent.session) ?? newSession())
  check("témoin : Rails accepte son propre formulaire (200)", sent.status === 200)
  check("Node lit le flash écrit par Rails", flash.get("notice") === "Écrit par <Rails>")

  // Node écrit, Rails relit.
  const mine = ensureCsrfSecret({ ...newSession(), actor: "node-é" })
  const cookie = writeSession(jar, mine.session)
  const token = csrfToken(mine.secret)
  const byField = await rails.call({ ...forms, session: cookie, form: { authenticity_token: token } })
  check(
    "Rails accepte la session et le jeton de Node, en champ (200)",
    byField.status === 200 && JSON.parse(byField.body).actor === "node-é",
  )
  const byHeader = await rails.call({ ...forms, session: cookie, headers: { "x-csrf-token": token, origin: rails.baseUrl } })
  check("Rails accepte le jeton de Node en en-tête, avec Origin (200)", byHeader.status === 200)
  const one = formCsrfToken(mine.secret, { action: "/forms/%C3%A9%20a", method: "patch" })
  const patched = await rails.call({ method: "PATCH", path: "/forms/%C3%A9%20a", session: cookie, headers: { "x-csrf-token": one } })
  const overridden = await rails.call({
    method: "POST",
    path: "/forms/%C3%A9%20a",
    session: cookie,
    form: { _method: "patch", authenticity_token: one },
  })
  check("Rails accepte le jeton de formulaire de Node, _method compris (200)", patched.status === 200 && overridden.status === 200)

  const refused = async (label: string, headers: Record<string, string>, raw: string | undefined = cookie): Promise<void> => {
    const reply = await rails.call({ ...forms, session: raw, headers })
    check(`Rails refuse : ${label} (${reply.status})`, reply.status === 422)
  }
  await refused("aucun jeton", {})
  await refused("jeton altéré", { "x-csrf-token": `${token.slice(0, -2)}${token.endsWith("AA") ? "BB" : "AA"}` })
  await refused("jeton d'un autre formulaire", { "x-csrf-token": one })
  await refused("jeton d'une autre session", { "x-csrf-token": meta })
  await refused("autre site", { "x-csrf-token": token, origin: "https://pirate.test" })
  await refused("origine « null »", { "x-csrf-token": token, origin: "null" })
  await refused(
    "cookie de session altéré",
    { "x-csrf-token": token },
    cookie.replace(/^./, (first) => (first === "A" ? "B" : "A")),
  )

  const shown = await rails.call({
    method: "GET",
    path: "/form",
    session: writeSession(jar, putFlash(mine.session, { notice: "Écrit par Node" })),
  })
  check("Rails affiche le flash de Node", notice(shown.body) === "Écrit par Node")
  check("... une seule fois", notice((await rails.call({ method: "GET", path: "/form", session: shown.session })).body) === "")
  check(
    "la session de Node garde son secret après Rails",
    readCsrfSecret(readSession(jar, shown.session) ?? newSession())?.equals(mine.secret) === true,
  )

  // Même verdict des deux côtés sur des jetons tirés au hasard, bons et mauvais.
  const total = 400
  let same = 0
  let accepted = 0
  for (let n = 0; n < total; n++) {
    const headerToken = randomToken(mine.secret)
    const verdict = verifiedRequest(mine.session, {
      ...forms,
      baseUrl: rails.baseUrl,
      origin: undefined,
      formToken: undefined,
      headerToken,
    })
    const { status } = await rails.call({ ...forms, session: cookie, headers: { "x-csrf-token": headerToken } })
    if ((status === 200) === verdict && (status === 200 || status === 422)) same++
    if (verdict) accepted++
  }
  check(
    `même verdict sur ${same}/${total} jetons au hasard, dont ${accepted} acceptés`,
    same === total && accepted > 50 && accepted < total - 50,
  )
} finally {
  await rails.stop()
}
console.log(failures === 0 ? "Tout est compatible." : `${failures} contrôle(s) en échec.`)
process.exitCode = failures === 0 ? 0 : 1

function randomToken(secret: Buffer): string {
  const good = csrfToken(secret)
  const masked = Buffer.from(good, "base64url")
  const variants = [
    good,
    `${good}==`,
    masked.toString("base64"),
    secret.toString("base64url"),
    formCsrfToken(secret, { action: "/forms", method: "post" }),
    formCsrfToken(secret, { action: "/autre", method: "post" }),
    `${good}=`,
    `${good}A`,
    good.slice(0, randomInt(1, good.length)),
    good.replace(/.$/, "~"),
    `${good.slice(0, 40)} ${good.slice(41)}`,
    randomBytes(randomInt(1, 80)).toString("base64url"),
    randomBytes(64).toString("base64"),
    // Dernier caractère dont les bits perdus changent : même octets, autre écriture.
    good.replace(/.$/, (last) => ({ A: "B", Q: "R", g: "h", w: "x" })[last] ?? last),
  ]
  return variants[randomInt(variants.length)] ?? good
}
