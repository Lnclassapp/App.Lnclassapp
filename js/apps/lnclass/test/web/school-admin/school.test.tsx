// @vitest-environment happy-dom
import { act } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { DirectionSchoolModel } from "#contracts/school-admin/schools.ts"
import { School } from "#web/screens/school-admin/schools/show.tsx"
import { mount, one, render, stubApi, texts } from "../communication/support.tsx"

const member = { joinedVia: "code", joinedAt: "2026-10-01T09:00:00Z", position: "head", isViewer: false, removable: true } as const
const school: DirectionSchoolModel = {
  ...{ name: "Lycée Moderne de Bouaké", type: "private", status: "active", link: "https://exemple.test/i/0123456789ab", rankNote: null },
  structureManageable: true,
  levelClassrooms: [
    {
      ...{ key: "6eme", label: "6ème", levelSlug: "6eme", seriesSlug: null, count: 2 },
      ...{ lastClassroom: { publicId: "sixieme2", name: "6ème 2" }, open: true },
    },
  ],
  staff: [
    { ...member, publicId: "kofi", name: "Kofi Yao", isViewer: true, removable: false },
    { ...member, publicId: "aya", name: "Aya Koné", position: "deputy" },
  ],
  ...{ byCodeCount: 2, codeCap: 3, newcomer: false },
}
const at = { role: "school_admin", path: "/school-admin/school" } as const
const page = (given: Partial<DirectionSchoolModel> = {}) => render(<School school={{ ...school, ...given }} />, at)
const actions = (html: ParentNode) => [...html.querySelectorAll("main form")].map((form) => form.getAttribute("action"))

describe("« Établissement » de la direction", () => {
  it("GD-01, GD-03 : le lien à lire, copier et partager, sans « Changer le lien » ; la page est courante dans la navigation", async () => {
    const html = await page()
    expect(texts(html, "h1")).toEqual(["Lycée Moderne de Bouaké"])
    expect(texts(html, "aside nav a[aria-current=page]").map((text) => text.trim())).toEqual(["Établissement"])
    const link = one(html, "#school_link a#school_link_value")
    expect([link.getAttribute("href"), link.textContent, link.getAttribute("aria-labelledby")]).toEqual([
      school.link,
      school.link,
      "school_link_label",
    ])
    const block = one(html, "#school_link")
    expect(block.textContent).toContain("Inviter vos enseignants")
    expect(one(block, 'button[aria-label="Copier le lien d\'inscription"]').textContent).toContain("Copier le lien")
    expect(one(block, "button#school_link_whatsapp").textContent).toContain("Partager sur WhatsApp")
    expect(block.textContent).not.toContain("Changer le lien")
    expect(one(html, "a[href='/school-admin/posters']").textContent).toContain("Imprimer les affiches")
    expect(html.querySelector("#school_inactive_notice, #rank_note")).toBeNull()
  })

  it("ID-11 : la direction après le lien ; menu et confirmation sur les autres seulement, vers l'adresse de la direction", async () => {
    const html = await page()
    expect(html.querySelector("#school_link + #school_staff")).not.toBeNull()
    expect(one(html, "#school_staff_places").textContent).toContain("2 / 3")
    expect(one(html, "#school_staff_kofi").textContent).toMatch(/Kofi Yao\s+\(vous\)/)
    expect(html.querySelector("#school_staff_kofi [aria-haspopup]")).toBeNull()
    expect(one(html, "#school_staff_aya [aria-haspopup=menu]").getAttribute("aria-label")).toContain("Aya Koné")
    expect(one(html, "form#remove-staff-aya-form").getAttribute("action")).toBe("/school-admin/school/staff/aya")
    expect(html.querySelector("#school_staff_newcomer")).toBeNull()
    const none = school.staff.map((row) => ({ ...row, removable: false }))
    const newcomer = await page({ newcomer: true, staff: none })
    expect(newcomer.querySelector("#school_staff_newcomer")).not.toBeNull()
    expect(newcomer.querySelector("#school_staff [aria-haspopup]")).toBeNull()
  })

  it("« + » et « − » visent la direction ; inactif, l'avis et aucun geste ; vie scolaire, la note et aucun geste, le lien reste", async () => {
    const own = ["/school-admin/school/level-classrooms", "/school-admin/school/level-classrooms/sixieme2"]
    expect(actions(await page())).toEqual(expect.arrayContaining(own))
    const staff = school.staff.map((row) => ({ ...row, removable: false }))
    const inactive = await page({ status: "inactive", structureManageable: false, staff })
    expect(one(inactive, "#school_inactive_notice").textContent).toBe(
      "Cet établissement n'est pas actif : vous pouvez consulter, mais pas modifier.",
    )
    const secretary = await page({ rankNote: "Votre fonction (Secrétaire) ne permet pas ces gestes.", structureManageable: false, staff })
    expect(one(secretary, "#rank_note").textContent).toContain("Votre fonction (Secrétaire)")
    for (const html of [inactive, secretary]) {
      expect(html.querySelector("#level_classrooms_6eme")).not.toBeNull()
      expect(html.querySelector("#school_level_classrooms form, #level_classrooms_6eme button, #school_staff form")).toBeNull()
      expect(html.querySelector("#school_link_whatsapp")).not.toBeNull()
    }
  })
})

describe("AD-17 : l'activité récente, lue à la première apparition", () => {
  const appear: (() => void)[] = []
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        appear.push(() => callback([{ isIntersecting: true }]))
      }
      observe() {}
      disconnect() {}
    },
  )
  afterEach(() => appear.splice(0))

  const feed = async (reply: { status?: number; body: unknown }) => {
    const calls = stubApi({ "GET /api/school-admin/activity": reply })
    const html = await mount(<School school={school} />, at)
    const block = one(html, "#direction_home_activity_feed")
    expect([calls, block.querySelectorAll("[role=status]").length]).toEqual([[], 1])
    await act(async () => {
      for (const show of appear) show()
    })
    await vi.waitFor(() => expect(block.querySelector("[aria-busy=true]")).toBeNull())
    expect(calls).toEqual(["GET /api/school-admin/activity"])
    return block
  }

  it("chargée dans son bloc", async () => {
    const block = await feed({ body: { today: "2026-10-04", events: [] } })
    expect(block.textContent).toBe("Rien de nouveau ces 30 derniers jours")
  })

  it("en panne, son bloc seul le dit et mène à l'accueil de la direction", async () => {
    const block = await feed({ status: 503, body: { error: "unavailable" } })
    expect(one(block, "a").getAttribute("href")).toBe("/school-admin/classrooms")
  })
})
