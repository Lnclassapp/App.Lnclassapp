import type { TeacherTodayGesture } from "@lnclass/domain/classroom/entities/teacher-today"
import { beforeAll, describe, expect, it } from "vitest"
import type { TeacherHomeAssignment, TeacherHomeClassroom, TeacherHomeLevel, TeacherHomeModel } from "#contracts/classroom/teacher-homes.ts"
import type { TeachingSelectionModel } from "#contracts/classroom/teaching-selections.ts"
import type { ShellModel, ShellUser } from "#web/lib/shell.ts"
import { TeacherHome } from "#web/screens/classroom/teacher-homes/show.tsx"
import { TeacherMenu } from "#web/screens/classroom/teacher-menus/show.tsx"
import { TeachingSelection } from "#web/screens/classroom/teaching-selections/index.tsx"
import { Carousel } from "#web/screens/communication/messages/views.ts"
import { Referrals } from "#web/screens/identity/referrals/show.tsx"
import { page } from "../public-support.tsx"

// Le `loader` de la page attend ce morceau.
beforeAll(() => Carousel.preload?.())

const teacher: ShellUser = {
  name: "Awa Traoré",
  role: "teacher",
  detail: null,
  avatarUrl: null,
  publicId: "awa",
  about: { gender: null, classroom: null, material: "SVT", school: "Lycée moderne 2", sigle: "LM2", materialNames: ["SVT"] },
}
const shell: Partial<ShellModel> = {
  user: teacher,
  teacherSchools: [{ publicId: "lm2", name: "Lycée moderne 2", sigle: "LM2", current: true }],
}
const HEADER = "header.sticky.h-bar"

const classroom = (index: number): TeacherHomeClassroom => ({
  publicId: `c${index}`,
  name: `Tle D ${index}`,
  levelName: "Tle",
  students: 4,
})
const level = (levelSlug: string, seriesSlug: string | null, label: string): TeacherHomeLevel => ({
  levelSlug,
  seriesSlug,
  label,
  shortLabel: label,
})
const work = (index: number, given: Partial<TeacherHomeAssignment> = {}): TeacherHomeAssignment => ({
  publicId: `a${index}`,
  exerciseTitle: `Devoir ${index}`,
  classroomPublicId: "c1",
  classroomName: "Tle D 1",
  dueOn: "2026-12-12",
  pending: 3,
  done: 1,
  present: 4,
  materialName: "SVT",
  materialSlug: "svt",
  materialCategory: "science",
  ...given,
})
const gesture = (
  kind: TeacherTodayGesture["kind"],
  classroomPublicId: string,
  given: Partial<TeacherTodayGesture> = {},
): TeacherTodayGesture => ({
  kind,
  classroomPublicId,
  classroomName: "Tle D 1",
  levelShort: "Tle D",
  levelSlug: "tle",
  seriesSlug: "d",
  count: 3,
  assignmentPublicId: "a1",
  assignmentTitle: "Compter les syllabes de vers",
  dueOn: "2026-12-07",
  questionNumber: 2,
  answered: 4,
  ...given,
})
const home = (given: Partial<TeacherHomeModel> = {}): TeacherHomeModel => ({
  on: "2026-12-09",
  schoolLabel: "LM2",
  materials: [{ name: "SVT", slug: "svt" }],
  classrooms: [classroom(1)],
  courseLevels: [level("tle", "d", "Tle D")],
  gettingStarted: null,
  today: [],
  history: [],
  announcements: { cards: [], anyReadable: false },
  invite: { schoolName: "Lycée moderne 2", link: "https://lnclass.test/i/0123456789ab" },
  pendingColleagues: null,
  ...given,
})
const show = (given: Partial<TeacherHomeModel> = {}, frame: Partial<ShellModel> = {}) =>
  page(<TeacherHome {...home(given)} />, { ...shell, ...frame })

