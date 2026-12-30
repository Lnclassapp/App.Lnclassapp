// Le poids du premier chargement et un premier démarrage sur processeur bridé. ÉMULÉ : le chiffre qui compte vient du téléphone.
import { gzipSync } from "node:zlib"
import type { Page } from "playwright"
import { startStage } from "../../api/test/stage.ts"
import { createPhone } from "./phone.ts"
import * as steps from "./steps.ts"

const DIST = new URL("../dist-app/client", import.meta.url).pathname
const SLOWER = 6
const RUNS = 5
const server = await startStage(DIST)

/** Une 4G faible : 1,6 Mbit/s, 150 ms. */
const SLOW_NETWORK = { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 90_000 }

type Weight = Map<string, number>
const kilo = (bytes: number) => `${(bytes / 1000).toFixed(1)} ko`

function weigh(page: Page): Weight {
  const seen: Weight = new Map()
  page.on("response", async (response) => {
    const type = response.request().resourceType()
    // Le service worker relit les mêmes fichiers derrière : on ne compte que ce que la page demande.
    if (response.request().serviceWorker() || !["script", "stylesheet", "font", "document"].includes(type)) return
    const body = await response.body().catch(() => Buffer.alloc(0))
    const bytes = type === "font" ? body.length : gzipSync(body, { level: 9 }).length
    seen.set(`${type} ${new URL(response.url()).pathname}`, bytes)
  })
  return seen
}

function show(title: string, seen: Weight) {
  const total = (type: string) => [...seen].filter(([key]) => key.startsWith(type)).reduce((sum, [, bytes]) => sum + bytes, 0)
  console.log(
    `${title} : JS ${kilo(total("script"))} gzip, CSS ${kilo(total("stylesheet"))} gzip, page ${kilo(total("document"))} gzip, polices ${kilo(total("font"))}`,
  )
}

async function weight() {
  const phone = createPhone()
  const page = await phone.blank()
  await phone.prepare(page)
  const home = weigh(page)
  await page.goto(server.url)
  await page.locator("#contact").waitFor()
  await steps.signIn(page, steps.AWA)
  await page.waitForLoadState("networkidle")
  show("Première visite, connexion puis accueil", home)
  const before = new Set(home.keys())
  await steps.openLesson(page, /Thalès/)
  await steps.openExercise(page)
  await page.locator("svg [data-figure-point], .figure-canvas svg").first().waitFor()
  await page.waitForLoadState("networkidle")
  show("Leçon puis exercice avec figure, en plus", new Map([...home].filter(([key]) => !before.has(key))))
  await phone.throwAway()
}

/** Le temps jusqu'à « ready », tel que l'app le note elle-même (voir measures/ready.ts). */
async function launch(page: Page, url: string): Promise<number> {
  const said = page.waitForEvent("console", { predicate: (message) => message.text().includes('"event":"ready"'), timeout: 60_000 })
  await page.goto(url, { waitUntil: "commit" })
  const { ms } = JSON.parse((await said).text().replace("[lnclass-trial] ", "")) as { ms: number }
  return ms
}

async function launches(title: string, network: "slow" | "offline") {
  const times: number[] = []
  for (let run = 0; run < RUNS; run++) {
    const phone = createPhone()
    const first = await phone.open(server.url)
    await steps.signIn(first, steps.AWA)
    await steps.shellReady(first)
    await phone.close()
    if (network === "offline") await server.down()
    const page = await phone.blank()
    const session = await phone.prepare(page)
    await session.send("Emulation.setCPUThrottlingRate", { rate: SLOWER })
    await session.send("Network.enable")
    if (network === "slow") await session.send("Network.emulateNetworkConditions", SLOW_NETWORK)
    times.push(await launch(page, server.url))
    await phone.throwAway()
    if (network === "offline") await server.up()
  }
  report(title, times)
}

async function firstVisits() {
  const times: number[] = []
  for (let run = 0; run < RUNS; run++) {
    const phone = createPhone()
    const page = await phone.blank()
    const session = await phone.prepare(page)
    await session.send("Emulation.setCPUThrottlingRate", { rate: SLOWER })
    await session.send("Network.enable")
    await session.send("Network.emulateNetworkConditions", SLOW_NETWORK)
    times.push(await launch(page, server.url))
    await phone.throwAway()
  }
  report("Toute première visite (écran de connexion), 4G faible", times)
}

function report(title: string, times: number[]) {
  const sorted = times.toSorted((a, b) => a - b)
  console.log(`ÉMULÉ, processeur ÷ ${SLOWER} — ${title} : médiane ${sorted[Math.floor(RUNS / 2)]} ms (${sorted.join(", ")})`)
}

await weight()
await firstVisits()
await launches("Relance, 4G faible, page servie par le téléphone", "slow")
await launches("Relance sans réseau", "offline")
await server.throwAway()
process.exit(0)
