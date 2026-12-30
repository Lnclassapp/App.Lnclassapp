import { describe, expect, it } from "vitest"
import type { SchoolHeaderModel, SchoolModel, SchoolRowModel, SchoolsModel } from "#contracts/teams/schools.ts"
import { longDay } from "#web/lib/long-day.ts"
import { schoolSigle } from "#web/screens/school-helper.ts"
import { NewSchoolClassroom } from "#web/screens/teams/school-classrooms/new.tsx"
import { SchoolDeactivation } from "#web/screens/teams/schools/deactivation.tsx"
import { SchoolDeletion } from "#web/screens/teams/schools/deletion.tsx"
import { EditSchool } from "#web/screens/teams/schools/edit.tsx"
import { SchoolHeader } from "#web/screens/teams/schools/header.tsx"
import { Schools } from "#web/screens/teams/schools/index.tsx"
import { JoinRequests } from "#web/screens/teams/schools/join-requests.tsx"
import { School } from "#web/screens/teams/schools/show.tsx"
import { page as rendered, user } from "../public-support.tsx"

const page = (screen: Parameters<typeof rendered>[0]) => rendered(screen, { user: user("team") })
const row: SchoolRowModel = {
  publicId: "lca",
  name: "Lycée Classique",
  sigle: "LCA",
  drenaName: "Abidjan 1",
  schoolType: "mixed",
  cycle: "first",
  status: "active",
  classroomsCount: 12,
  teachersCount: 3,
  crm: null,
}
const list: SchoolsModel = {
  filters: {},
  canManageCrm: false,
  canRegenerateCodes: false,
  drenas: [{ publicId: "abj", name: "Abidjan 1" }],
  owners: [],
  schools: [row],
  totalCount: 1,
  page: 1,
  pages: 1,
  schoolYear: "2026-2027",
}
const crmList: SchoolsModel = {
  ...list,
  canManageCrm: true,
  canRegenerateCodes: true,
  owners: [{ publicId: "awa", name: "Awa Bamba" }],
  schools: [
    { ...row, crm: { stage: "demo_done", ownerName: "Awa Bamba" } },
    { ...row, publicId: "cm", name: "Collège", sigle: null, status: "inactive", crm: { stage: "registered", ownerName: null } },
  ],
  totalCount: 2,
}

describe("la liste", () => {
  it("SC-04 : une ligne par établissement, son menu, sans code ni colonnes du suivi", async () => {
    const { texts, links, count, attributes } = await page(<Schools {...list} />)
    expect(texts("#schools_total")).toEqual(["1 établissement"])
    expect(texts("#schools_list td").slice(0, 7)).toEqual([
      "Lycée ClassiqueLCA",
      "Abidjan 1",
      "Mixte",
      "Premier cycle",
      "Active",
      "12",
      "3",
    ])
    expect(links("#school_lca td a").slice(0, 1)).toEqual([["Lycée Classique", "/teams/schools/lca"]])
    expect(links("#school-actions-lca a")).toEqual([
      ["Modifier", "/teams/schools/lca/edit"],
      ["Désactiver", "/teams/schools/lca/deactivation"],
      ["Supprimer", "/teams/schools/lca/deletion"],
    ])
    expect(count("#schools thead th")).toBe(8)
    // L'espace devant l'infobulle : sans elle, la colonne est plus étroite que dans Rails.
    expect(texts("#schools thead th").find((header) => header.startsWith("Statut"))).toMatch(/^Statut \S/)
    expect(attributes("#schools-filters select", "name")).toEqual(["drena", "school_type", "cycle", "status"])
    expect(count("#schools-codes-menu-slot")).toBe(0)
  })

  it("les gestes de la page : importer, générer après confirmation, plan des classes", async () => {
    const { links, texts, attributes } = await page(<Schools {...list} />)
    expect(links("#schools-header-actions > a")).toEqual([["Importer des établissements", "/teams/imports/new?kind=schools"]])
    expect(texts("#schools-classrooms-menu [role=menuitem]")).toEqual(["Générer les classes manquantes", "Plan des classes"])
    expect(attributes("#generate-classrooms-form", "action")).toEqual(["/teams/schools/classroom-generations"])
    expect(texts("#generate-classrooms-rules strong")).toEqual(["sans aucune classe de l'année scolaire 2026-2027"])
  })

  it("CA-21 : étape sous le nom au téléphone, en colonne dès sm ; un établissement désactivé ne se désactive plus", async () => {
    const { texts, attributes } = await page(<Schools {...crmList} filters={{ stage: "demo_done" }} />)
    expect(texts("#schools thead th").slice(7, 9)).toEqual(["Étape", "Responsable"])
    expect(texts("#school_lca td").slice(7, 9)).toEqual(["Démo faite", "Awa Bamba"])
    expect(texts("#school_cm td").slice(7, 9)).toEqual(["Inscrite", "—"])
    expect(texts("#school_cm td:first-child .sm\\:hidden")).toEqual(["Inscrite"])
    expect(texts("#school-actions-cm a")).toEqual(["Modifier", "Supprimer"])
    expect(attributes("#filter_stage option[selected]", "value")).toEqual(["demo_done"])
    expect(texts("#filter_owner option")).toEqual(["Tous les responsables", "Moi", "Sans responsable", "Awa Bamba"])
  })

  it("UDR-0104 : le menu « Codes » vise la sélection filtrée ; vide, il est désactivé ; filtré par le suivi, il s'efface", async () => {
    const filtered = await page(<Schools {...crmList} filters={{ drena: "abj", search: "", status: "active", stage: "" }} />)
    expect(filtered.attributes("#schools-codes-menu a", "href")).toEqual([
      "/teams/schools/code-regenerations/new?target=school_codes&drena=abj&status=active",
      "/teams/schools/code-regenerations/new?target=classroom_links&drena=abj&status=active",
    ])
    const none = await page(<Schools {...crmList} schools={[]} totalCount={0} />)
    expect(none.count("#schools-codes-menu a")).toBe(0)
    expect(none.texts("#schools-codes-menu [aria-disabled=true]")).toEqual([
      "Régénérer les codes d'établissement (aucun établissement)",
      "Régénérer les liens des classes (aucun établissement)",
    ])
    expect((await page(<Schools {...crmList} filters={{ owner: "me" }} />)).count("#schools-codes-menu-slot")).toBe(0)
  })

  it("vide : on importe ; sans résultat : on efface les filtres ; les pages suivent", async () => {
    const empty = await page(<Schools {...list} schools={[]} totalCount={0} filters={{ search: " " }} />)
    expect(empty.texts("#schools_total")).toEqual(["Aucun établissement"])
    expect(empty.links("#schools_empty a")).toEqual([["Importer des établissements", "/teams/imports/new?kind=schools"]])
    const none = await page(<Schools {...list} schools={[]} totalCount={0} filters={{ search: "zzz" }} />)
    expect(none.links("#schools_empty a")).toEqual([["Effacer les filtres", "/teams/schools"]])
    expect(none.attributes("#filter_search", "value")).toEqual(["zzz"])
    expect((await page(<Schools {...list} pages={2} totalCount={51} />)).attributes("a[rel=next]", "href")).toEqual(["/?page=2"])
  })
})

