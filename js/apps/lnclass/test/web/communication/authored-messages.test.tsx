// @vitest-environment happy-dom
import { act } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import type {
  AnnouncementFormModel,
  AnnouncementValues,
  AuthoredMessage,
  AuthoredMessagesModel,
  EditedAnnouncement,
} from "#contracts/communication/authored-messages.ts"
import type { Role } from "#web/lib/shell.ts"
import { EditAnnouncement } from "#web/screens/communication/authored-messages/edit.tsx"
import { AuthoredMessages } from "#web/screens/communication/authored-messages/index.tsx"
import { NewAnnouncement } from "#web/screens/communication/authored-messages/new.tsx"
import { announcementDates } from "#web/screens/communication/authored-messages/row.tsx"
import { mount, one, press, render, stubApi, texts } from "./support.tsx"

const RECTANGLE = { name: "rect", attributes: { x: "8", y: "8", width: "48", height: "48" }, children: [] }
const DRAWING = { viewBox: "0 0 64 64", shapes: [RECTANGLE] }
const at = (value: string) => `2026-${value}:00.000Z`
const day = (value: string) => value as NonNullable<AuthoredMessage["lastDay"]>
const row = (attributes: Partial<AuthoredMessage> = {}): AuthoredMessage => ({
  publicId: "live",
  title: "Devoirs communs",
  illustration: "exam",
  status: "published",
  audience: "students",
  schoolName: "Collège Les Lauriers",
  classroomNames: [],
  at: at("10-03T08:00"),
  lastDay: day("2026-11-01"),
  theme: "mangue",
  pushRequested: false,
  manageable: true,
  ...attributes,
})
const mine = (rows: AuthoredMessage[], page: Partial<AuthoredMessagesModel> = {}) => (
  <AuthoredMessages model={{ rows, page: 1, pages: 1, ...page }} />
)
const MINE = { role: "school_admin", path: "/announcements/mine" } as const

