// @vitest-environment happy-dom
import { act, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { GenerationModel } from "#contracts/teams/crm/generations.ts"
import { EMPTY_SHELL } from "#web/lib/shell.ts"
import { ShellContext } from "#web/lib/shell-context.tsx"
import { AssistantsCard } from "#web/screens/teams/crm/assistants/card.tsx"
import { Dictation } from "#web/screens/teams/crm/dictations/recorder.tsx"
import { Generation } from "#web/screens/teams/crm/generations/generation.tsx"
import { POLL_INTERVAL } from "#web/screens/teams/crm/use-generation-poll.ts"
import { Draft } from "#web/screens/teams/crm/whatsapp-drafts/draft.tsx"
import { NewWhatsappDraft } from "#web/screens/teams/crm/whatsapp-drafts/new.tsx"

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
vi.stubGlobal("__ASSETS_VERSION__", "test")

type Sent = { url: string; method: string }
let sent: Sent[]
let served: (request: Sent, count: number) => Response | Promise<Response>
let root: Root
let place: HTMLElement

beforeEach(() => {
  vi.useFakeTimers()
  sent = []
  place = document.body.appendChild(document.createElement("div"))
  root = createRoot(place)
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const request = { url, method: init?.method ?? "GET" }
    sent.push(request)
    return served(request, sent.length)
  })
})
afterEach(async () => {
  await act(async () => root.unmount())
  place.remove()
  vi.useRealTimers()
})

const generation = (given: object = {}): GenerationModel =>
  ({ publicId: "gen1", kind: "briefing", status: "pending", errorCode: null, retryHref: null, ready: null, ...given }) as GenerationModel
const ready = { lines: ["Un", "Deux"], createdAt: "2026-11-18T09:00:00.000Z" }
const user = { name: "Équipe", role: "team" as const, detail: null, avatarUrl: null, publicId: null, about: null }
const shell = { shell: { ...EMPTY_SHELL, user }, theme: null, path: "/teams/schools/lycee" }
const mount = (screen: ReactNode) => act(async () => root.render(<ShellContext value={shell}>{screen}</ShellContext>))
const advance = (milliseconds: number) => act(async () => void (await vi.advanceTimersByTimeAsync(milliseconds)))
const shown = () => place.textContent ?? ""
const click = (label: string) =>
  act(async () => {
    const button = [...document.querySelectorAll("button")].find(({ textContent }) => textContent?.includes(label))
    if (!button) throw new Error(`bouton absent : ${label}`)
    button.click()
  })
const reads = () => sent.filter(({ method }) => method === "GET").length

const Probe = ({ model }: { model: GenerationModel }) => (
  <Generation generation={model}>{({ status }) => <p>{`fini ${status}`}</p>}</Generation>
)

describe("l'attente d'une génération", () => {
  it("relit toutes les 2 s, puis montre la réponse et ne lit plus", async () => {
    served = (_, count) => Response.json(generation(count < 3 ? {} : { status: "done", ready }))
    await mount(<Probe model={generation()} />)
    expect(sent).toEqual([])
    await advance(POLL_INTERVAL)
    expect(sent).toEqual([{ url: "/api/teams/generations/gen1", method: "GET" }])
    await advance(POLL_INTERVAL * 2)
    expect(shown()).toBe("fini done")
    await advance(POLL_INTERVAL * 5)
    expect(sent).toHaveLength(3)
  })

  it("à 45 s, la dit trop longue et s'arrête ; la dictée attend 120 s", async () => {
    served = () => Response.json(generation())
    await mount(<Probe model={generation()} />)
    await advance(44_000)
    expect(shown()).not.toContain("trop de temps")
    await advance(1_000)
    expect(place.querySelector("[role=alert]")).not.toBeNull()
    expect(place.querySelector("[aria-busy]")).toBeNull()
    const before = reads()
    await advance(POLL_INTERVAL * 5)
    expect(reads()).toBe(before)

    await mount(<Probe model={generation({ kind: "dictation" })} />)
    await advance(119_000)
    expect(place.querySelector("[role=alert]")).toBeNull()
    await advance(1_000)
    expect(place.querySelector("[role=alert]")).not.toBeNull()
  })

  it("une lecture à la fois ; une lecture ratée n'arrête rien ; l'écran quitté n'est plus relu", async () => {
    let answer: (response: Response) => void = () => {}
    served = (_, count) => {
      if (count === 1) throw new TypeError("réseau coupé")
      if (count === 2) return new Response(null, { status: 500 })
      return new Promise((resolve) => {
        answer = resolve
      })
    }
    await mount(<Probe model={generation()} />)
    await advance(POLL_INTERVAL * 6)
    expect(sent).toHaveLength(3)
    await act(async () => answer(Response.json(generation({ status: "failed", errorCode: "timeout" }))))
    expect(shown()).toContain("Il a mis trop de temps.")

    await mount(<Probe model={generation()} />)
    await mount(null)
    await advance(POLL_INTERVAL * 3)
    expect(sent).toHaveLength(3)
  })
})