describe("l'accueil de l'enseignant", () => {
  it("les sections dans l'ordre, sous le bandeau et l'en-tête ; une section vide n'existe pas", async () => {
    const full = await show({
      gettingStarted: { steps: [], firstClassroomPublicId: "c1" },
      today: [gesture("chase", "c1")],
      history: [work(1)],
    })
    const sections = "#teacher_home > section, #teacher_home > div > section"
    expect(full.attributes(sections, "id")).toEqual([
      "teacher_home_getting_started",
      "teacher_home_today",
      "teacher_home_classrooms",
      "teacher_home_courses",
      "teacher_home_history",
    ])
    expect([full.count("header.teacher-band.bg-brand"), full.count(HEADER), full.count("dialog#install_banner")]).toEqual([1, 1, 1])
    expect(full.count("#teacher_home_sheet.-mt-wave-lap.rounded-t-wave.bg-mist #teacher_home.space-y-3")).toBe(1)
    const calm = await show()
    expect(calm.attributes(sections, "id")).toEqual(["teacher_home_classrooms", "teacher_home_courses"])
    expect(calm.html).not.toMatch(/rien à faire|Cette semaine/i)
  })

  it("trois gestes : relancer poste vers WhatsApp, revoir et donner sont des liens", async () => {
    const { texts, count, links, attributes } = await show({
      today: [
        gesture("chase", "c1"),
        gesture("remediate", "c2"),
        gesture("assign_next", "c3", { count: 9 }),
        gesture("chase", "c4", { count: 1 }),
      ],
    })
    expect(texts("#teacher_home_today_title")).toEqual(["À faire aujourd'hui · 4"])
    expect(count("#teacher_home_today_title.sr-only")).toBe(0)
    const [chase] = texts("#today_chase_c1")
    expect(chase).toContain("Relancer 3 élèves de Tle D 1")
    expect(chase).toContain("« Compter les syllabes de vers » · échu lundi")
    expect(attributes("#today_chase_c1 form", "action")).toEqual(["/classrooms/c1/assignments/a1/reminder"])
    expect(attributes("#today_chase_c1 form", "target")).toEqual(["_blank"])
    expect(count("#today_chase_c1 a")).toBe(0)
    expect(attributes("#today_remediate_c2 a", "href")).toEqual(["/classrooms/c2/assignments/a1#class_remediation"])
    expect(texts("#today_remediate_c2")[0]).toContain("3 élèves sur 4 se trompent · exercice de remédiation prêt")
    expect(count("#today_remediate_c2 form, #today_remediate_c2 button")).toBe(0)
    expect(links("#today_assign_next_c3 a")[0]).toEqual([
      expect.stringContaining("dernier devoir il y a 9 jours"),
      "/courses?level=tle&material=svt&series=d",
    ])
    expect(count("#teacher_home_today li[hidden]")).toBe(1)
    expect(texts("#teacher_home_today button").at(-1)).toBe("Voir plus (1)")
  })

  it("la liste du jour illisible le dit, avec « Réessayer », et laisse les autres sections", async () => {
    const { links, count } = await show({ today: null })
    expect(links("#teacher_home_today [role=alert] a")).toEqual([["Réessayer", "/teachers"]])
    expect(count("#teacher_home_classrooms li[id^=classroom_]")).toBe(1)
  })

  it("la liste de démarrage : quatre étapes en mots, chacune avec son action", async () => {
    const steps = [
      { key: "classrooms", done: true, progress: null },
      { key: "share", done: false, progress: null },
      { key: "students", done: false, progress: 4 },
      { key: "assignment", done: false, progress: null },
    ] as const
    const { texts, attributes, links } = await show({ gettingStarted: { steps, firstClassroomPublicId: "c1" } })
    expect(texts("#teacher_home_getting_started > p")).toEqual(["1 étape sur 4"])
    expect(texts("#teacher_home_getting_started li")).toEqual([
      expect.stringMatching(/^Fait ?Choisir vos classes$/),
      expect.stringMatching(/^À faire.*Partager$/),
      expect.stringMatching(/^4 \/ 5 ?5 élèves inscrits.*Affichez le QR code en classe.*QR code$/),
      expect.stringMatching(/^À faire ?Donner un premier devoir ?Choisir$/),
    ])
    expect(attributes("#getting_started_share form", "action")).toEqual(["/classrooms/c1/link-shares"])
    expect(links("#teacher_home_getting_started a")).toEqual([
      ["QR code", "/classrooms/c1#classroom_link"],
      ["Choisir", "/courses?level=tle&material=svt&series=d"],
    ])
    // Sans classe : ni lien à partager, ni QR, ni section « Mes classes ».
    const alone = await show({
      classrooms: [],
      courseLevels: [],
      gettingStarted: { steps: steps.map((step) => ({ ...step, done: false })), firstClassroomPublicId: null },
    })
    expect(alone.links("#teacher_home_getting_started a")).toEqual([
      ["Choisir", "/teachers/classrooms"],
      ["Choisir", "/courses?material=svt"],
    ])
    expect(alone.count("#teacher_home_getting_started form, #teacher_home_classrooms")).toBe(0)
  })

  it("« Mes classes » : sigle, copies rendues et effectif ; trois montrées, le reste et l'ajout derrière « Voir plus »", async () => {
    const { texts, count, attributes } = await show({
      classrooms: [1, 2, 3, 4, 5].map(classroom),
      history: [work(1), work(2, { done: 2 })],
    })
    expect(texts("#classroom_c1")[0]).toContain("3 rendus sur 8 · 4 élèves")
    expect(texts("#classroom_c1 span.bg-tint-indigo")).toEqual(["TD1"])
    expect(attributes("#classroom_c1 [role=progressbar]", "aria-valuemax")).toEqual(["8"])
    expect(count("#classroom_c2 [role=progressbar]")).toBe(0)
    expect(count("#teacher_home_classrooms li[id^=classroom_][hidden], #add_classroom[hidden]")).toBe(3)
    expect(texts("#teacher_home_classrooms button")).toEqual(["Voir plus (2)"])
    expect(count("#teacher_home_classrooms .bg-warning-soft, #teacher_home_classrooms .text-warning")).toBe(0)
  })

  it("sans classe mais un devoir déjà donné : la carte « Ajoutez vos classes » est la seule porte", async () => {
    const { links, texts } = await show({ classrooms: [] })
    expect(links("#add_classroom a").map(([, href]) => href)).toEqual(["/teachers/classrooms"])
    expect(texts("#add_classroom p")[0]).toBe("LM2")
  })

  it("les cours : un rond par niveau, puis « Révisions », « Inviter » et « Plus » ; plusieurs matières, aucun filtre", async () => {
    const slugs = ["6eme", "5eme", "4eme", "3eme", "2nde", "1ere", "tle"]
    const courseLevels = slugs.map((slug) => level(slug, null, slug))
    const ids = async (given: Partial<TeacherHomeModel>, frame = {}) =>
      (await show(given, frame)).attributes("#teacher_home_course_levels a", "id").map((id) => id?.replace("course_level_", ""))
    expect(await ids({ courseLevels })).toEqual([...slugs, "invite"])
    expect(await ids({ courseLevels: [...courseLevels, level("tle", "d", "Tle D")] })).toEqual([...slugs.slice(0, 6), "invite", "more"])
    expect(await ids({ courseLevels }, { studyRoom: true })).toEqual([...slugs.slice(0, 5), "study_room_home_link", "invite", "more"])

    const one = await show()
    expect(one.texts("#teacher_home_courses_title")).toEqual(["Fiches de cours · SVT"])
    expect(one.texts("#course_level_tle_d .sr-only").join("")).toContain("fiches de cours de SVT")
    const [address] = one.attributes("#course_level_invite", "href")
    expect(decodeURIComponent(address ?? "")).toMatch(
      /^https:\/\/wa\.me\/\?text=.*Lycée moderne 2.*https:\/\/lnclass\.test\/i\/0123456789ab/s,
    )
    const many = await show({ materials: [...home().materials, { name: "Maths", slug: "maths" }] })
    expect(many.attributes("#course_level_tle_d", "href")).toEqual(["/courses?level=tle&series=d"])
  })

  it("sans matière : une invitation à les choisir ; établissement fermé et sans niveau, aucune grille", async () => {
    const { links, count } = await show({ materials: [] })
    expect(links("#teacher_home_courses_no_materials a").map(([, href]) => href)).toEqual(["/profile/materials/edit"])
    expect(count("#teacher_home_course_levels")).toBe(0)
    const closed = await show({ courseLevels: [], invite: null })
    expect([closed.count("#teacher_home_courses_empty"), closed.count("#teacher_home_course_levels")]).toEqual([1, 0])
  })

  it("l'historique : titre entier, échéance, compte et retard ; la matière dite dès qu'il y en a deux", async () => {
    const history = [
      work(1),
      work(2, { dueOn: "2026-12-07", pending: 2 }),
      work(3, { dueOn: null }),
      work(4, { dueOn: "2026-12-07", pending: 0 }),
    ]
    const { texts, count, attributes } = await show({ history })
    const rows = texts("#teacher_home_history li")
    expect(rows[0]).toMatch(/Devoir 1.*Tle D 1 · à rendre.*1\/4/)
    expect(rows.map((row) => /en retard/.test(row))).toEqual([false, true, false, false])
    expect(attributes("#history_a1 a", "href")).toEqual(["/classrooms/c1/assignments/a1"])
    expect(count("#teacher_home_history li[hidden]")).toBe(1)
    const many = await show({ history, materials: [...home().materials, { name: "Maths", slug: "maths" }] })
    expect(many.texts("#history_a1")[0]).toMatch(/SVT Tle D 1/)
  })

  it("« Collègues en attente » : le nom, les matières, le jour et « Je confirme »", async () => {
    const { attributes, texts } = await show({
      pendingColleagues: {
        schoolName: "Lycée moderne 2",
        requests: [{ publicId: "r1", name: "Aya Kouassi", materials: [{ name: "SVT", category: "science" }], requestedOn: "2026-12-08" }],
      },
    })
    expect(texts("#join_request_r1")[0]).toMatch(/Aya Kouassi.*SVT.*8 décembre 2026/)
    expect(attributes("#join_request_r1 form", "action")).toEqual(["/teachers/join-requests/r1/vouch"])
    expect(attributes("#join_request_r1 button", "aria-label")[0]).toContain("Aya Kouassi")
  })
})