describe("« Mes annonces »", () => {
  it("vide : le titre, les onglets, « Nouvelle annonce » deux fois ; le retour pour l'enseignant seul", async () => {
    const teacher = await render(mine([]), { ...MINE, role: "teacher" })
    expect(texts(teacher, "h1")).toEqual(["Annonces"])
    expect(texts(teacher, "a[href='/announcements/new']")).toEqual(["Nouvelle annonce", "Nouvelle annonce"])
    expect(teacher.querySelectorAll("#announcement-tabs a")).toHaveLength(2)
    expect(one(teacher, "#announcement-tabs a[aria-current=page][href='/announcements/mine']").textContent).toBe("Mes annonces")
    expect(teacher.textContent).toContain("Vous n'avez encore publié aucune annonce.")
    expect(teacher.querySelector("#my_announcements")).toBeNull()
    expect(teacher.querySelector("#main nav:not(#announcement-tabs) a[href='/teachers']")).not.toBeNull()
    expect((await render(mine([]), MINE)).querySelector("a[href='/teachers']")).toBeNull()
  })

  it("les onglets de la direction et de l'équipe", async () => {
    const tab = async (role: Role) =>
      one(await render(mine([]), { ...MINE, role }), "#announcement-tabs a[href='/announcements/moderation']").textContent
    expect([await tab("school_admin"), await tab("team")]).toEqual(["Enseignants", "Toutes"])
  })

  it.each([
    [{}, "Collège Les Lauriers · Élèves · Publiée le 3 oct. · jusqu'au 1ᵉʳ nov.", "Publiée"],
    [
      { status: "scheduled", audience: "teachers", at: at("10-05T10:00"), lastDay: null },
      "Collège Les Lauriers · Enseignants · Programmée le 5 oct. à 10:00",
      "Programmée",
    ],
    [
      { status: "ended", audience: "school_admins", at: at("10-02T00:00"), lastDay: null },
      "Collège Les Lauriers · Directions · Terminée le 2 oct.",
      "Terminée",
    ],
    [{ status: "draft", at: null, lastDay: null }, "Collège Les Lauriers · Élèves · Brouillon", "Brouillon"],
    [{ status: "archived", at: at("10-04T09:00"), lastDay: null }, "Collège Les Lauriers · Élèves · Archivée le 4 oct.", "Archivée"],
    [{ status: "withdrawn", at: at("10-01T09:00"), lastDay: null }, "Collège Les Lauriers · Élèves · Retirée le 1ᵉʳ oct.", "Retirée"],
    [{ audience: "classrooms", classroomNames: ["3ème B", "3ème C"] }, "3ème B, 3ème C · Publiée le 3 oct. · jusqu'au 1ᵉʳ nov.", "Publiée"],
    [{ audience: "all", schoolName: null }, "Tout le pays · Tous · Publiée le 3 oct. · jusqu'au 1ᵉʳ nov.", "Publiée"],
  ] satisfies [Partial<AuthoredMessage>, string, string][])("AN-08 — %o", async (attributes, line, status) => {
    const root = await render(mine([row(attributes)]), MINE)
    expect(texts(root, "#my_announcement_live p.text-mute")[0]).toBe(line)
    expect(texts(root, "#my_announcement_live .ui-badge")).toEqual([status])
  })

  it("programmée un premier du mois", () =>
    expect(announcementDates({ status: "scheduled", at: at("11-01T10:00"), lastDay: null })).toBe("Programmée le 1ᵉʳ nov. à 10:00"))

  it("AV-07, PN-D7 — la vignette, la pastille du thème nommée avant le titre, la cloche si les élèves sont prévenus", async () => {
    const rows = [
      row({ pushRequested: true }),
      row({ publicId: "photo", illustration: null }),
      row({ publicId: "bus", illustration: DRAWING }),
    ]
    const root = await render(mine(rows), MINE)
    one(root, "#my_announcement_live svg.size-7")
    expect(one(root, "#my_announcement_photo img").getAttribute("src")).toBe("/announcements/photo/image")
    one(root, "#my_announcement_bus svg.size-7.fill-brand-strong rect")
    expect(one(root, "#my_announcement_live span[data-announcement-theme=mangue] + p.font-medium").textContent).toBe("Devoirs communs")
    expect(one(root, "#my_announcement_live span[data-announcement-theme=mangue] .sr-only").textContent).toBe("Thème : Mangue")
    expect(root.querySelectorAll("svg[aria-label='Élèves prévenus par notification']")).toHaveLength(1)
  })

  it("le menu : modifier, et archiver derrière une confirmation ; aucun une fois l'annonce finie", async () => {
    const calls = stubApi({ "POST /api/announcements/live/archive": { body: { redirect: "/announcements/mine" } } })
    const root = await mount(mine([row(), row({ publicId: "ended", status: "ended", manageable: false })]), MINE)
    const line = one(root, "#my_announcement_live")
    one(line, "button[aria-label='Actions pour « Devoirs communs »']")
    expect(one(line, "a[role=menuitem][href='/announcements/live/edit']").textContent).toBe("Modifier")
    expect(one(line, "button[role=menuitem][aria-controls='archive-live']").textContent).toBe("Archiver")
    const dialog = one(line, "dialog#archive-live")
    expect(one(dialog, "h2").textContent).toBe("Archiver cette annonce ?")
    expect(dialog.textContent).toContain("Elle disparaîtra pour tous ses destinataires et ne pourra plus être publiée.")
    expect(one(dialog, "button[data-close]").textContent).toBe("Annuler")
    expect(root.querySelector("#my_announcement_ended [role=menu]")).toBeNull()
    await press(one(dialog, "form button[type=submit]"))
    expect(calls).toContain("POST /api/announcements/live/archive")
  })

  it("la page suivante", async () => {
    one(await render(mine([row()], { pages: 2 }), MINE), "a[href='/announcements/mine?page=2']")
  })
})

