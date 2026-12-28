import { beforeEach, describe, expect, it, vi } from "vitest"
import { phone as phoneDb } from "../../src/lib/db.ts"
import { identityStore } from "../../src/lib/identity.ts"
import { AWA, blankPhone, fakeServer, handInOf, KOFFI, openApp, packOf, until } from "../support.ts"

beforeEach(async () => {
  await blankPhone()
  vi.spyOn(console, "warn").mockImplementation(() => undefined)
})

async function signedIn(server = fakeServer()) {
  const app = openApp(server)
  await app.runtime.start()
  await app.runtime.signIn(AWA.contact, AWA.pin)
  return { server, ...app }
}
const statuses = async (app: Awaited<ReturnType<typeof signedIn>>) => (await app.runtime.listCopies()).map((copy) => copy.status)

describe("rendre une copie", () => {
  it.each([
    ["au retour du réseau", (app: Awaited<ReturnType<typeof signedIn>>) => app.heard().onNetwork(true)],
    ["quand l'app revient à l'écran", (app: Awaited<ReturnType<typeof signedIn>>) => app.heard().onResume()],
  ])("sans réseau : gardée, puis envoyée une seule fois %s", async (_, wake) => {
    const app = await signedIn()
    app.server.down = true
    await app.runtime.handIn(handInOf(packOf(), "c1"))
    await app.runtime.flush()
    expect(await statuses(app)).toEqual(["pending"])
    expect(app.runtime.online.get()).toBe(false)

    app.server.down = false
    wake(app)
    await until(async () => (await statuses(app))[0] === "synced")
    expect(app.server.copies.map((copy) => copy.client_copy_id)).toEqual(["c1"])
  })

  it("demande l'envoi en arrière-plan et le stockage durable, une fois la copie gardée", async () => {
    const app = await signedIn()
    await app.runtime.handIn(handInOf(packOf()))
    expect(app.calls).toContain("sync")
    expect(app.calls).toContain("persist")
  })

  it("le journal est écrit avant la copie, et le dit gardée après", async () => {
    const app = await signedIn()
    const put = vi.spyOn(IDBObjectStore.prototype, "put")
    await app.runtime.handIn(handInOf(packOf(), "c1"))
    const written = put.mock.calls.map(([value], call) => {
      const store = (put.mock.contexts[call] as IDBObjectStore).name
      return store === "entries" ? `journal ${(value as { kept: boolean }).kept}` : store
    })
    put.mockRestore()
    expect(written.slice(0, 3)).toEqual(["journal false", "copies", "journal true"])
  })

  it("le téléphone refuse d'écrire : l'erreur remonte, la copie n'est pas rendue, rien ne part", async () => {
    const app = await signedIn()
    const real = IDBObjectStore.prototype.put
    const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, ...args) {
      if (this.name === "copies") throw new DOMException("plein", "QuotaExceededError")
      return real.apply(this, args)
    })
    await expect(app.runtime.handIn(handInOf(packOf()))).rejects.toMatchObject({ reason: "full" })
    put.mockRestore()
    expect(app.server.copies).toEqual([])
    expect(await statuses(app)).toEqual([])
  })
})