describe("« Quelles classes enseignez-vous ? »", () => {
  const selection: TeachingSelectionModel = {
    schoolLabel: "LCA",
    onboarded: false,
    declaredCount: 1,
    levels: [
      { name: "6ème", classrooms: [{ publicId: "s1", name: "6ème 1", declared: false }] },
      { name: "3ème", classrooms: [{ publicId: "t1", name: "3ème B", declared: true }] },
    ],
  }
  it("une bascule par classe, le compteur dans le sous-titre et « Terminer » ; aucun retour avant la fin", async () => {
    const { texts, attributes, count } = await page(<TeachingSelection {...selection} />, shell)
    expect(texts("#inner_subtitle")[0]).toMatch(/^Au LCA · 1 classe cochée\. /)
    expect(count("#inner_subtitle > #teaching_counter[aria-live=polite]")).toBe(1)
    expect(texts("main h2")).toEqual(["6ème", "3ème"])
    expect(attributes("main li form", "action")).toEqual(["/teachers/classrooms/s1/teaching", "/teachers/classrooms/t1/teaching"])
    expect(attributes("main li button", "aria-pressed")).toEqual(["false", "true"])
    expect([count("#teaching_s1 svg"), count("#teaching_t1 span.bg-brand svg")]).toEqual([0, 1])
    expect(attributes("#teacher-onboarding-form", "action")).toEqual(["/teachers/onboarding"])
    expect(count("#teacher-onboarding-form button[type=submit].ui-button-primary.w-full")).toBe(1)
    expect([count("#inner_back"), count(HEADER)]).toEqual([0, 0])
  })

  it("configuration finie : le retour, sans « Terminer » ; une école sans classe le dit, sans compteur", async () => {
    const done = await page(<TeachingSelection {...selection} onboarded />, shell)
    expect(done.attributes("main a#inner_back", "href")).toEqual(["/teachers"])
    expect(done.count("#teacher-onboarding-form")).toBe(0)
    const empty = await page(<TeachingSelection {...selection} levels={[]} declaredCount={0} />, shell)
    expect(empty.count("#teaching_counter, #teacher-onboarding-form")).toBe(0)
  })
})