type Changes = Partial<Omit<AnnouncementFormModel, "values">> & { values?: Partial<AnnouncementValues> }
const form = ({ values = {}, ...changes }: Changes = {}): AnnouncementFormModel => ({
  schoolName: "Collège Les Lauriers",
  classrooms: [],
  drawings: [],
  departing: [],
  ...changes,
  values: {
    title: "",
    body: "",
    scope: null,
    school_public_id: null,
    audience: null,
    classroom_public_ids: [],
    theme: "ciel",
    illustration: "info",
    published_at: null,
    push_requested: false,
    ...values,
  },
})
const NEW = { role: "school_admin", path: "/announcements/new" } as const
const blank = (changes?: Changes) => <NewAnnouncement model={form(changes)} />
const edited = (changes: Changes = {}, announcement: Partial<EditedAnnouncement> = {}) => (
  <EditAnnouncement
    model={{ ...form(changes), announcement: { publicId: "live", published: true, image: false, audio: false, ...announcement } }}
  />
)
const named = (root: ParentNode, field: string) => [...root.querySelectorAll<HTMLInputElement>(`[name='announcement[${field}]']`)]
const checked = (root: ParentNode, field: string) =>
  named(root, field)
    .filter((input) => input.checked)
    .map(({ value }) => value)
const values = (root: ParentNode, field: string) => named(root, field).map(({ value }) => value)
const THEMES = ["Ciel", "Lagune", "Menthe", "Citron", "Mangue", "Corail", "Hibiscus", "Lavande", "Indigo", "Nuit"]