const header: SchoolHeaderModel = {
  ...{ publicId: "lca", name: "Lycée Classique", sigle: "LCA", drenaName: "Abidjan 1", schoolType: "public", cycle: "both" },
  status: "active",
  nationalCode: "012345",
  code: { schoolCode: "K7M-4QZ", inviteUrl: "http://localhost/i/0123456789ab", rotatedAt: "2026-10-16T09:00:00.000Z" },
  canRegenerateCodes: true,
}

describe("l'en-tête de la fiche", () => {
  it("CE-06, IE-08, RM-13 : le code, sa date et le lien d'invitation ; les gestes d'un établissement actif", async () => {
    const { texts, links, count, attributes } = await page(<SchoolHeader school={header} />)
    expect(texts("#school_code_value")).toEqual(["K7M-4QZ"])
    expect(texts("#school_code_rotated_at")).toEqual(["Changé le 16 octobre 2026"])
    expect(links("#school_code_link")).toEqual([["http://localhost/i/0123456789ab", "http://localhost/i/0123456789ab"]])
    expect(texts("#school_national_code dd")).toEqual(["012345"])
    expect(links('a[href$="/classrooms/new"]')).toEqual([["Ajouter une classe", "/teams/schools/lca/classrooms/new"]])
    expect(texts("#school-header-actions [role=menuitem]")).toEqual([
      "Inviter la direction",
      "Publier une annonce",
      "Modifier",
      "Régénérer le code",
      "Régénérer les liens des classes",
      "Désactiver",
    ])
    expect(links("#school-header-actions a").map(([, href]) => href)).toEqual([
      "/teams/schools/lca/staff-invitations/new",
      "/announcements/new?school=lca",
      "/teams/schools/lca/edit",
      "/teams/schools/code-regenerations/new?target=classroom_links&school=lca",
    ])
    expect(attributes("#regenerate-school-code-form, #deactivate-school-header-form", "action")).toEqual([
      "/teams/schools/lca/code",
      "/teams/schools/lca/deactivate",
    ])
    expect(texts("#regenerate-school-code-form")[0]).toContain("L'ancien code K7M-4QZ cessera aussitôt")
    expect(count(".text-warning")).toBe(0)
  })

  it.each([
    ["draft", ["Modifier", "Régénérer le code", "Désactiver"]],
    ["inactive", ["Modifier", "Régénérer le code"]],
  ])("« %s » : ni classe, ni direction, ni annonce ; le code n'ouvre rien", async (status, entries) => {
    const code = { ...header.code, rotatedAt: null }
    const given = { ...header, status, code, sigle: null, nationalCode: null, canRegenerateCodes: false }
    const { texts, count } = await page(<SchoolHeader school={given} />)
    expect(texts("#school-header-actions [role=menuitem]")).toEqual(entries)
    expect(texts("p.text-warning")).toEqual(["Tant que l'établissement n'est pas actif, ce code ne permet pas de s'inscrire."])
    expect(count('a[href$="/classrooms/new"], #school_code_rotated_at, #school_national_code')).toBe(0)
    expect(texts("#school_header [aria-hidden=true]")[0]).toBe("LYC")
  })
})