describe("« Inviter un collègue »", () => {
  const invite = {
    schoolName: "Lycée Classique d'Abidjan",
    schoolLink: "https://lnclass.test/i/0123456789ab",
    sponsorLink: "https://lnclass.test/i/ba9876543210",
    referredCount: 0,
  }
  it("deux liens, chacun avec WhatsApp, SMS, copie et partage du téléphone (ces deux-là cachés sans JavaScript)", async () => {
    const { links, texts, count, attributes } = await page(<Referrals invite={invite} />, shell)
    expect(texts("#invite_colleagues h2")).toEqual(["Inviter un collègue de Lycée Classique d'Abidjan"])
    expect(links("#referral_link, #sponsor_link")).toEqual([
      [invite.schoolLink, invite.schoolLink],
      [invite.sponsorLink, invite.sponsorLink],
    ])
    for (const [block, link] of [
      ["#referral_share_actions", invite.schoolLink],
      ["#sponsor_share_actions", invite.sponsorLink],
    ] as const) {
      const [whatsapp, sms] = attributes(`${block} a`, "href").map((href) => decodeURIComponent(href ?? ""))
      expect(whatsapp).toMatch(/^https:\/\/wa\.me\/\?text=/)
      expect(sms).toMatch(/^sms:\?body=/)
      for (const address of [whatsapp, sms]) expect(address).toContain(link)
      expect(count(`${block} button`)).toBe(2)
      expect(count(`${block} button[hidden]`)).toBe(2)
    }
    expect(texts("#invite_others")[0]).not.toContain("Lycée Classique")
    expect(texts("#invite_colleagues")[0]).not.toMatch(/code|Ambassadeur/i)
    expect([count(HEADER), attributes("main nav a", "href")[0]]).toEqual([0, "/teachers"])
  })

  it("CP-15 : le compteur, et « Ambassadeur » dès trois collègues ; sans établissement actif, un état vide", async () => {
    const count = async (referredCount: number) =>
      (await page(<Referrals invite={{ ...invite, referredCount }} />, shell)).texts("#invite_colleagues > *").join(" ")
    expect(await count(2)).not.toContain("Ambassadeur")
    expect(await count(3)).toContain("Ambassadeur")
    const closed = await page(<Referrals invite={null} />, shell)
    expect([closed.count("#invite_colleagues"), closed.count("main h2, main h3, main p") > 0]).toEqual([0, true])
  })
})