describe("le formulaire", () => {
  it("création et modification gardent « Annonces » allumé dans le menu", async () => {
    for (const [screen, path] of [
      [blank(), "/announcements/new"],
      [edited(), "/announcements/live/edit"],
    ] as const) {
      const root = await render(screen, { path, role: "school_admin" })
      expect(texts(root, "aside nav a[aria-current=page]").map((text) => text.trim())).toEqual(["Annonces"])
    }
  })

  it("de l'enseignant : ses classes, la bibliothèque, les fichiers et la date", async () => {
    const classrooms = [
      ["3ème B", "b3"],
      ["3ème C", "c3"],
    ] as const
    const root = await render(blank({ classrooms }), { ...NEW, role: "teacher" })
    expect(texts(root, "h1")).toEqual(["Nouvelle annonce"])
    expect(one(root, "#main nav a[href='/announcements/mine']").textContent).toContain("Mes annonces")
    const found = one(root, "form#announcement-form")
    expect(found.getAttribute("action")).toBe("/announcements")
    one(found, "input#announcement_title[maxlength='60'][required]")
    one(found, "textarea#announcement_body[maxlength='140'][rows='3'][required]")
    expect(
      ["title", "body", "classroom_public_ids", "image", "audio", "published_at"].map(
        (field) => one(found, `#announcement_${field}_hint`).textContent,
      ),
    ).toEqual([
      "60 caractères au plus.",
      "10 mots au plus. Les détails peuvent aller dans l'audio.",
      "Les élèves de ces classes la verront.",
      "PNG, JPEG ou WebP, 2 Mo au plus. Elle remplace l'illustration.",
      "MP3 ou M4A, 10 secondes et 1 Mo au plus. Un enregistrement de téléphone convient.",
      "Laissez vide pour publier dès l'envoi.",
    ])
    expect([...found.querySelectorAll<HTMLInputElement>("[type=checkbox]")].map(({ value }) => value)).toEqual(["b3", "c3"])
    expect(values(found, "illustration")).toHaveLength(8)
    expect(checked(found, "illustration")).toEqual(["info"])
    expect(one(found, "input#announcement_image[type=file]").getAttribute("accept")).toBe("image/png,image/jpeg,image/webp")
    expect(one(found, "input#announcement_audio[type=file]").getAttribute("accept")).toBe("audio/mpeg,audio/mp4,.mp3,.m4a")
    one(found, "input#announcement_published_at[type=datetime-local]")
    expect(found.textContent).toContain("L'annonce reste visible 30 jours.")
    expect(texts(found, "[name=commit]")).toEqual(["Enregistrer le brouillon", "Publier"])
    expect(one(found, "a[href='/announcements/mine']").textContent).toBe("Annuler")
    expect([...named(found, "audience"), ...named(found, "push_requested"), ...named(found, "visible_until")]).toEqual([])
    expect(found.querySelector("#announcement-cap-notice, img, audio")).toBeNull()
  })

  it("PN-D6 — de la direction : son établissement, trois audiences sans « Tous », pas de notification", async () => {
    const root = await render(blank(), NEW)
    expect(root.textContent).toContain("Pour Collège Les Lauriers")
    expect(values(root, "audience")).toEqual(["students", "teachers", "school_admins"])
    expect(named(root, "push_requested")).toEqual([])
    expect(root.querySelector("[name^='announcement[classroom_public_ids]']")).toBeNull()
  })

  it("de l'équipe : le pays, sauf venue de la fiche d'un établissement", async () => {
    const national = await render(blank({ schoolName: null }), { ...NEW, role: "team" })
    one(national, "input[type=hidden][name='announcement[scope]'][value=national]")
    expect(national.textContent).toContain("Pour un seul établissement, partez de sa fiche.")
    expect(values(national, "audience")).toEqual(["all", "students", "teachers", "school_admins"])
    const school = await render(blank({ values: { scope: "school", school_public_id: "lauriers" } }), { ...NEW, role: "team" })
    one(school, "input[type=hidden][name='announcement[school_public_id]'][value=lauriers]")
    expect([values(school, "scope"), checked(school, "scope")]).toEqual([["national", "school"], ["school"]])
    expect(school.textContent).toContain("Tout le pays")
  })

  it("PN-D5 — « Prévenir les élèves » suit l'audience", async () => {
    const root = await mount(blank({ schoolName: null, values: { audience: "students", push_requested: true } }), { ...NEW, role: "team" })
    const box = () => one<HTMLInputElement>(root, "input[type=checkbox][name='announcement[push_requested]']")
    expect(root.textContent).toContain("Prévenir les élèves par notification")
    expect([box().checked, box().disabled]).toEqual([true, false])
    await press(one(root, "input[name='announcement[audience]'][value=teachers]"))
    expect([box().checked, box().disabled]).toEqual([false, true])
  })

  it("PN-D10 — publiée, la case est figée telle qu'elle a été choisie ; un brouillon la garde ouverte", async () => {
    const values = { audience: "teachers", push_requested: true }
    const read = async (published: boolean) =>
      render(edited({ schoolName: null, values }, { published }), { role: "team", path: "/announcements/live/edit" })
    const frozen = await read(true)
    one(frozen, "input[type=checkbox][name='announcement[push_requested]'][disabled][checked]")
    expect(frozen.textContent).toContain("Choisi à la publication : il ne change plus.")
    expect((await read(false)).textContent).not.toContain("Choisi à la publication")
  })

  it("d'une annonce publiée : l'avertissement, ses fichiers, ni date ni brouillon", async () => {
    const root = await render(
      edited({ values: { title: "Nouvelles fiches", illustration: "sheets", theme: "mangue" } }, { image: true, audio: true }),
      { role: "school_admin", path: "/announcements/live/edit" },
    )
    expect(texts(root, "h1")).toEqual(["Modifier l'annonce"])
    expect(one(root, "form#announcement-form").getAttribute("action")).toBe("/announcements/live")
    expect(one(root, "div.bg-info-soft").textContent).toBe(
      "Cette annonce est publiée : la modifier la fera réapparaître chez les élèves qui l'avaient masquée.",
    )
    expect([checked(root, "illustration"), checked(root, "theme")]).toEqual([["sheets"], ["mangue"]])
    one(root, "img.size-16[src='/announcements/live/image']")
    one(root, "audio[controls][preload=none][src='/announcements/live/audio']")
    expect(root.textContent).toContain("Retirer l'image")
    expect(root.textContent).toContain("Retirer l'audio")
    expect(named(root, "published_at")).toEqual([])
    expect(root.textContent).not.toContain("L'annonce reste visible 30 jours.")
    expect(texts(root, "[name=commit]")).toEqual(["Publier"])
  })

  it("AV-07 — dix thèmes nommés, « Ciel » coché ; sans JavaScript l'aperçu ne change pas, avec lui il suit le choix", async () => {
    const served = await render(blank(), NEW)
    expect(texts(served, "fieldset .grid-cols-5 label")).toEqual(THEMES)
    expect(checked(served, "theme")).toEqual(["ciel"])
    expect(one(served, "fieldset#announcement-illustrations").getAttribute("data-announcement-theme")).toBeNull()
    const live = await mount(blank(), NEW)
    const preview = () => one(live, "fieldset#announcement-illustrations").getAttribute("data-announcement-theme")
    expect(preview()).toBe("ciel")
    await press(one(live, "input[name='announcement[theme]'][value=mangue]"))
    expect(preview()).toBe("mangue")
  })

  it("AV-08 — les dessins de l'équipe suivent les huit de base ; leur valeur est leur public_id", async () => {
    const drawings = [{ ...DRAWING, publicId: "bus", name: "Bus scolaire" }]
    const root = await render(blank({ drawings, values: { illustration: "bus" } }), NEW)
    const last = one(root, "#announcement-illustrations label:nth-child(9)")
    expect([values(last, "illustration"), checked(root, "illustration"), last.textContent]).toEqual([["bus"], ["bus"], "Bus scolaire"])
    one(last, "svg.size-12.fill-brand-strong rect")
  })

  it.each([
    [["Réunion parents"], "Tu as déjà 3 annonces en ligne. En publiant, « Réunion parents » sera archivée."],
    [["Réunion parents", "Cantine"], "Tu as déjà 4 annonces en ligne. En publiant, « Réunion parents » et « Cantine » seront archivées."],
    [
      ["Réunion parents", "Cantine", "Fiches chapitre 3"],
      "Tu as déjà 5 annonces en ligne. En publiant, « Réunion parents », « Cantine » et « Fiches chapitre 3 » seront archivées.",
    ],
  ])("AV-06 — l'encadré du plafond nomme %o", async (departing, notice) => {
    const root = await render(blank({ departing }), NEW)
    expect(texts(root, "#announcement-cap-notice[role=status] p")).toEqual([
      notice,
      "Programmée, elle archivera à sa parution la plus ancienne alors en ligne.",
    ])
  })
})