describe("qui est connecté", () => {
  it("se souvient de l'élève sans aucun jeton, et ouvre sans réseau", async () => {
    const { server } = await signedIn()
    expect(await phoneDb.get("meta", "student")).toEqual({ public_id: AWA.public_id, first_name: "Awa", expired: false })
    server.down = true
    const again = openApp(server)
    await again.runtime.start()
    expect(again.runtime.session.get()).toMatchObject({ status: "signed-in", student: { first_name: "Awa" } })
  })

  it("cookie refusé : la session est à refaire, la copie reste, et part après la reconnexion", async () => {
    const app = await signedIn()
    app.server.cookie = null
    await app.runtime.handIn(handInOf(packOf(), "c1"))
    await app.runtime.flush()
    expect(app.runtime.session.get()).toMatchObject({ status: "signed-in", expired: true })
    expect(await identityStore().read()).toMatchObject({ expired: true })
    expect(await statuses(app)).toEqual(["pending"])
    const before = app.server.requests.length
    await app.runtime.flush()
    expect(app.server.requests.length).toBe(before)

    await app.runtime.signIn(AWA.contact, AWA.pin)
    await until(async () => (await statuses(app))[0] === "synced")
    expect(app.server.copies.map((copy) => copy.student)).toEqual([AWA.public_id])
  })

  it("téléphone partagé : la copie d'Awa ne part jamais sous Koffi, et attend Awa", async () => {
    const app = await signedIn()
    app.server.down = true
    await app.runtime.handIn(handInOf(packOf(), "awa"))
    await app.runtime.signOut()
    app.server.down = false
    await app.runtime.signIn(KOFFI.contact, KOFFI.pin)
    await app.runtime.flush()
    expect(await app.runtime.listCopies()).toEqual([])
    expect(app.server.copies).toEqual([])

    await app.runtime.signOut()
    await app.runtime.signIn(AWA.contact, AWA.pin)
    await until(() => app.server.copies.length === 1)
    expect(app.server.copies[0]).toMatchObject({ client_copy_id: "awa", student: AWA.public_id })
  })

  it("se déconnecter essaie d'envoyer, dit ce qui attend, efface les pages, jamais les copies", async () => {
    const app = await signedIn()
    await app.runtime.source("pack", "e").save(packOf())
    app.server.down = true
    await app.runtime.handIn(handInOf(packOf(), "c1"))
    const before = app.server.requests.length
    expect(await app.runtime.prepareSignOut()).toBe(1)
    expect(app.server.requests.slice(before)).toContain("POST /offline_copies")
    await app.runtime.signOut()
    expect(await phoneDb.entries("content")).toEqual([])
    expect((await phoneDb.entries("copies")).map(([key]) => key)).toEqual(["c1"])
  })

  it("déconnexion sans réseau : le cookie est fermé au retour, même après un redémarrage", async () => {
    const { server, runtime } = await signedIn()
    server.down = true
    await runtime.signOut()
    expect(server.cookie).toBe(AWA.public_id)
    server.down = false
    await openApp(server).runtime.start()
    await until(() => server.cookie === null)
    await until(async () => !(await identityStore().readSigningOut()))
  })

  it("une page de l'ancien compte, arrivée trop tard, n'est ni gardée ni prise pour une expiration", async () => {
    const app = await signedIn()
    let release = () => {}
    app.server.held.set("GET /home", new Promise((resolve) => (release = resolve)))
    const home = app.runtime.source("home", "")
    const late = home.fetch().then(home.save, () => "coupée")
    await app.runtime.signIn(KOFFI.contact, KOFFI.pin)
    release()
    expect(await late).toBe("coupée")
    expect(app.runtime.session.get()).toMatchObject({ student: { first_name: "Koffi" }, expired: false })
    expect(await phoneDb.entries("content")).toEqual([])
  })

  it("un autre onglet a changé d'élève : cette page suit", async () => {
    const app = await signedIn()
    await identityStore().write({ public_id: KOFFI.public_id, first_name: "Koffi", expired: false })
    app.heard().onSignal("session")
    await until(() => {
      const state = app.runtime.session.get()
      return state.status === "signed-in" && state.student.first_name === "Koffi"
    })
  })

  it("base refusée au démarrage : l'app s'ouvre et le dit", async () => {
    const refuse = vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new DOMException("privé", "SecurityError")
    })
    const { runtime } = openApp(fakeServer())
    await runtime.start()
    refuse.mockRestore()
    expect(runtime.session.get()).toEqual({ status: "signed-out" })
    expect(runtime.storage.get()).toBe("unavailable")
  })
})