describe("« Mon compte » en page", () => {
  const entries = "#teacher_menu nav a.min-h-14"
  it("le nom, la matière et le sigle, quatre entrées avec leur compte, la déconnexion ; ni en-tête ni « Inviter »", async () => {
    const { texts, attributes, count } = await page(<TeacherMenu />, shell)
    expect(texts("main h1")).toEqual(["Mon compte"])
    expect(texts("#account_profile p")).toEqual(["Awa Traoré", "SVT · LM2"])
    expect(attributes(entries, "href")).toEqual(["/profile", "/profile/pin/edit", "/profile/materials/edit", "/teachers/schools"])
    expect(texts(entries).slice(2)).toEqual([expect.stringMatching(/1 sur 3$/), expect.stringMatching(/1 sur 3$/)])
    expect(count("#teacher_menu button[role=switch]")).toBe(1)
    expect(attributes("#teacher_menu form", "action")).toEqual(["/session"])
    expect([count("#account_schools"), count(HEADER), count("#teacher_menu a[href='/teachers/invite']")]).toEqual([0, 0, 0])
    expect(count(".bg-mist #teacher_menu nav.rounded-card.bg-white")).toBe(1)
  })

  it("CA-H2 : dès deux établissements, l'actuel est coché et l'autre se choisit ; à 3 sur 3, l'entrée mène au retrait", async () => {
    const schools = ["CSMT", "LMT", "LCK"].map((sigle, index) => ({
      publicId: sigle,
      name: `Établissement ${sigle}`,
      sigle,
      current: index === 0,
    }))
    const about = {
      gender: null,
      classroom: null,
      material: null,
      school: "Établissement CSMT",
      sigle: "CSMT",
      materialNames: ["Maths", "PC", "SVT"],
    }
    const { attributes, texts, count } = await page(<TeacherMenu />, { user: { ...teacher, about }, teacherSchools: schools })
    expect(count("#account_schools li")).toBe(3)
    expect(attributes("#account_schools button[aria-current=true]", "disabled")).toHaveLength(1)
    expect(count("#account_schools button:not([disabled])")).toBe(2)
    expect(attributes(entries, "href")).toContain("/profile/materials")
    expect(texts(entries).join(" ")).toContain("3 sur 3 · retirez-en une pour en ajouter")
    expect(texts(entries).join(" ")).toContain("3 sur 3 · retirez-en un pour en ajouter")
  })
})
