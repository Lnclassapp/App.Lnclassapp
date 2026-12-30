// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from "vitest"
import { clearCacheLater } from "#web/lib/clear-cache.ts"

let calls: string[]
let status: number
const readyState = (state: DocumentReadyState) => vi.spyOn(document, "readyState", "get").mockReturnValue(state)
const sent = () => new Promise((resolve) => setTimeout(resolve, 20))

// Chargé d'avance : le premier import dure plus que l'attente.
await import("#web/lib/clear-cache-request.ts")

beforeEach(() => {
  vi.restoreAllMocks()
  sessionStorage.clear()
  localStorage.clear()
  calls = []
  status = 204
  readyState("complete")
  vi.stubGlobal("fetch", async (url: string, { method = "GET" }: RequestInit = {}) => {
    calls.push(`${method} ${url}`)
    return new Response(null, { status })
  })
})

it("rien n'est demandé sans déconnexion", async () => {
  clearCacheLater(false)
  await sent()
  expect(calls).toEqual([])
})

it("demandé une fois, puis oublié", async () => {
  clearCacheLater(true)
  await sent()
  clearCacheLater(false)
  await sent()
  expect(calls).toEqual(["POST /api/session/cache"])
})

it("un échec est signalé ; la page suivante réessaie", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined)
  status = 500
  clearCacheLater(true)
  await sent()
  expect(error).toHaveBeenCalledOnce()
  status = 204
  clearCacheLater(false)
  await sent()
  expect(calls).toHaveLength(2)
})

it("la page finit de charger : le cache est vidé", async () => {
  readyState("interactive")
  clearCacheLater(true)
  await sent()
  window.dispatchEvent(new Event("load"))
  await sent()
  expect(calls).toEqual(["POST /api/session/cache"])
})

it("attend la fin du chargement ; l'application fermée avant, la prochaine ouverture le demande", async () => {
  readyState("interactive")
  clearCacheLater(true)
  await sent()
  expect(calls).toEqual([])
  sessionStorage.clear()
  readyState("complete")
  clearCacheLater(false)
  await sent()
  expect(calls).toEqual(["POST /api/session/cache"])
})
