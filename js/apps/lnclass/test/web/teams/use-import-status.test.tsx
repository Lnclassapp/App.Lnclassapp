// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import type { ImportReportModel } from "#contracts/teams/imports.ts"
import { INTERVAL, MAX_POLLS, useImportStatus } from "#web/screens/teams/use-import-status.ts"
import { report } from "./imports-support.ts"

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
vi.stubGlobal("__ASSETS_VERSION__", "test")

let requests: string[]
let served: (count: number) => Response
const reply = (fields: Partial<ImportReportModel>) => Response.json({ import: report(fields), regeneration: null })

beforeEach(() => {
  vi.useFakeTimers()
  requests = []
  served = () => reply({ status: "importing" })
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    requests.push(String(input instanceof Request ? input.url : input))
    return served(requests.length)
  })
})
afterEach(() => vi.useRealTimers())

async function mount() {
  const place = document.createElement("div")
  const root = createRoot(place)
  const Probe = () => useImportStatus(report({ status: "queued" })).status
  await act(async () => root.render(<Probe />))
  return { root, shown: () => place.textContent }
}
const tick = (times: number) =>
  act(async () => {
    for (let index = 0; index < times; index += 1) await vi.advanceTimersByTimeAsync(INTERVAL)
  })
/** Une seconde à la fois : chaque état reçu doit être rendu avant d'armer la lecture suivante. */
const seconds = async (count: number) => {
  for (let index = 0; index < count; index += 1) await tick(1)
}

it("relit 600 fois au plus un import qui tourne, puis garde le dernier état", async () => {
  const { root, shown } = await mount()
  await seconds(MAX_POLLS)
  expect(requests).toHaveLength(MAX_POLLS)
  await seconds(20)
  expect(requests).toHaveLength(MAX_POLLS)
  expect(shown()).toBe("importing")
  await act(async () => root.unmount())
})

it("lit le rapport de cet import, une seconde après l'arrivée puis chaque seconde", async () => {
  const { root } = await mount()
  expect(requests).toEqual([])
  await seconds(3)
  expect(requests).toHaveLength(3)
  for (const url of requests) expect(url).toMatch(/\/api\/teams\/imports\/rapport1$/)
  await act(async () => root.unmount())
})

it("s'arrête dès que l'import est fini", async () => {
  served = (count) => reply({ status: count >= 5 ? "completed" : "importing" })
  const { root, shown } = await mount()
  await seconds(20)
  expect(requests).toHaveLength(5)
  expect(shown()).toBe("completed")
  await act(async () => root.unmount())
})

it("quitter l'écran annule la lecture en attente", async () => {
  const { root } = await mount()
  await act(async () => root.unmount())
  await vi.advanceTimersByTimeAsync(10 * INTERVAL)
  expect(requests).toEqual([])
})

it("une lecture refusée arrête le suivi et garde le dernier état", async () => {
  served = (count) => (count === 1 ? reply({ status: "importing" }) : new Response("{}", { status: 404 }))
  const { root, shown } = await mount()
  await seconds(10)
  expect(requests).toHaveLength(2)
  expect(shown()).toBe("importing")
  await act(async () => root.unmount())
})
