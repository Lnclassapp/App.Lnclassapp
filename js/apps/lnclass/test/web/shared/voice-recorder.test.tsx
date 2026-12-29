// @vitest-environment happy-dom
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { VoiceRecorder, type VoiceRecorderProps } from "#web/components/voice-recorder.tsx"

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)

const WEBM = "audio/webm;codecs=opus"
const texts = {
  ...{ hint: "aide", start: "Enregistrer", max: "3 min au plus", stop: "Arrêter", send: "Envoyer", sending: "Envoi", retry: "Refaire" },
  ...{ fallback: "Choisir un fichier", denied: "Autorisez le micro", tooBig: "Trop gros", unsupported: "Format non pris en charge" },
}
let supported: string[]
let recorders: FakeRecorder[]
let microphone: () => Promise<unknown>
let track: { stop: ReturnType<typeof vi.fn> }
let root: Root
let place: HTMLElement

class FakeRecorder {
  static isTypeSupported = (type: string) => supported.includes(type)
  state = "inactive"
  mimeType: string
  ondataavailable: ((event: { data: Blob }) => void) | null = null
  onstop: (() => void) | null = null
  readonly stream: MediaStream
  readonly options: { mimeType: string } | undefined
  constructor(stream: MediaStream, options?: { mimeType: string }) {
    this.stream = stream
    this.options = options
    this.mimeType = options?.mimeType ?? ""
    recorders.push(this)
  }
  start() {
    this.state = "recording"
  }
  stop() {
    this.state = "inactive"
    this.ondataavailable?.({ data: new Blob(["voix"], { type: this.mimeType }) })
    this.onstop?.()
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, "warn").mockImplementation(() => {})
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:fake")
  vi.spyOn(URL, "revokeObjectURL").mockReturnValue()
  supported = [WEBM, "audio/mp4", "audio/ogg"]
  recorders = []
  track = { stop: vi.fn() }
  microphone = async () => ({ getTracks: () => [track] })
  vi.stubGlobal("MediaRecorder", FakeRecorder)
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: () => microphone() } })
  place = document.body.appendChild(document.createElement("div"))
  root = createRoot(place)
})
afterEach(async () => {
  await act(async () => root.unmount())
  place.remove()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const mount = (props: Partial<VoiceRecorderProps> = {}) => act(async () => root.render(<VoiceRecorder texts={texts} {...props} />))
/** Une seconde par `act` : l'écran se redessine entre deux coups de l'horloge, comme dans un navigateur. */
const wait = async (seconds: number) => {
  for (let second = 0; second < seconds; second++) await act(async () => vi.advanceTimersByTime(1000))
}
const button = (label: string) => [...place.querySelectorAll("button")].find(({ textContent }) => textContent?.includes(label))
const click = (label: string) => act(async () => button(label)?.click())
const visible = (label: string) => button(label)?.closest("[hidden]") === null
const input = () => place.querySelector("input") as HTMLInputElement
const importing = () => input().closest("[hidden]") === null
const error = () => (place.querySelector<HTMLElement>("[role=alert]")?.hidden ? null : place.querySelector("[role=alert]")?.textContent)
const timer = () => place.querySelector("[role=timer]")?.textContent

it("prêt si le navigateur enregistre ; sinon, seulement un fichier à choisir", async () => {
  await mount()
  expect([visible("Enregistrer"), importing()]).toEqual([true, false])

  await act(async () => root.unmount())
  vi.stubGlobal("MediaRecorder", undefined)
  root = createRoot(place)
  await mount()
  expect([visible("Enregistrer"), importing()]).toEqual([false, true])
})

it("micro refusé : le dit et propose le fichier", async () => {
  microphone = async () => {
    throw new Error("NotAllowedError")
  }
  await mount()
  await click("Enregistrer")
  expect([error(), importing(), recorders.length]).toEqual(["Autorisez le micro", true, 0])
})

it("enregistre avec un minuteur, puis donne le son au formulaire et le fait écouter ; « Refaire » efface tout", async () => {
  await mount()
  await click("Enregistrer")
  expect([visible("Arrêter"), visible("Enregistrer"), recorders[0]?.options?.mimeType]).toEqual([true, false, WEBM])
  await wait(65)
  expect(timer()).toBe("01:05")

  await click("Arrêter")
  expect([visible("Envoyer"), visible("Arrêter")]).toEqual([true, false])
  expect(place.querySelector("audio")?.getAttribute("src")).toBe("blob:fake")
  expect([...(input().files ?? [])].map(({ name, type }) => [name, type])).toEqual([["dictation.webm", WEBM]])
  expect(track.stop).toHaveBeenCalled()

  await click("Refaire")
  expect([visible("Enregistrer"), visible("Envoyer"), input().value, timer()]).toEqual([true, false, "", "00:00"])
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:fake")
})

it.each([
  ["audio/mp4", ["audio/mp4", "audio/ogg"], "dictation.mp4"],
  ["audio/ogg", ["audio/ogg"], "dictation.ogg"],
  [undefined, [], "dictation.webm"],
])("sans webm, prend %s", async (mimeType, given, name) => {
  supported = given
  await mount()
  await click("Enregistrer")
  await click("Arrêter")
  expect([recorders[0]?.options?.mimeType, input().files?.[0]?.name]).toEqual([mimeType, name])
})

it("s'arrête de lui-même à la durée maximale", async () => {
  await mount({ maxSeconds: 180 })
  await click("Enregistrer")
  await wait(179)
  expect(recorders[0]?.state).toBe("recording")
  await wait(1)
  expect([recorders[0]?.state, timer(), visible("Envoyer")]).toEqual(["inactive", "03:00", true])
})

it("un enregistrement trop gros est refusé, et l'enregistreur revient", async () => {
  await mount({ maxBytes: 2 })
  await click("Enregistrer")
  await click("Arrêter")
  expect([error(), visible("Envoyer"), visible("Enregistrer")]).toEqual(["Trop gros", false, true])
})

it("un fichier trop gros ou qui n'est pas un son est refusé, un bon s'écoute", async () => {
  await mount({ maxBytes: 10 })
  const pick = (size: number, type: string) =>
    act(async () => {
      const transfer = new DataTransfer()
      transfer.items.add(new File(["x".repeat(size)], "voix", { type }))
      input().files = transfer.files
      input().dispatchEvent(new Event("change", { bubbles: true }))
    })
  await pick(11, "audio/webm")
  expect([error(), visible("Envoyer")]).toEqual(["Trop gros", false])
  await pick(5, "image/png")
  expect([error(), visible("Envoyer")]).toEqual(["Format non pris en charge", false])
  await pick(5, "audio/ogg")
  expect([error(), visible("Envoyer")]).toEqual([null, true])
})

it("quitter l'écran pendant l'enregistrement coupe le micro", async () => {
  await mount()
  await click("Enregistrer")
  await act(async () => root.unmount())
  expect([recorders[0]?.state, track.stop.mock.calls.length]).toEqual(["inactive", 1])
  expect(URL.createObjectURL).not.toHaveBeenCalled()
  root = createRoot(place)
})
