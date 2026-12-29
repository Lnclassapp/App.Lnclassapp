// @vitest-environment happy-dom
import { act, useState } from "react"
import { beforeEach, expect, it, vi } from "vitest"
import { useStart } from "#web/screens/offline/use-start.ts"
import { mount, one } from "../communication/support.tsx"

const store = vi.hoisted(() => ({
  packs: new Map<string, unknown>(),
  isBroken: false,
  isReady: Promise.resolve(),
}))
const math = vi.hoisted(() => ({ loaded: 0 }))
vi.mock("#web/lib/math.ts", () => {
  math.loaded += 1
  return {}
})
vi.mock("#web/screens/offline/store.ts", () => ({
  currentKey: () => "0123456789abcdef",
  getPack: async (_: string, exercise: string) => {
    await store.isReady
    if (store.isBroken) throw new Error("refusé")
    return store.packs.get(exercise) ?? null
  },
  putPack: async (_: string, pack: { exercise_public_id: string }) => void store.packs.set(pack.exercise_public_id, pack),
  deletePack: async (_: string, exercise: string) => void store.packs.delete(exercise),
}))

const PACK = { exercise_public_id: "EX1", token: "jeton" }
const COPY = "/exercises/EX1/offline_copy"
const PACK_URL = "/api/exercises/EX1/offline_pack"
let asked: { url: string; accept: string | null; credentials: string | undefined }[]
let replies: Record<string, () => Response>
let sent: number
const assign = vi.fn()
const warn = vi.spyOn(console, "warn")

beforeEach(() => {
  store.packs.clear()
  store.isBroken = false
  store.isReady = Promise.resolve()
  asked = []
  sent = 0
  replies = { [COPY]: () => new Response("<html>"), [PACK_URL]: () => Response.json(PACK) }
  assign.mockClear()
  warn.mockReset().mockImplementation(() => {})
  vi.spyOn(window.location, "assign").mockImplementation(assign)
  vi.stubGlobal("fetch", async (url: string, { headers, credentials }: RequestInit = {}) => {
    asked.push({ url, accept: new Headers(headers).get("Accept"), credentials })
    const reply = replies[url]
    if (!reply) throw new TypeError("réseau")
    return reply()
  })
})

const online = (isOnline: boolean) => vi.spyOn(navigator, "onLine", "get").mockReturnValue(isOnline)
const change = (isOnline: boolean) =>
  act(async () => {
    online(isOnline)
    window.dispatchEvent(new Event(isOnline ? "online" : "offline"))
  })

let close: () => void
function Start() {
  const [isOpen, setOpen] = useState(true)
  close = () => setOpen(false)
  return isOpen && <StartForm />
}
function StartForm() {
  const { isAvailable, go } = useStart("EX1")
  return (
    <form
      onSubmit={async (event) => {
        const going = go(event)
        if (!event.defaultPrevented) sent += 1
        event.preventDefault()
        await going
      }}
    >
      <button type="submit" disabled={!isAvailable}>
        Faire
      </button>
      <p hidden={isAvailable}>Indisponible</p>
    </form>
  )
}
async function open(isOnline: boolean) {
  online(isOnline)
  const page = await mount(<Start />)
  const button = one<HTMLButtonElement>(page, "button")
  const submit = () =>
    act(async () => one<HTMLFormElement>(page, "form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })))
  const state = () => [button.disabled, one(page, "p").hidden]
  return { submit, state }
}
const ENABLED = [false, true]
const DISABLED = [true, false]

it("en ligne : la copie est demandée, puis le paquet rangé ; le formulaire part au serveur", async () => {
  const { submit, state } = await open(true)
  expect(asked).toEqual([
    { url: COPY, accept: "text/html", credentials: "same-origin" },
    { url: PACK_URL, accept: "application/json", credentials: "same-origin" },
  ])
  expect(store.packs.get("EX1")).toEqual(PACK)
  expect(state()).toEqual(ENABLED)
  await submit()
  expect([sent, assign.mock.calls]).toEqual([1, []])
  expect(warn).not.toHaveBeenCalled()
})

it("le code des formules se charge d'avance, seulement si le corrigé en a", async () => {
  replies[PACK_URL] = () => Response.json({ ...PACK, questions: [{ content: "Calcule" }] })
  await open(true)
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)))
  expect([store.packs.has("EX1"), math.loaded]).toEqual([true, 0])
  replies[PACK_URL] = () => Response.json({ ...PACK, questions: [{ content: "Calcule $2 + 2$" }] })
  await open(true)
  await vi.waitFor(() => expect(math.loaded).toBe(1))
})

it("la copie ne répond pas : aucun paquet ; hors ligne, le bouton est désactivé", async () => {
  replies[COPY] = () => new Response(null, { status: 500 })
  const { state } = await open(true)
  expect(asked.map(({ url }) => url)).toEqual([COPY])
  expect(store.packs.size).toBe(0)
  expect(warn).toHaveBeenCalledTimes(1)
  await change(false)
  expect(state()).toEqual(DISABLED)
})

it.each([
  [402, false],
  [403, false],
  [404, false],
  [429, true],
  [503, true],
])("un paquet déjà rangé et une réponse %i : gardé ? %s", async (status, isKept) => {
  store.packs.set("EX1", PACK)
  replies[PACK_URL] = () => Response.json({}, { status })
  const { state } = await open(true)
  expect(state()).toEqual(ENABLED)
  expect(store.packs.has("EX1")).toBe(isKept)
  expect(warn).toHaveBeenCalledTimes(isKept ? 1 : 0)
  await change(false)
  expect(state()).toEqual(isKept ? ENABLED : DISABLED)
})

it("un réseau qui échoue est dit en console, jamais en exception", async () => {
  replies = {}
  const { state } = await open(true)
  expect(warn).toHaveBeenCalledTimes(1)
  expect(state()).toEqual(ENABLED)
})

it("hors ligne, paquet rangé : le clic mène à la copie gardée", async () => {
  store.packs.set("EX1", PACK)
  const { submit, state } = await open(false)
  expect(state()).toEqual(ENABLED)
  await submit()
  expect([sent, assign.mock.calls, asked]).toEqual([0, [[COPY]], []])
})

it.each([
  ["absent", false],
  ["illisible", true],
])("hors ligne, paquet %s : bouton désactivé, rien ne part", async (_, isBroken) => {
  store.isBroken = isBroken
  const { submit, state } = await open(false)
  expect(state()).toEqual(DISABLED)
  await submit()
  expect([sent, assign.mock.calls]).toEqual([0, []])
})

it("le retour du réseau réactive le bouton et range le paquet", async () => {
  const { state } = await open(false)
  expect(state()).toEqual(DISABLED)
  await change(true)
  expect(state()).toEqual(ENABLED)
  expect(store.packs.has("EX1")).toBe(true)
})

it("un clic pendant la vérification l'attend", async () => {
  store.packs.set("EX1", PACK)
  let ready = () => {}
  store.isReady = new Promise((resolve) => {
    ready = resolve
  })
  const { submit } = await open(false)
  await submit()
  expect([sent, assign.mock.calls]).toEqual([0, []])
  await act(async () => ready())
  expect(assign.mock.calls).toEqual([[COPY]])
})

it("la page quittée n'écoute plus le réseau", async () => {
  await open(true)
  await act(async () => close())
  asked = []
  await change(false)
  await change(true)
  expect(asked).toEqual([])
})