describe("la fiche", () => {
  const empty: SchoolModel = {
    school: header,
    schoolYear: "2026-2027",
    classroomsCount: 0,
    levelClassrooms: [],
    levels: [],
    archivesShown: false,
    staff: { staff: [], byCodeCount: 0, codeCap: 3, archived: [], canRestore: false, canChangePosition: false },
    joinRequests: [],
    teachers: [],
    canManageCrm: false,
  }
  const svt = { name: "SVT", category: "science" }
  const classroom = { publicId: "c1", name: "6ème 1", status: "active", studentsCount: 2, teacherNames: ["Awa Koné"], joinUrl: null }
  const level = { slug: "6eme", name: "6ème", hiddenCount: 0, studentsCount: 2, teachersCount: 1, archived: [] }

  it("sans classe ni enseignant ; « content » n'a pas le bloc « Suivi »", async () => {
    const { texts, links, count, attributes } = await page(<School {...empty} />)
    expect(texts("h1")).toEqual(["Lycée Classique"])
    expect(texts("#school_classrooms_title, #school_teachers_title")).toEqual(["Classes", "Enseignants"])
    expect(texts("#school_classrooms, #school_teachers").join()).toMatch(/Aucune classe cette année.*Aucun enseignant rattaché/)
    expect(links('a[target="_blank"]')).toEqual([["Imprimer les affiches des classes", "/schools/lca/posters"]])
    expect(attributes("nav a[href='/teams/schools']", "href")).toContain("/teams/schools")
    expect(count("#school_join_requests, #school_crm")).toBe(0)
    expect(count("div#school_archived_staff")).toBe(1)
  })

  it("SC-05, IE-15, ID-18 : classes par niveau, direction, demandes, enseignants et leur voie d'arrivée", async () => {
    const teacher = (name: string, joinedVia: string | null, referrerName: string | null = null, primary = true) => ({
      ...{ name, joinedVia, referrerName, primary },
      materials: [svt],
    })
    const kofi = { publicId: "kofi", name: "Kofi Yao", position: "head", joinedVia: "code", isViewer: false, removable: true } as const
    const model: SchoolModel = {
      ...empty,
      classroomsCount: 1,
      levels: [{ ...level, classrooms: [classroom] }],
      staff: { ...empty.staff, staff: [{ ...kofi, joinedAt: "2026-10-01T08:00:00Z" }], byCodeCount: 1, canChangePosition: true },
      joinRequests: [{ publicId: "dem", name: "Ali Brou", contact: null, materials: [], createdAt: "2026-10-02T08:00:00Z" }],
      teachers: [
        teacher("Yao Brou", "colleague", "Koné Awa"),
        teacher("Ali Bamba", "colleague"),
        teacher("Ama Diallo", "team", null, false),
        teacher("Ibrahim Koné", null),
      ],
      canManageCrm: true,
    }
    const { texts, count, attributes } = await page(<School {...model} />)
    expect(texts("#school_classrooms_title, #school_teachers_title")).toEqual(["Classes (1)", "Enseignants (4)"])
    expect(count("#level_6eme #classroom_c1")).toBe(1)
    expect(attributes("#staff-actions-kofi a", "href")).toEqual(["/teams/schools/lca/staff/kofi/position/edit"])
    expect(attributes("#remove-staff-kofi-form", "action")).toEqual(["/teams/schools/lca/staff/kofi"])
    expect(count("#school_join_requests, #school_crm")).toBe(2)
    expect(texts("#school_teachers_title + ul li p.text-xs")).toEqual([
      "Inscription : lien d'un collègue (Koné Awa)",
      "Inscription : lien d'un collègue",
      "Inscription : lien de l'équipe",
    ])
    expect(texts("#school_teachers_title + ul li").map((said) => said.includes("Établissement secondaire"))).toEqual([
      false,
      false,
      true,
      false,
    ])
  })
})

