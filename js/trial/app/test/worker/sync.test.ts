import { beforeEach, describe, expect, it, vi } from "vitest"
import { createApi } from "../../src/lib/api.ts"
import { identityStore } from "../../src/lib/identity.ts"
import { flushInBackground } from "../../src/worker/sync.ts"
import { AWA, blankPhone, type FakeServer, fakeServer, handInOf, openApp, packOf } from "../support.ts"

beforeEach(async () => {
  await blankPhone()
  vi.spyOn(console, "warn").mockImplementation(() => undefined)
})

async function phoneWithACopy() {
  const server = fakeServer()
  const { runtime } = openApp(server)
  await runtime.start()
  await runtime.signIn(AWA.contact, AWA.pin)
  server.down = true
  await runtime.handIn(handInOf(packOf(), "c1"))
  await runtime.flush()
  server.down = false
  server.requests.length = 0
  return { server, runtime }
}
const wake = (server: FakeServer) => flushInBackground({ api: createApi({ fetch: server.send }) })

describe("le service worker envoie les copies, app fermée", () => {
  it("la même file : envoyée une fois, et la page la voit envoyée", async () => {
    const { server, runtime } = await phoneWithACopy()
    expect(await wake(server)).toMatchObject({ synced: 1, pending: 0 })
    expect(server.copies.map((copy) => copy.client_copy_id)).toEqual(["c1"])
    expect((await runtime.listCopies())[0]?.status).toBe("synced")
  })

  it("page et service worker en même temps : un seul envoi", async () => {
    const { server, runtime } = await phoneWithACopy()
    await Promise.all([wake(server), runtime.flush(), wake(server)])
    expect(server.requests).toEqual(["POST /offline_copies"])
  })

  it("réseau encore absent : rejette, pour que Chrome réessaie", async () => {
    const { server } = await phoneWithACopy()
    server.down = true
    await expect(wake(server)).rejects.toThrow("network")
  })

  it("cookie refusé : n'insiste pas, la copie reste", async () => {
    const { server, runtime } = await phoneWithACopy()
    server.cookie = null
    expect(await wake(server)).toMatchObject({ pending: 1, error: "auth" })
    expect((await runtime.listCopies())[0]?.status).toBe("pending")
  })

  it("personne de connecté, ou session à refaire : rien ne part", async () => {
    const { server } = await phoneWithACopy()
    await identityStore().write({ public_id: AWA.public_id, first_name: "Awa", expired: true })
    expect(await wake(server)).toBeNull()
    await identityStore().clear()
    expect(await wake(server)).toBeNull()
    expect(server.requests).toEqual([])
  })
})