describe("les gestes", () => {
  it("les liens d'écriture partent en POST : la synthèse, et « Réessayer » hors de la carte", async () => {
    served = () => Response.json({ errors: { base: ["Non."] } }, { status: 503 })
    const follow = (href: string) => act(async () => place.querySelector<HTMLAnchorElement>(`a[href="${href}"]`)?.click())
    await mount(<AssistantsCard schoolPublicId="lycee" configured />)
    await follow("/teams/schools/lycee/pedagogy-reports")
    const failed = generation({ status: "failed", errorCode: "timeout", retryHref: "/teams/schools/lycee/briefing" })
    await mount(<Probe model={failed} />)
    await follow("/teams/schools/lycee/briefing")
    expect(sent).toEqual([
      { url: "/api/teams/schools/lycee/pedagogy-reports", method: "POST" },
      { url: "/api/teams/schools/lycee/briefing", method: "POST" },
    ])
  })

  it("« Préparer l'appel » remplit la carte ; « Régénérer » redemande ; un refus se lit à sa place", async () => {
    served = () => Response.json({ generation: generation({ status: "done", ready }) })
    await mount(<AssistantsCard schoolPublicId="lycee" configured />)
    await click("Préparer")
    expect(sent).toEqual([{ url: "/api/teams/schools/lycee/briefing", method: "POST" }])
    expect(place.querySelectorAll("#school_crm_briefing li")).toHaveLength(2)

    served = () => Response.json({ errors: { base: ["Déjà en cours."] } }, { status: 409 })
    await click("Régénérer")
    expect(sent).toHaveLength(2)
    expect(place.querySelector("#school_crm_briefing [role=status]")?.textContent).toBe("Déjà en cours.")
    served = () => Response.json({ errors: { base: ["Indisponible."] } }, { status: 503 })
    await click("Préparer")
    expect(place.querySelector("#school_crm_briefing [role=alert]")?.textContent).toBe("Indisponible.")
  })

  it("« Rédiger le message » : l'attente, l'échec et « Réessayer », puis le brouillon, sans fermer la modale", async () => {
    const draft = generation({ kind: "whatsapp_draft" })
    served = ({ method }) =>
      Response.json(method === "POST" ? { generation: { ...draft } } : { ...draft, status: "failed", errorCode: "timeout" })
    await mount(<NewWhatsappDraft followUpPublicId="rel1" reason="Rappeler" configured />)
    await click("Rédiger le message")
    expect(sent).toEqual([{ url: "/api/teams/follow-ups/rel1/whatsapp-draft", method: "POST" }])
    expect(document.body.textContent).toContain("Rédaction du message")
    await advance(POLL_INTERVAL)
    served = () => Response.json({ generation: { ...draft, status: "done", ready: { text: "Bonjour", recipients: [] } } })
    await click("Réessayer")
    expect(document.querySelector("textarea")?.value).toBe("Bonjour")

    served = () => Response.json({ refusal: "busy" })
    await mount(<NewWhatsappDraft key="autre" followUpPublicId="rel2" reason="Rappeler" configured />)
    await click("Rédiger le message")
    expect(document.querySelector("#whatsapp_draft [role=status]")?.textContent).toContain("déjà en cours")
  })

  it("le texte corrigé et le contact choisi passent dans le lien, le compteur et la copie", async () => {
    const copied: string[] = []
    vi.stubGlobal("navigator", { clipboard: { writeText: async (text: string) => void copied.push(text) } })
    const recipients = [
      { name: "Awa", phone: "0701020304" },
      { name: "Yao", phone: "0505060708" },
    ]
    await mount(<Draft publicId="gen1" text="Bonjour" recipients={recipients} />)
    const change = (selector: string, value: string) =>
      act(async () => {
        const element = place.querySelector<HTMLTextAreaElement | HTMLSelectElement>(selector)
        if (!element) throw new Error(`champ absent : ${selector}`)
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")?.set?.call(element, value)
        element.dispatchEvent(new Event(element.tagName === "SELECT" ? "change" : "input", { bubbles: true }))
      })
    await change("textarea", "Bonsoir à vous")
    await change("select", "0505060708")
    expect(place.querySelector("a")?.getAttribute("href")).toBe("https://wa.me/2250505060708?text=Bonsoir%20%C3%A0%20vous")
    expect(place.querySelector("#whatsapp-draft-counter-gen1")?.textContent).toContain("14")
    await click("Copier")
    expect(copied).toEqual(["Bonsoir à vous"])
    vi.unstubAllGlobals()
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    vi.stubGlobal("__ASSETS_VERSION__", "test")
  })

  it("sans micro, un fichier à choisir ; son refus se lit, puis « Réessayer » ramène l'enregistreur", async () => {
    await mount(<Dictation schoolPublicId="lycee" />)
    expect(place.querySelector("#dictation-audio")?.parentElement?.hidden).toBe(false)
    const send = () =>
      act(async () => {
        place.querySelector("form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
        await vi.advanceTimersByTimeAsync(0)
      })
    served = () => Response.json({ errors: { audio: ["Aucun enregistrement reçu."] } }, { status: 422 })
    await send()
    expect(sent).toEqual([{ url: "/api/teams/schools/lycee/dictation", method: "POST" }])
    expect(place.querySelector("#dictation-error")?.textContent).toBe("Aucun enregistrement reçu.")

    served = () => Response.json({ generation: generation({ kind: "dictation", status: "failed", errorCode: "timeout" }) })
    await send()
    expect(shown()).toContain("Il a mis trop de temps.")
    await click("Réessayer")
    expect(place.querySelector("#dictation-form")).not.toBeNull()
    expect(place.querySelector<HTMLElement>("#dictation-error")?.hidden).toBe(true)
  })
})