async function type(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(input, value)
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })
}

describe("en direct", () => {
  afterEach(() => vi.restoreAllMocks())

  it("AV-01 — le compteur part du texte servi, suit la frappe et n'annonce que les seuils", async () => {
    const root = await mount(blank({ values: { title: "Réunion de parents" } }), NEW)
    const field = one<HTMLInputElement>(root, "#announcement_title")
    const box = field.closest("div:has(> p.tabular-nums)")
    const state = () => {
      const count = one(box ?? root, "p.tabular-nums")
      const tone = ["text-mute", "text-warning", "text-error"].filter((name) => count.classList.contains(name))
      return [count.textContent, ...tone, one(box ?? root, "span[aria-live=polite]").textContent]
    }
    expect(state()).toEqual(["18 / 60", "text-mute", ""])
    await type(field, "a".repeat(40))
    expect(state()).toEqual(["40 / 60", "text-warning", "Il reste 20 caractères."])
    await type(field, "a".repeat(45))
    expect(state()).toEqual(["45 / 60", "text-warning", "Il reste 20 caractères."])
    await type(field, "a".repeat(60))
    expect(state()).toEqual(["60 / 60", "text-error", "Limite atteinte : 60 caractères."])
    await type(field, "a")
    expect(state()).toEqual(["1 / 60", "text-mute", ""])
  })

  it("LA-6 — un audio de 11 s se dit sous le champ, invalide ; 9 s ou une durée illisible efface le message", async () => {
    const players: HTMLAudioElement[] = []
    const createElement = document.createElement.bind(document)
    const root = await mount(blank(), NEW)
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const element = createElement(tag)
      if (tag === "audio") players.push(element as HTMLAudioElement)
      return element
    })
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:audio")
    const revoked = vi.spyOn(URL, "revokeObjectURL").mockReturnValue()
    const input = one<HTMLInputElement>(root, "#announcement_audio")
    const status = () => one(input.closest("div:has(> p[aria-live])") ?? root, "p[aria-live=polite]").textContent
    const choose = (name: string) =>
      act(async () => {
        Object.defineProperty(input, "files", { value: [new File(["x"], name)], configurable: true })
        input.dispatchEvent(new Event("change", { bubbles: true }))
      })
    const measured = (player: HTMLAudioElement | undefined, duration: number) =>
      act(async () => {
        if (!player) throw new Error("aucune lecture lancée")
        Object.defineProperty(player, "duration", { value: duration })
        player.dispatchEvent(new Event("loadedmetadata"))
      })
    await choose("11s.mp3")
    await measured(players[0], 11.06)
    expect(status()).toBe("Cet audio dure 11,1 s : 10 secondes au plus. Raccourcissez l'enregistrement.")
    expect(input.validity.customError).toBe(true)
    await choose("9s.mp3")
    expect([status(), input.validity.customError]).toEqual(["", false])
    await measured(players[1], 10.3)
    expect(status()).toBe("")
    await choose("a.mp3")
    await choose("b.mp3")
    await measured(players[2], 60)
    expect(status(), "un contrôle périmé ne dit plus rien").toBe("")
    await measured(players[3], Number.POSITIVE_INFINITY)
    expect(status()).toBe("")
    expect(revoked).toHaveBeenCalledTimes(4)
  })

  it("AN-18 — refusé, le formulaire garde ses valeurs, montre l'erreur et demande de nouveau les fichiers", async () => {
    const errors = { image: ["Ce fichier n'est pas accepté."], theme: ["Choisissez un thème de la liste."] }
    stubApi({ "POST /api/announcements": { status: 422, body: { errors } } })
    const root = await mount(blank({ values: { title: "Fête", body: "Samedi.", audience: "teachers" } }), NEW)
    const before = one(root, "#announcement_image")
    await press(one(root, "button[value=publish]"))
    expect(one(root, "#announcement_image_error").textContent).toContain("Ce fichier n'est pas accepté.")
    expect(texts(root, "fieldset p.text-error")).toEqual(["Choisissez un thème de la liste."])
    for (const field of ["image", "audio"])
      expect(one(root, `#announcement_${field}_hint`).textContent).toContain("choisissez de nouveau vos fichiers")
    expect(one(root, "#announcement_image")).not.toBe(before)
    expect([one<HTMLInputElement>(root, "#announcement_title").value, checked(root, "audience")]).toEqual(["Fête", ["teachers"]])
  })

  it("un envoi trop lourd (413) dit pourquoi en tête du formulaire", async () => {
    const errors = { base: ["Le fichier est trop volumineux."] }
    stubApi({ "POST /api/announcements": { status: 413, body: { error: "too_large", errors } } })
    const root = await mount(blank({ values: { title: "Fête", body: "Samedi.", audience: "teachers" } }), NEW)
    await press(one(root, "button[value=publish]"))
    expect(texts(root, "#announcement-form [role=alert]")).toEqual(["Le fichier est trop volumineux."])
  })
})
