import { createServer, type IncomingHttpHeaders, request, type Server } from "node:http"
import { type BrowserContext, chromium, type Page } from "playwright"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { freePort, sharedRails, startNode } from "../lib/apps.ts"
import { railsHeaders } from "../lib/compare.ts"
import { Copy } from "../lib/databases.ts"
import { cookiesOf, type Role } from "../lib/roles.ts"
import { setting } from "../lib/settings.ts"

// Hors connexion dans un vrai Chromium, programme d'arrière-plan compris. Demande la base de référence, le Rails de référence et les pages
// construites (pnpm build) : à lancer à la main, LNCLASS_BROWSER=1 pnpm exec vitest run test/offline.browser.test.ts

const EXERCISE = "/exercises/ThaX8z11111111"
const HOME = "/students"
const COPIES = "/offline_copies"
type Seen = { method: string; path: string; status: number }

/** Une seule adresse pour le navigateur ; derrière, Rails, Node, ou plus rien. */
class Front {
  readonly seen: Seen[] = []
  readonly #server: Server
  target: "rails" | "node" | "down" = "node"
  /** Le serveur répond à tout, sauf à l'envoi des copies. */
  refusesCopies = false

  readonly port: number

  constructor(port: number, ports: { rails: number; node: number }, copy: Copy) {
    this.port = port
    const own = `localhost:${port}`
    this.#server = createServer((incoming, outgoing) => {
      const { method = "GET", url: path = "/" } = incoming
      const isRefused = this.refusesCopies && method === "POST" && path.endsWith(COPIES)
      if (this.target === "down" || isRefused) return void incoming.socket.destroy()
      const headers: IncomingHttpHeaders = {
        ...incoming.headers,
        ...(incoming.headers.origin && { origin: `https://${own}` }),
        ...(this.target === "rails" && railsHeaders(copy)),
        "x-forwarded-proto": "https",
        "x-forwarded-for": "203.0.113.7",
      }
      const upstream = request({ host: "127.0.0.1", port: ports[this.target], method, path, headers }, (reply) => {
        const status = reply.statusCode ?? 502
        this.seen.push({ method, path, status })
        const location = reply.headers.location?.replace(`https://${own}`, `http://${own}`)
        outgoing.writeHead(status, { ...reply.headers, ...(location && { location }) })
        reply.pipe(outgoing)
      })
      upstream.on("error", () => outgoing.destroy())
      incoming.pipe(upstream)
    })
  }

  listen = (): Promise<void> => new Promise((resolve) => this.#server.listen(this.port, "127.0.0.1", () => resolve()))
  close(): Promise<void> {
    this.#server.closeAllConnections()
    return new Promise((resolve) => this.#server.close(() => resolve()))
  }
  sent = (path: string): Seen[] => this.seen.filter((one) => one.method === "POST" && one.path.endsWith(path))
}

describe.skipIf(!process.env.LNCLASS_BROWSER)("hors connexion, dans Chromium", { timeout: 60_000 }, () => {
  const rest: Array<() => Promise<unknown>> = []
  let front: Front
  let copy: Copy
  let open: () => Promise<Phone>

  beforeAll(async () => {
    copy = await Copy.create(`lnclass_cmp_p${process.pid}_h`)
    rest.push(() => copy.drop())
    const node = await startNode(copy.name)
    rest.push(node.stop)
    front = new Front(await freePort(), { rails: await sharedRails(), node: node.port }, copy)
    await front.listen()
    rest.push(() => front.close())
    const browser = await chromium.launch({ channel: "chromium" })
    rest.push(() => browser.close())
    open = async () => {
      await copy.restore(await copy.touched())
      Object.assign(front, { target: "node", refusesCopies: false })
      front.seen.length = 0
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        locale: "fr-FR",
        timezoneId: "UTC",
        reducedMotion: "reduce",
        serviceWorkers: "allow",
        baseURL: `http://localhost:${front.port}`,
      })
      await context.clock.setFixedTime(new Date(setting("LNCLASS_FROZEN_NOW")))
      return new Phone(context, await context.newPage(), front)
    }
  }, 180_000)
  afterAll(async () => {
    for (const close of rest.reverse()) await close()
  }, 30_000)

  const onPhone = (scenario: (phone: Phone) => Promise<void>) => async (): Promise<void> => {
    const phone = await open()
    try {
      await scenario(phone)
    } finally {
      await phone.context.close()
    }
  }
  const synced = async (): Promise<number> => {
    const [row] = await copy.query<{ count: string }>(
      "SELECT count(*) FROM exercise_sessions s JOIN exercises e ON e.id = s.exercise_id WHERE e.public_id = 'ThaX8z11111111'",
    )
    return Number(row?.count)
  }

  it(
    "une page déjà ouverte revient sans réseau avec son bandeau, une autre dit « Pas de connexion »",
    onPhone(async ({ page, ...phone }) => {
      await phone.signIn("student")
      // La toute première page s'ouvre avant le programme d'arrière-plan : comme dans Rails, c'est la suivante qui est gardée.
      await phone.visit(HOME)
      await phone.visit(HOME)
      const name = await page.locator("h1").first().textContent()
      await phone.cut()
      await page.goto(HOME)
      expect(await page.locator("h1").first().textContent()).toBe(name)
      expect(await page.locator("meta[name=lnclass-offline-served]").count()).toBe(1)
      await page.locator("#offline_status").waitFor()
      await page.goto("/profile")
      expect(await page.locator("body").textContent()).toContain("Pas de connexion")
    }),
  )

  it(
    "une copie faite sans réseau part une seule fois au retour du réseau",
    onPhone(async (phone) => {
      const before = await synced()
      await phone.signIn("student")
      await phone.visit(HOME)
      await phone.keepExercise()
      await phone.cut()
      await phone.answer()
      expect(front.sent(COPIES)).toEqual([])
      await phone.reconnect()
      await expect.poll(() => front.sent(COPIES).length, { timeout: 10_000 }).toBe(1)
      await phone.visit(HOME)
      await phone.visit(HOME)
      expect(front.sent(COPIES)).toEqual([{ method: "POST", path: `/api${COPIES}`, status: 200 }])
      expect(await synced()).toBe(before + 1)
      expect(await phone.waiting()).toBe(0)
    }),
  )

  it(
    "se déconnecter avec une copie en attente ne la perd pas et ne montre rien au compte suivant",
    onPhone(async (phone) => {
      const before = await synced()
      await phone.logIn("0100000001")
      await phone.visit(HOME)
      await phone.keepExercise()
      await phone.cut()
      await phone.answer()
      front.refusesCopies = true
      await phone.reconnect()
      await phone.signOut()
      expect(await phone.waiting()).toBe(1)
      expect(await phone.stored("packs")).toBe(0)
      expect(await phone.keptPages()).toEqual([])

      front.refusesCopies = false
      await phone.logIn("0100000002")
      await phone.visit(HOME)
      expect(await phone.waiting()).toBe(1)
      expect(front.sent(COPIES)).toEqual([])
      await phone.cut()
      await phone.page.goto(EXERCISE)
      expect(await phone.page.locator("body").textContent()).toContain("Pas de connexion")
      await phone.reconnect()
      await phone.visit(HOME)
      await phone.signOut()

      await phone.logIn("0100000001")
      await expect.poll(() => front.sent(COPIES).length, { timeout: 10_000 }).toBe(1)
      await expect.poll(phone.waiting).toBe(0)
      expect(await synced()).toBe(before + 1)
    }),
  )

  it(
    "le programme de Rails cède la place : ses pages partent, la copie en attente est envoyée une fois",
    onPhone(async (phone) => {
      const before = await synced()
      await phone.reconnect("rails")
      await phone.signIn("student")
      await phone.visit(HOME)
      await phone.keepExercise()
      expect(await phone.keptPages()).not.toEqual([])
      await phone.cut()
      await phone.answer()
      await phone.page.goto("about:blank")
      await phone.reconnect("node")
      await phone.page.goto(HOME)
      await expect.poll(() => phone.page.evaluate(() => caches.keys()), { timeout: 10_000 }).not.toContain("lnclass-assets-v1")
      await expect.poll(() => front.sent(COPIES), { timeout: 10_000 }).toEqual([{ method: "POST", path: `/api${COPIES}`, status: 200 }])
      await phone.visit(HOME)
      expect(await phone.waiting()).toBe(0)
      expect(await synced()).toBe(before + 1)
      expect((await phone.keptPages()).filter((path) => !path.startsWith("/students") && !path.startsWith("/api/"))).toEqual([])
      await phone.cut()
      await phone.page.goto(HOME)
      expect(await phone.page.locator("meta[name=lnclass-offline-served]").count()).toBe(1)
    }),
  )

  it(
    "toucher une notification ouvre son adresse et compte l'ouverture",
    onPhone(async (phone) => {
      await phone.signIn("student")
      await phone.visit(HOME)
      const target = "/students?push=assignment_due:DevPasse"
      const shown = await phone.push({ title: "Devoir", body: "À rendre demain", tag: "devoir", url: target })
      expect(shown).toMatchObject({ title: "Devoir", body: "À rendre demain", tag: "devoir" })
      expect(await phone.touchNotification()).toEqual([`http://localhost:${front.port}${target}`])
      await expect
        .poll(() => front.sent("/browser-events"))
        .toEqual([{ method: "POST", path: "/api/analytics/browser-events", status: 204 }])
    }),
  )
})