it("CP-12 : une demande en attente, son numéro par paires, « Valider » et « Refuser »", async () => {
  const materials = [{ name: "SVT", category: "science" }]
  const request = { publicId: "dem", name: "Awa Koné", contact: "0501020304", materials, createdAt: "2026-10-01T08:00:00.000Z" }
  const { texts, attributes, count } = await page(<JoinRequests schoolPublicId="lca" requests={[request]} />)
  expect(texts("#school_join_requests_title")).toEqual(["Enseignants en attente (1)"])
  const said = texts("#join_request_dem").join()
  for (const text of ["Awa Koné", "05 01 02 03 04", "SVT", "Demande du 1er octobre 2026"]) expect(said).toContain(text)
  expect(attributes("#join_request_dem form", "action")).toEqual(Array(2).fill("/teams/schools/lca/join-requests/dem"))
  expect(attributes("input[name=decision]", "value")).toEqual(["approve", "reject"])
  expect(count("#reject-join-request-dem #reject-join-request-dem-form")).toBe(1)
})

it("SC-06 : la modification reprend les valeurs ; le cycle en boutons radio", async () => {
  const values = { drena_public_id: "abj", name: "Lycée Classique", sigle: "LCA", school_type: "private", status: "draft" }
  const model = { publicId: "lca", values: { ...values, cycle: "first", national_code: "023456" }, drenas: list.drenas }
  const { attributes, texts } = await page(<EditSchool {...model} />)
  expect(texts("#school-modal h2")).toEqual(["Modifier l'établissement"])
  expect(attributes("#school-form", "action")).toEqual(["/teams/schools/lca"])
  expect(attributes("#school_name, #school_sigle, #school_national_code", "value")).toEqual(["Lycée Classique", "LCA", "023456"])
  expect(attributes("#school-form option[selected]", "value")).toEqual(["abj", "private", "draft"])
  expect(attributes("input[name='school[cycle]'][checked]", "value")).toEqual(["first"])
})

it("SC-07 : désactivation et suppression, seules, ont leur retour à la liste", async () => {
  const school = { publicId: "lca", name: "Lycée Classique" }
  for (const [screen, name, title] of [
    [<SchoolDeactivation key="a" {...school} />, "deactivate", "Désactiver « Lycée Classique » ?"],
    [<SchoolDeletion key="b" {...school} />, "delete", "Supprimer « Lycée Classique » ?"],
  ] as const) {
    const { texts, links, attributes } = await page(screen)
    expect(texts(`#${name}-school-lca h2`)).toEqual([title])
    expect(attributes(`#${name}-school-form-lca`, "action")).toEqual([`/teams/schools/lca${name === "delete" ? "" : "/deactivate"}`])
    expect(links("#back-to-schools")).toEqual([["← Établissements", "/teams/schools"]])
  }
})

it("CL-01 : l'ajout d'une classe, séries rangées sous leur niveau, 80 élèves", async () => {
  const model = {
    ...{ schoolPublicId: "lca", schoolName: "Lycée Classique", schoolYear: "2026-2027", maxStudents: 80 },
    levels: [
      { slug: "6eme", name: "6ème" },
      { slug: "tle", name: "Tle" },
    ],
    seriesGroups: [{ level: "Tle", series: [{ slug: "d", name: "D" }] }],
  }
  const { texts, attributes, html } = await page(<NewSchoolClassroom {...model} />)
  expect(html).toContain("Lycée Classique · année scolaire 2026-2027")
  expect(texts("#classroom_level_slug option")).toEqual(["Choisir un niveau", "6ème", "Tle"])
  expect(texts("#classroom_series_slug > option")).toEqual(["Aucune série"])
  expect(attributes("#classroom_series_slug optgroup", "label")).toEqual(["Tle"])
  expect(texts("#classroom_series_slug optgroup option")).toEqual(["D"])
  expect(attributes("#classroom_max_students", "value")).toEqual(["80"])
  expect(attributes("#classroom-form", "action")).toEqual(["/teams/schools/lca/classrooms"])
})

it("une date longue ; le premier du mois s'écrit « 1er »", () => {
  expect([longDay("2026-10-16T09:00:00Z"), longDay("2026-10-01T09:00:00Z")]).toEqual(["16 octobre 2026", "1er octobre 2026"])
})

it.each([
  [" CSMT ", "Collège Saint Michel de Treichville", "CSMT"],
  [null, "Lycée Moderne de Treichville", "LMT"],
  ["", "Groupe Scolaire Modèle Savane", "GSMS"],
  [null, "Collège Évangélique Moderne d'Abobo Anyama", "CEMA"],
  [null, "Lycée", "LYC"],
  [null, "", ""],
])("UDR-0173 : le sigle de « %s » / « %s » est « %s »", (sigle, name, expected) => {
  expect(schoolSigle({ sigle, name })).toBe(expected)
})
