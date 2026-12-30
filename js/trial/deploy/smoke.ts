// Le parcours du porteur, contre la vraie API et une vraie base, sur cette machine : le « téléphone » ne sort pas de localhost.
// node trial/deploy/smoke.ts [adresse] ; SMOKE_ACCOUNT=<contact>:<code> si les codes ne sont pas ceux du dépôt.
import { strict as assert } from "node:assert"
import { createPhone, PHONE } from "../app/e2e/phone.ts"
import { AWA, handIn, openExercise, openLesson, shellReady, signIn } from "../app/e2e/steps.ts"

const url = process.argv[2] ?? "http://localhost:4100"
const [contact = AWA?.contact, pin = AWA?.pin] = process.env.SMOKE_ACCOUNT?.split(":") ?? []
if (!AWA || !contact || !pin) throw new Error("SMOKE_ACCOUNT : <contact>:<code> attendu")

const phone = createPhone()
const step = (text: string) => console.log(`ok  ${text}`)
try {
  const up = await fetch(new URL("/up", url))
  assert.equal(up.status, 200, "/up")
  step("le serveur et sa base répondent")

  const page = await phone.open(url)
  await signIn(page, { ...AWA, contact, pin })
  await shellReady(page)
  const visible = await page.evaluate(() => document.cookie)
  assert.equal(visible, "", "la page ne voit pas le cookie de session")
  step("connexion, app gardée sur le téléphone")

  await openLesson(page, /thal/i)
  await openExercise(page)
  await page.context().setOffline(true)
  await handIn(page)
  await page.reload()
  await page.locator("#copy-handed-in").waitFor()
  await page.goto(new URL("/copies", url).href)
  await page.locator("[data-copy-status=pending]").first().waitFor()
  step("copie rendue sans réseau, retrouvée après rechargement")

  await page.context().setOffline(false)
  await page.locator("[data-copy-status=pending]").waitFor({ state: "detached" })
  assert.equal(await page.locator("[data-copy-status=rejected]").count(), 0, "copie refusée")
  assert.ok((await page.locator("[data-copy-status=synced]").count()) > 0)
  step("copie envoyée au retour du réseau")

  await page.goto(new URL("/mesures", url).href)
  const copies = page.locator("#measure-copies")
  await copies.getByRole("button", { name: "Rendre 10 copies" }).click()
  await copies.getByText(/sur 10…/).waitFor()
  await copies.getByRole("button", { name: "Rendre 10 copies" }).waitFor({ timeout: 60_000 })
  await copies.getByRole("button", { name: "Vérifier mes copies" }).waitFor()
  assert.equal(await copies.locator("[data-verdict]").getAttribute("data-verdict"), "ok", await copies.innerText())
  step((await copies.getByText("Au serveur").innerText()).replaceAll("\n", " "))

  const wide = await page.evaluate(() => document.documentElement.scrollWidth)
  assert.ok(wide <= PHONE.width, `« Mesures » déborde du téléphone : ${wide} px`)
  await page.getByRole("button", { name: "Envoyer le rapport" }).click()
  await page.locator("#report-status").getByText("Rapport envoyé").waitFor()
  step("rapport reçu")
  assert.deepEqual(phone.problems, [], "erreurs vues dans la console")
} finally {
  await phone.throwAway()
}
