// @vitest-environment happy-dom
import { act } from "react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { Card, type CardProps } from "#web/screens/communication/messages/card.tsx"
import { card, mount, one, press, render, texts } from "./support.tsx"

type Role = "student" | "teacher" | "school_admin" | null
const rendered = (attributes: Parameters<typeof card>[0], role: Role = null, props: Partial<CardProps> = {}) =>
  render(<Card card={card(attributes)} context="list" dismissible={false} {...props} />, { role })

it("LA-1 — l'équipe signe avec le logo du lecteur : orange pour un enseignant, bleu sinon", async () => {
  for (const [role, logo] of [
    [null, "lnclass.jpeg"],
    ["student", "lnclass.jpeg"],
    ["teacher", "lnclass-teacher.jpeg"],
  ] as const) {
    const root = await rendered({}, role)
    const image = one<HTMLImageElement>(root, "p img.size-5.shrink-0.rounded-sm.object-cover[alt=''][width='20'][height='20']")
    expect(image.getAttribute("src"), String(role)).toContain(`logo/${logo}`)
    expect(image.parentElement?.textContent).toBe("Lnclass")
  }
  const teacher = await rendered({ authorRole: "teacher", materials: "SVT" })
  expect(teacher.querySelector("img")).toBeNull()
  expect(one(teacher, "p span.truncate").textContent).toBe("Mme Kamaté · SVT")
})

it("le texte : dix mots sur deux lignes au plus, toujours échappé (AN-20)", async () => {
  const root = await rendered({ title: "<b>Titre</b>", body: "Un <b>deux</b> trois quatre cinq six sept huit neuf dix onze" })
  expect(one(root, "p.line-clamp-2").textContent).toBe("Un <b>deux</b> trois quatre cinq six sept huit neuf dix…")
  expect(one(root, "h3").textContent).toBe("<b>Titre</b>")
  expect(root.querySelector("b")).toBeNull()
})

it("AN-03, AN-13 — une officielle a son badge, dit aux lecteurs d'écran", async () => {
  const root = await rendered({ authorRole: "school_admin", official: true })
  expect(one(root, "span.sr-only").textContent).toBe(", annonce officielle")
  one(root, "svg.text-brand-strong")
})

it("la croix nomme l'annonce ; masquée, la liste dit « Masquée » et propose « Réafficher »", async () => {
  const shown = await rendered({}, "student", { dismissible: true })
  const form = one(shown, "form.absolute.top-0.right-0")
  expect(form.getAttribute("action")).toBe("/announcements/abc123/dismissal")
  expect(one(form, "button").getAttribute("aria-label")).toBe("Masquer l'annonce « Rentrée »")

  const dismissed = await rendered({ dismissed: true }, "student", { dismissible: true })
  expect(one(dismissed, "span.ui-badge").textContent).toBe("Masquée")
  expect(one(dismissed, "form button").textContent).toBe("Réafficher")
  expect(dismissed.querySelector("form button[aria-label]")).toBeNull()
  expect((await rendered({ dismissed: true }, null, { context: "moderation" })).querySelector(".ui-badge")).toBeNull()
})

it("AV-07 — le thème en attribut, les classes inchangées ; l'image remplace l'illustration", async () => {
  const root = await rendered({ theme: "mangue" })
  const article = one(root, "article#announcement_abc123[data-announcement-theme=mangue][aria-labelledby=announcement_abc123_title]")
  expect(article.className).toBe("relative flex min-h-32 gap-2 rounded-ln bg-brand-soft py-2 pr-2 pl-4 text-school")
  one(root, "svg.size-16[aria-hidden=true][focusable=false][viewBox='0 0 64 64']")

  const image = one(await rendered({ image: true }), "article img[src^='/announcements']")
  expect(["src", "alt", "loading", "decoding", "class"].map((name) => image.getAttribute(name))).toEqual([
    "/announcements/abc123/image",
    "",
    "lazy",
    "async",
    "size-16 rounded-ln object-cover",
  ])
})

