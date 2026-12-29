// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { beforeEach, expect, it, vi } from "vitest"
import { useShareEvent } from "#web/screens/classroom/use-share-event.ts"

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)

let sent: { url: string; init: RequestInit | undefined }[]
let fails: boolean
beforeEach(() => {
  sent = []
  fails = false
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    sent.push({ url, init })
    if (fails) throw new TypeError("réseau coupé")
    return new Response()
  })
})

type Kind = Parameters<typeof useShareEvent>[0]
function Probe({ kind }: { kind: Kind }) {
  const share = useShareEvent(kind)
  return (
    <>
      <button type="button" onClick={share.copied}>
        Copier
      </button>
      <div ref={share.qrArea}>
        <dialog />
      </div>
    </>
  )
}

async function mount(kind: Kind) {
  const place = document.createElement("div")
  const root = createRoot(place)
  await act(async () => root.render(<Probe kind={kind} />))
  const copy = () => act(async () => place.querySelector("button")?.dispatchEvent(new MouseEvent("click", { bubbles: true })))
  const openQr = () => act(async () => place.querySelector("dialog")?.dispatchEvent(new CustomEvent("modal:open")))
  return { root, copy, openQr }
}
const body = () => JSON.parse(String(sent[0]?.init?.body)) as unknown

it("la copie poste le nom et le genre seulement, à l'entrée navigateur existante", async () => {
  const { root, copy } = await mount("classroom")
  await copy()
  expect(sent).toHaveLength(1)
  expect(sent[0]).toMatchObject({ url: "/api/analytics/browser-events", init: { method: "POST", credentials: "same-origin" } })
  expect(body()).toEqual({ name: "class_link_shared", kind: "classroom" })
  await act(async () => root.unmount())
})

it("un signalement en échec ne casse rien", async () => {
  fails = true
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
  const { root, copy } = await mount("school")
  await copy()
  expect(sent).toHaveLength(1)
  expect(warn).toHaveBeenCalledOnce()
  await act(async () => root.unmount())
})

it("l'ouverture du QR poste le canal qr avec le genre, rien d'autre ; l'écran quitté, plus rien", async () => {
  const { root, openQr } = await mount("classroom")
  await openQr()
  expect(sent).toHaveLength(1)
  expect(body()).toEqual({ name: "class_link_shared", kind: "classroom", channel: "qr" })
  await act(async () => root.unmount())
  await openQr()
  expect(sent).toHaveLength(1)
})
