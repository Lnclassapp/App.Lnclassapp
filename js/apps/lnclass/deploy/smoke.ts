// L'application mise en ligne, vue de l'extérieur : ce qu'un visiteur sans compte doit voir, et ce qui doit lui rester fermé.
// node deploy/smoke.ts [adresse]. Aucun code d'accès, aucune écriture : on peut le relancer sans rien changer.
// S'arrête en erreur au premier écart.
import { strict as assert } from "node:assert"

const url = process.argv[2] ?? "https://staging.lnclass.com"
const step = (text: string) => console.log(`ok  ${text}`)

async function get(path: string, status = 200): Promise<Response> {
  const response = await fetch(new URL(path, url), { redirect: "manual", signal: AbortSignal.timeout(20_000) })
  assert.equal(response.status, status, `${path} : ${status} attendu, ${response.status} reçu`)
  return response
}

function header(response: Response, name: string, expected: RegExp): void {
  const value = response.headers.get(name) ?? ""
  assert.match(value, expected, `${new URL(response.url).pathname}, ${name} : « ${value} »`)
}

await get("/up")
step("le serveur répond")

for (const path of ["/", "/login", "/student", "/teacher", "/blog", "/niveaux", "/mission", "/confidentialite"]) {
  const page = await get(path)
  header(page, "content-type", /^text\/html/)
  header(page, "cache-control", /private/)
  assert.match(await page.text(), /<html[^>]* lang="fr"/, `${path} : page en français attendue`)
}
step("les pages publiques s'affichent")

const home = await get("/")
const files = new Set((await home.text()).match(/\/(assets|images)\/[^"'?)\s\\]+/g))
for (const extension of ["js", "css"])
  assert.ok(
    [...files].some((file) => file.endsWith(`.${extension}`)),
    `/ : aucun fichier .${extension}`,
  )
for (const path of [...files, "/favicon.ico", "/offline.html"]) {
  const file = await get(path)
  header(file, "cache-control", /public, max-age=31536000/)
  assert.ok((await file.arrayBuffer()).byteLength > 0, `${path} : vide`)
}
step(`les ${files.size} fichiers de l'accueil et la page hors ligne sont servis`)

const manifest = (await (await get("/manifest.json")).json()) as { start_url?: string; icons?: { src: string }[] }
assert.ok(manifest.start_url, "manifeste : start_url manquant")
const icons = manifest.icons ?? []
assert.ok(icons.length > 0, "manifeste : aucune icône")
for (const icon of icons) header(await get(icon.src), "content-type", /^image\//)
header(await get("/service-worker.js"), "content-type", /javascript/)
step("l'application peut s'installer sur un téléphone")

header(home, "content-security-policy", /default-src 'self'/)
header(home, "content-security-policy", /script-src [^;]*'nonce-/)
header(home, "content-security-policy", /frame-ancestors 'none'/)
header(home, "strict-transport-security", /max-age=\d{8}/)
header(home, "x-content-type-options", /^nosniff$/)
header(home, "x-frame-options", /^SAMEORIGIN$/)
header(home, "referrer-policy", /^strict-origin-when-cross-origin$/)
step("les en-têtes de sécurité sont là")

header(home, "x-robots-tag", /noindex/)
assert.match(await (await get("/robots.txt")).text(), /^Disallow: \/$/m, "/robots.txt : tout doit être fermé aux moteurs de recherche")
step("les moteurs de recherche sont tenus dehors")

for (const path of ["/teams", "/profile", "/school-admin/classrooms"]) {
  const target = new URL((await get(path, 302)).headers.get("location") ?? "", url)
  assert.equal(target.pathname, "/login", `${path} : renvoi vers la connexion attendu`)
}
assert.deepEqual(await (await get("/api/teams/schools", 401)).json(), { redirect: "/login" }, "/api/teams/schools")
step("les espaces privés demandent une connexion")

await get("/cette-page-n-existe-pas", 404)
assert.deepEqual(await (await get("/api/cette-route-n-existe-pas", 404)).json(), { error: "not_found" }, "/api : adresse inconnue")
step("une adresse inconnue répond « introuvable »")