it("sur les accueils de l'élève et de l'enseignant, une bannière sans signature ; pas sur celui de la direction", async () => {
  for (const role of ["student", "teacher"] as const) {
    const root = await rendered({ authorRole: "school_admin", official: true }, role, { context: "carousel" })
    expect(one(root, "article").className).toBe("relative flex min-h-40 gap-2 rounded-ln bg-brand-soft py-4 pr-2 pl-5 text-school")
    expect(root.textContent).toContain(", annonce officielle")
    expect(root.textContent).not.toContain("Kamaté")
    one(root, "div.w-28 > svg.size-24")
  }
  const direction = await rendered({ authorRole: "teacher" }, "school_admin", { context: "carousel" })
  expect(one(direction, "span.truncate").textContent).toBe("Mme Kamaté")
})

it("AN-18, LA-7 — le bouton ▶ seulement avec un audio ; rien ne se charge avant l'appui ; aucun téléchargement", async () => {
  const root = await rendered({ audio: true })
  one(root, "button[type=button][data-state=new][aria-label='Écouter le message']")
  one(root, "audio[preload=none][src='/announcements/abc123/audio']")
  expect(root.innerHTML).toMatch(/<noscript><a[^>]*href="\/announcements\/abc123\/audio"/)
  expect(root.innerHTML).not.toMatch(/download|Télécharger/)
  expect(one(root, "p[aria-live=polite]").textContent).toBe("")
  const silent = await rendered({})
  expect(silent.querySelector("audio, button")).toBeNull()
})

const KEY = "lnclass.announcements.played"
const play = vi.fn<(this: HTMLMediaElement) => Promise<void>>()
beforeEach(() => {
  localStorage.clear()
  play.mockReset().mockImplementation(async function (this: HTMLMediaElement) {
    this.dispatchEvent(new Event("playing"))
  })
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(play)
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (this: HTMLMediaElement) {
    this.dispatchEvent(new Event("pause"))
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})
const player = (publicId: string) => <Card card={card({ publicId, audio: true })} context="list" dismissible={false} />
const listen = (root: HTMLElement, publicId: string) => one(root, `#announcement_${publicId} button`)

it("écouter, arrêter, réécouter ; l'écoute est retenue pour la visite suivante", async () => {
  const root = await mount(player("a"))
  const button = listen(root, "a")
  await press(button)
  expect([button.dataset.state, button.getAttribute("aria-label")]).toEqual(["playing", "Arrêter la lecture"])
  expect(JSON.parse(localStorage.getItem(KEY) ?? "")).toEqual({ a: true })
  await press(button)
  expect([button.dataset.state, button.getAttribute("aria-label"), button.classList.contains("opacity-60")]).toEqual([
    "played",
    "Réécouter le message",
    true,
  ])
  expect(listen(await mount(player("a")), "a").dataset.state).toBe("played")
})

it("un seul audio à la fois", async () => {
  const root = await mount([player("a"), player("b")].map((node, index) => <div key={String(index)}>{node}</div>))
  await press(listen(root, "a"))
  await press(listen(root, "b"))
  expect([listen(root, "a").dataset.state, listen(root, "b").dataset.state]).toEqual(["played", "playing"])
})

it("un échec se dit quatre secondes, jamais en silence ; une lecture interrompue n'en est pas un", async () => {
  vi.useFakeTimers()
  const root = await mount(player("a"))
  const status = () => texts(root, "p[aria-live=polite]")
  play.mockRejectedValueOnce(new DOMException("", "AbortError"))
  await press(listen(root, "a"))
  expect(status()).toEqual([""])
  await press(listen(root, "a"))

  play.mockRejectedValueOnce(new DOMException("", "NotSupportedError"))
  await press(listen(root, "a"))
  expect([status(), listen(root, "a").dataset.state]).toEqual([["Audio indisponible sur ce téléphone."], "new"])
  act(() => vi.advanceTimersByTime(4000))
  expect(status()).toEqual([""])
})

it("un stockage illisible vaut « jamais écouté », et reste tel quel", async () => {
  localStorage.setItem(KEY, "{abîmé")
  const root = await mount(player("a"))
  expect(listen(root, "a").dataset.state).toBe("new")
  await press(listen(root, "a"))
  expect([listen(root, "a").dataset.state, localStorage.getItem(KEY)]).toEqual(["playing", "{abîmé"])
})
