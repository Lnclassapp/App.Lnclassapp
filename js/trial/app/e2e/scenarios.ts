import { strict as assert } from "node:assert"
import type { Stage } from "./run.ts"
import * as steps from "./steps.ts"

type Scenario = (stage: Stage) => Promise<void>
const { AWA, KOFFI, until } = steps

const received = async ({ server }: Stage) => (await server.copies()).map((copy) => copy.client_copy_id)

export const scenarios: Record<string, Scenario> = {
  "leçon, exercice, rendue sans réseau, relancée sans réseau, puis envoyée": async (stage) => {
    const { phone, server } = stage
    const page = await phone.open(server.url)
    await steps.signIn(page, AWA)
    await steps.shellReady(page)
    await steps.openLesson(page, /thal/i)
    assert.ok((await page.locator(".lesson-html .katex").count()) > 0, "formules rendues par le serveur")
    await steps.openExercise(page)
    await steps.answerOne(page)

    await server.down()
    await steps.handIn(page)
    assert.equal(await page.locator("#copy-provisional").innerText(), "Provisoire")
    await page.reload()
    await page.locator("#copy-provisional").waitFor()
    await page.getByRole("link", { name: "Retour" }).click()
    await page.locator("[data-copy-status=pending]").waitFor()
    await page.getByText("1 copie partira").waitFor()
    assert.equal((await server.copies()).length, 0)

    await server.up()
    await page.evaluate(() => dispatchEvent(new Event("online")))
    await page.locator("[data-copy-status=synced]").waitFor()
    assert.deepEqual(
      await received(stage),
      (await steps.storedCopies(page)).map((copy) => copy.client_copy_id),
    )
  },

  "app tuée puis rouverte sans réseau : accueil, leçon et exercice sont là": async ({ phone, server }) => {
    const page = await phone.open(server.url)
    await steps.signIn(page, AWA)
    await steps.shellReady(page)
    await steps.openLesson(page, /thal/i)
    // L'exercice n'a jamais été ouvert : il vient avec la leçon.
    await until("exercice gardé avec sa leçon", () => server.requests.some((line) => line.endsWith("/pack")))
    await page.waitForTimeout(300)
    await phone.kill()
    await server.down()

    const again = await phone.open(`${server.url}/?source=app`)
    await again.getByRole("heading", { name: "Bonjour Awa" }).waitFor()
    await steps.openLesson(again, /thal/i)
    await steps.openExercise(again)
    await again.locator("[data-figure-state=ready] [data-point]").first().waitFor()
  },

  "réseau qui ne répond jamais : l'app s'ouvre et la copie se rend sans attendre": async ({ phone, server }) => {
    const page = await phone.open(server.url)
    await steps.signIn(page, AWA)
    await steps.shellReady(page)
    await steps.openLesson(page, /thal/i)
    await steps.openExercise(page)
    await phone.close()
    server.hang(true)
    const started = Date.now()
    const again = await phone.open("about:blank")
    await again.goto(server.url, { waitUntil: "commit" })
    await again.getByRole("heading", { name: "Bonjour Awa" }).waitFor()
    await steps.openLesson(again, /thal/i)
    await steps.openExercise(again)
    await steps.handIn(again)
    assert.ok(Date.now() - started < 8_000, "aucune attente du réseau (il coupe à 20 s)")
    server.hang(false)
  },

  "app tuée en plein exercice : les réponses reviennent": async ({ phone, server }) => {
    const page = await phone.open(server.url)
    await steps.signIn(page, AWA)
    await steps.shellReady(page)
    await steps.openLesson(page, /thal/i)
    await steps.openExercise(page)
    const before = await page.locator("#copy-counter").innerText()
    await steps.answerOne(page)
    const after = await page.locator("#copy-counter").innerText()
    assert.notEqual(after, before)
    await page.waitForTimeout(200)
    const { pathname } = new URL(page.url())
    await phone.kill()
    await server.down()
    const again = await phone.open(server.url + pathname)
    await until("réponses revenues", async () => (await again.locator("#copy-counter").innerText()) === after)
    assert.ok(await again.locator("li[id^=question-] input[type=radio]").first().isChecked())
  },

  "app fermée : le service worker envoie la copie au retour du réseau": async ({ phone, server }) => {
    const page = await phone.open(server.url)
    await steps.signIn(page, AWA)
    await steps.shellReady(page)
    await steps.openLesson(page, /thal/i)
    await steps.openExercise(page)
    await server.down()
    await steps.handIn(page)
    const tags = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready
      return "sync" in registration ? (registration.sync as { getTags(): Promise<string[]> }).getTags() : null
    })
    assert.deepEqual(tags, ["lnclass-trial-copies"], "envoi en arrière-plan demandé")

    // Une page vide garde le navigateur ouvert ; aucune page de l'app ne l'est plus.
    const other = await phone.blank()
    const session = await phone.context().newCDPSession(other)
    const registrations: { registrationId: string; scopeURL: string }[] = []
    session.on("ServiceWorker.workerRegistrationUpdated", (event) => registrations.push(...event.registrations))
    await session.send("ServiceWorker.enable")
    await until("service worker connu", () => registrations.length > 0)
    await page.close()
    await server.up()
    const registrationId = registrations[0]?.registrationId ?? ""
    await session.send("ServiceWorker.dispatchSyncEvent", {
      origin: server.url,
      registrationId,
      tag: "lnclass-trial-copies",
      lastChance: false,
    })
    await until("copie reçue sans page ouverte", async () => (await server.copies()).length === 1)

    const again = await phone.open(`${server.url}/copies`)
    await again.locator("[data-copy-status=synced]").waitFor()
    assert.equal(server.requests.filter((line) => line === "POST /api/v1/offline_copies").length, 1, "un seul envoi")
  },

  "nouvelle version pendant un exercice : rien ne se recharge, puis « Mettre à jour »": async ({ phone, server, second }) => {
    const page = await phone.open(server.url)
    await steps.signIn(page, AWA)
    await steps.shellReady(page)
    await steps.openLesson(page, /vecteur/i)
    await steps.openExercise(page)
    await steps.answerOne(page)
    await page.evaluate(() => Object.assign(window, { sameplace: true }))

    server.deploy(second)
    await page.evaluate(async () => void (await (await navigator.serviceWorker.ready).update()))
    await until("nouvelle version en attente", () => page.evaluate(async () => (await navigator.serviceWorker.ready).waiting !== null))
    assert.equal(await page.locator("#update-banner").count(), 0, "aucun bandeau pendant l'exercice")
    // Un écran jamais ouvert : son fichier n'existe plus au serveur, l'ancienne version doit encore l'avoir.
    await steps.handIn(page)
    await page.getByRole("link", { name: "Retour" }).click()
    await page.getByRole("link", { name: /Mesures/ }).click()
    await page.getByRole("heading", { name: "Mesures de l'essai" }).waitFor()
    await page.getByText("essai ·").waitFor()
    assert.equal(await page.evaluate(() => "sameplace" in window), true, "jamais rechargée")

    await page.locator("#update-banner").getByRole("button", { name: "Mettre à jour" }).click()
    await page.getByText("suivante ·").waitFor()
    assert.equal(await page.evaluate(() => "sameplace" in window), false)
    await until("copie toujours là", async () => (await steps.storedCopies(page)).length === 1)
  },

  "nouvelle version, sans rien toucher : elle s'applique au lancement suivant": async ({ phone, server, second }) => {
    const page = await phone.open(server.url)
    await steps.signIn(page, AWA)
    await steps.shellReady(page)
    server.deploy(second)
    await page.evaluate(async () => void (await (await navigator.serviceWorker.ready).update()))
    await until("en attente", () => page.evaluate(async () => (await navigator.serviceWorker.ready).waiting !== null))
    await phone.kill()
    await server.down()
    const again = await phone.open(`${server.url}/mesures`)
    // Chrome active la version en attente quand plus aucune page ne tient l'ancienne : au plus tard au lancement d'après.
    const version = async () => /(essai|suivante) ·/.exec(await again.locator("#measure-phone").innerText())?.[1]
    await again.locator("#measure-phone").waitFor()
    const first = await version()
    if (first !== "suivante") await again.reload()
    await again.getByText("suivante ·").waitFor()
    await until("anciens fichiers rangés", async () => {
      await again.reload()
      return again.evaluate(async () => (await caches.keys()).length === 1)
    })
  },

  "téléphone partagé : les copies d'Awa attendent Awa": async (stage) => {
    const { phone, server } = stage
    const page = await phone.open(server.url)
    await steps.signIn(page, AWA)
    await steps.shellReady(page)
    await steps.openLesson(page, /thal/i)
    await steps.openExercise(page)
    await server.down()
    await steps.handIn(page)
    await page.goto(server.url)
    await page.getByRole("button", { name: "Mon compte" }).click()
    await page.getByRole("button", { name: "Me déconnecter" }).click()
    await page.getByRole("heading", { name: "1 copie n'est pas encore envoyée" }).waitFor()
    await page.getByRole("button", { name: "Me déconnecter quand même" }).click()
    await page.locator("#contact").waitFor()

    await server.up()
    await steps.signIn(page, KOFFI)
    await page.goto(`${server.url}/copies`)
    await page.getByText("Tu n'as pas encore rendu de copie.").waitFor()
    assert.equal((await server.copies()).length, 0, "rien n'est parti sous le compte de Koffi")
    assert.equal((await steps.storedCopies(page)).length, 1, "la copie d'Awa est toujours sur le téléphone")

    await page.goto(server.url)
    await page.getByRole("button", { name: "Mon compte" }).click()
    await page.getByRole("button", { name: "Me déconnecter" }).click()
    await steps.signIn(page, AWA)
    await until("copie d'Awa envoyée", async () => (await server.copies()).length === 1)
    assert.equal((await server.copies())[0]?.student_public_id, AWA?.public_id)
  },

  "cookie refusé en plein exercice : l'élève rend, se reconnecte, la copie part": async ({ phone, server }) => {
    const page = await phone.open(server.url)
    await steps.signIn(page, AWA)
    await steps.openLesson(page, /thal/i)
    await steps.openExercise(page)
    await server.endSessions()
    await steps.handIn(page)
    await page.locator("#expired-banner").waitFor()
    await page.getByRole("link", { name: "Me reconnecter" }).click()
    await page.getByText("Ta connexion a expiré").first().waitFor()
    await steps.signIn(page, AWA)
    await until("copie envoyée", async () => (await server.copies()).length === 1)
  },

  "stockage refusé : message clair, jamais « Copie rendue »": async ({ phone, server }) => {
    const page = await phone.open(server.url)
    await steps.signIn(page, AWA)
    await steps.openLesson(page, /thal/i)
    await steps.openExercise(page)
    await page.evaluate(() => {
      IDBDatabase.prototype.transaction = () => {
        throw new DOMException("plus de place", "QuotaExceededError")
      }
    })
    await page.getByRole("button", { name: "Vérifier ma copie" }).click()
    await page.getByRole("button", { name: "Vérifier quand même" }).click()
    await page.locator("#copy-not-saved").waitFor()
    assert.match(await page.locator("#copy-not-saved").innerText(), /n'est pas rendue/)
    assert.equal(await page.locator("#copy-handed-in").count(), 0)
    assert.equal((await server.copies()).length, 0)
  },

  "page Mesures : fluidité, 10 copies, comparaison, rapport": async ({ phone, server }) => {
    const page = await phone.open(server.url)
    await steps.signIn(page, AWA)
    await steps.shellReady(page)
    await page.goto(`${server.url}/mesures`)
    await page.locator("#measure-launch [data-verdict=unmeasured]").waitFor()
    await page.getByRole("button", { name: "Tester la fluidité" }).click()
    await page.getByText("images, pire").nth(1).waitFor({ timeout: 30_000 })
    const frames = await page.locator("#measure-frames").innerText()
    console.log(
      `      ${frames
        .split("\n")
        .filter((line) => line.includes("images, pire"))
        .join(" | ")}`,
    )
    assert.equal((frames.match(/images, pire/g) ?? []).length, 2)
    await page.getByRole("button", { name: "Rendre 10 copies" }).click()
    await page.locator("#measure-copies [data-verdict=ok]").waitFor({ timeout: 30_000 })
    assert.equal((await server.copies()).length, 10)
    assert.ok((await server.copies()).every((copy) => copy.percent === 100))
    await page.getByRole("button", { name: "Envoyer le rapport" }).click()
    await page.getByText("Rapport envoyé").waitFor()
    const [report] = await server.reports()
    assert.deepEqual(report?.copies, { kept: 10, on_server: 10, lost: [], duplicated: [], waiting: 0 })
    assert.equal(report?.frames.length, 2)
  },

  "tuée juste après la connexion : Chrome n'a pas écrit le cookie ; l'élève se reconnecte et rien n'est perdu": async ({
    phone,
    server,
  }) => {
    const page = await phone.open(server.url)
    await steps.signIn(page, AWA)
    await steps.shellReady(page)
    await steps.openLesson(page, /thal/i)
    await steps.openExercise(page)
    await server.down()
    await steps.handIn(page)
    await phone.kill()
    await server.up()
    await server.endSessions()
    const again = await phone.open(server.url)
    await again.getByText("Ta connexion a expiré").first().waitFor()
    assert.equal((await steps.storedCopies(again)).length, 1)
    await steps.signIn(again, AWA)
    await until("copie envoyée", async () => (await server.copies()).length === 1)
  },

  "tuée au milieu de « Rendre 10 copies » : aucune perdue ; une perte provoquée se voit": async ({ phone, server }) => {
    const first = await phone.open(server.url)
    await steps.signIn(first, AWA)
    await steps.shellReady(first)
    await phone.close()
    const page = await phone.open(`${server.url}/mesures`)
    await page.getByRole("button", { name: "Rendre 10 copies" }).click()
    await page.getByText(/^4 copies rendues/).waitFor()
    await server.down()
    await page.getByText(/^6 copies rendues/).waitFor()
    await phone.kill()
    await server.up()
    const again = await phone.open(`${server.url}/mesures`)
    await again.getByText(/Au serveur : [67]/).waitFor()
    await again.locator("#measure-copies [data-verdict=unmeasured]").waitFor()
    assert.match(await again.locator("#measure-copies").innerText(), /En double : 0 · En attente : 0/)

    await server.loseACopy()
    await again.getByRole("button", { name: "Vérifier mes copies" }).click()
    await again.locator("#measure-copies [data-verdict=bad]").waitFor()
  },
}