/** Le téléphone d'une personne : un navigateur, ses caches et sa base locale. */
class Phone {
  readonly context: BrowserContext
  readonly page: Page
  readonly front: Front

  constructor(context: BrowserContext, page: Page, front: Front) {
    this.context = context
    this.page = page
    this.front = front
  }

  signIn = (role: Role): Promise<void> => {
    const url = `http://localhost:${this.front.port}`
    return this.context.addCookies(
      Object.entries(cookiesOf(role).cookies).map(([name, value]) => ({ name, value, url, secure: true, httpOnly: true })),
    )
  }
  /** La page entière, puis ce qu'elle range en silence. */
  visit = async (path: string): Promise<void> => {
    await this.page.goto(path, { waitUntil: "networkidle" })
    await this.page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
    await this.page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  }
  /** Par le formulaire : numéro, puis code (comptes fictifs de seed/README.md). */
  logIn = async (contact: string): Promise<void> => {
    const { page } = this
    await page.goto("/login", { waitUntil: "networkidle" })
    if (await page.locator("#known-switch").count()) {
      await page.locator("#known-switch summary").click()
      await page.locator("#known-other-number").click()
    }
    await page.locator("#session-form input").first().fill(contact)
    await page.locator("#session-continue").click()
    await page.locator("#session-pin-form").waitFor()
    await page.keyboard.type("2468")
    await page.waitForURL(`**${HOME}`)
  }
  signOut = async (): Promise<void> => {
    await this.visit("/students/menu")
    await this.page.locator('form[action="/session"] button:visible').click()
    await this.page.waitForURL((url) => url.pathname === "/", { timeout: 20_000 })
  }
  cut = async (): Promise<void> => {
    this.front.target = "down"
    await this.context.setOffline(true)
  }
  reconnect = async (target: "rails" | "node" = "node"): Promise<void> => {
    this.front.target = target
    await this.context.setOffline(false)
  }
  keepExercise = async (): Promise<void> => {
    await this.visit(EXERCISE)
    await expect.poll(() => this.stored("packs"), { timeout: 10_000 }).toBe(1)
  }
  /** Sans réseau : « Commencer » mène à la copie gardée, corrigée sur le téléphone. */
  answer = async (): Promise<void> => {
    const { page } = this
    await page.goto(EXERCISE)
    await page.locator("#start-exercise-form button").click()
    await page.waitForURL(`**${EXERCISE}/offline_copy`)
    for (const question of await page.locator("#copy-form li[id^=question-]").all())
      await question.locator("input[type=radio]").first().check()
    await page.locator("#copy-form button[type=submit]").click()
    await page.locator("#copy-form").waitFor({ state: "detached" })
    expect(await this.waiting()).toBe(1)
  }
  keptPages = (): Promise<string[]> =>
    this.page.evaluate(async () => {
      const names = (await caches.keys()).filter((name) => name.startsWith("lnclass-pages-"))
      const requests = await Promise.all(names.map(async (name) => (await caches.open(name)).keys()))
      return requests.flat().map(({ url }) => new URL(url).pathname)
    })
  /** Le service d'envoi est remplacé par l'outil de Chromium ; rend la notification affichée. */
  push = async (payload: Record<string, string>): Promise<{ title: string; body: string; tag: string } | undefined> => {
    await this.context.grantPermissions(["notifications"])
    const session = await this.context.newCDPSession(this.page)
    const registration = new Promise<string>((resolve) =>
      session.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
        const [first] = registrations
        if (first) resolve(first.registrationId)
      }),
    )
    await session.send("ServiceWorker.enable")
    await session.send("ServiceWorker.deliverPushMessage", {
      origin: new URL(this.page.url()).origin,
      registrationId: await registration,
      data: JSON.stringify(payload),
    })
    const shown = () =>
      this.page.evaluate(async () => {
        const [first] = await (await navigator.serviceWorker.ready).getNotifications()
        return first && { title: first.title, body: first.body, tag: first.tag }
      })
    await expect.poll(shown).toBeDefined()
    return shown()
  }
  /** Le toucher est simulé dans le programme : Chromium sans écran n'a pas de volet de notifications. Rend les adresses ouvertes. */
  touchNotification = async (): Promise<string[]> => {
    const [worker] = this.context.serviceWorkers()
    if (!worker) throw new Error("aucun programme d'arrière-plan")
    return worker.evaluate(async () => {
      const scope = globalThis as unknown as {
        registration: ServiceWorkerRegistration
        clients: { openWindow: (url: string) => Promise<null> }
      }
      const opened: string[] = []
      scope.clients.openWindow = async (url) => {
        opened.push(url)
        return null
      }
      const [notification] = await scope.registration.getNotifications()
      const waits: Array<Promise<unknown>> = []
      const event = Object.assign(new Event("notificationclick"), {
        notification,
        waitUntil: (promise: Promise<unknown>) => void waits.push(promise),
      })
      globalThis.dispatchEvent(event)
      await Promise.all(waits)
      return opened
    })
  }
  waiting = (): Promise<number> => this.stored("copies")
  /** Les lignes d'un magasin, toutes clés d'appareil comprises. */
  stored = (store: "packs" | "copies"): Promise<number> =>
    this.page.evaluate(async (name) => {
      const settled = <T>(asked: IDBRequest<T>): Promise<T> =>
        new Promise((resolve, reject) => {
          asked.onsuccess = () => resolve(asked.result)
          asked.onerror = () => reject(asked.error)
        })
      let count = 0
      for (const { name: base } of await indexedDB.databases()) {
        if (!base?.startsWith("lnclass-offline-")) continue
        const db = await settled(indexedDB.open(base))
        if (db.objectStoreNames.contains(name)) count += await settled(db.transaction(name).objectStore(name).count())
        db.close()
      }
      return count
    }, store)
}
