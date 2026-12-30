// Une image de chaque écran, au téléphone et sur ordinateur, pour les relire. Jamais commitées.
import { mkdirSync, writeFileSync } from "node:fs"
import type { Page } from "playwright"
import { startStage } from "../../api/test/stage.ts"
import { COMPUTER, createPhone, PHONE, type Screen } from "./phone.ts"
import * as steps from "./steps.ts"

const OUT = process.env.CAPTURES ?? "/tmp/lnclass-captures"
const DIST = new URL("../dist-app/client", import.meta.url).pathname
mkdirSync(OUT, { recursive: true })

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"

async function tour(name: string, screen: Screen) {
  const server = await startStage(DIST)
  const phone = createPhone(screen)
  const shot = async (page: Page, title: string, fullPage = false) => {
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    await page.waitForTimeout(250)
    // Par CDP : la capture de Playwright remettrait l'écran à une image par point.
    const session = await page.context().newCDPSession(page)
    const { cssContentSize, cssVisualViewport } = await session.send("Page.getLayoutMetrics")
    const { pageX: x, pageY: y } = cssVisualViewport
    const area = fullPage ? { x: 0, y: 0, height: cssContentSize.height } : { x, y, height: screen.height }
    const clip = { ...area, width: screen.width, scale: 2 }
    const { data } = await session.send("Page.captureScreenshot", { clip, captureBeyondViewport: fullPage })
    writeFileSync(`${OUT}/${name}-${title}.png`, Buffer.from(data, "base64"))
    await session.detach()
  }
  const page = await phone.open(server.url)
  await page.locator("#contact").waitFor()
  await shot(page, "01-connexion")
  await page.locator("#contact").fill("0700000001")
  await page.getByRole("button", { name: "Continuer" }).click()
  await steps.typePin(page, "11")
  await shot(page, "02-code")
  await steps.typePin(page, "11")
  await page.locator("#sign-in-problem").waitFor()
  await shot(page, "03-code-refuse")
  await steps.typePin(page, "2580")
  await page.getByRole("heading", { name: "Bonjour Awa" }).waitFor()
  await shot(page, "04-accueil")
  await page.getByRole("button", { name: "Mon compte" }).click()
  await shot(page, "05-compte")
  await page.getByRole("button", { name: "Fermer" }).click()

  for (const [lesson, title] of [
    [/vecteur/i, "vecteurs"],
    [/thal/i, "thales"],
    [/masse/i, "masse"],
  ] as const) {
    await steps.openLesson(page, lesson)
    await shot(page, `06-lecon-${title}`, true)
    await steps.openExercise(page)
    if (title !== "masse") await page.locator("[data-figure-state=ready]").first().waitFor()
    await shot(page, `07-exercice-${title}`, true)
    await page.goto(server.url)
  }
  await steps.openLesson(page, /thal/i)
  await steps.openExercise(page)
  await steps.answerOne(page)
  await page.getByRole("button", { name: "Vérifier ma copie" }).click()
  await shot(page, "08-sans-reponse")
  await page.getByRole("button", { name: "Vérifier quand même" }).click()
  await page.locator("[data-copy-status=synced]").waitFor()
  await shot(page, "09-note-confirmee")

  await steps.shellReady(page)
  await page.goto(server.url)
  await steps.openLesson(page, /thal/i)
  await steps.openExercise(page)
  await server.down()
  await page.evaluate(() => dispatchEvent(new Event("offline")))
  await steps.handIn(page)
  await shot(page, "10-note-provisoire", true)
  await page.getByRole("link", { name: "Retour" }).click()
  await page.locator("[data-copy-status=pending]").waitFor()
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open("lnclass-trial")
      open.onsuccess = () => resolve(open.result)
    })
    const store = db.transaction("copies", "readwrite").objectStore("copies")
    const all = store.getAll()
    await new Promise<void>((resolve) => {
      all.onsuccess = () => {
        const id = "00000000-0000-4000-8000-000000000001"
        store.put({ ...all.result[0], client_copy_id: id, status: "rejected", reason: "stale", server_percent: null }, id).onsuccess = () =>
          resolve()
      }
    })
    db.close()
  })
  await page.reload()
  await page.locator("[data-copy-status=rejected]").waitFor()
  await shot(page, "11-mes-copies", true)
  await page.getByRole("link", { name: "Retour" }).click()
  await page.getByRole("button", { name: "Mon compte" }).click()
  await page.getByRole("button", { name: "Me déconnecter" }).click()
  await page.getByRole("heading", { name: /pas encore envoyée/ }).waitFor()
  await shot(page, "12-deconnexion")
  await page.getByRole("button", { name: "Rester connecté" }).click()
  await server.up()
  await page.goto(`${server.url}/mesures`)
  await page.getByText(/Au serveur/).waitFor()
  await shot(page, "13-mesures", true)
  await page.goto(`${server.url}/adresse-inconnue`)
  await shot(page, "14-introuvable")
  if (screen.mobile) {
    const session = await phone.context().newCDPSession(page)
    await session.send("Emulation.setUserAgentOverride", { userAgent: IPHONE })
    // Safari n'envoie jamais cet événement ; notre Chromium déguisé, si.
    await page.addInitScript(() => addEventListener("beforeinstallprompt", (event) => event.stopImmediatePropagation(), true))
    await page.goto(server.url)
    await page.getByRole("button", { name: "Installer" }).click()
    await shot(page, "15-iphone")
  }
  if (phone.problems.length > 0) console.log(name, phone.problems)
  await phone.throwAway()
  await server.throwAway()
}

await tour("390", PHONE)
await tour("1280", COMPUTER)
console.log(`images : ${OUT}`)
