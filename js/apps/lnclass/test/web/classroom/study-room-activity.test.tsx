// @vitest-environment happy-dom
import { act } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { StudyRoomPostModel, StudyRoomPostsModel } from "#contracts/classroom/study-room-posts.ts"
import type { NewStudyRoomSessionModel, StudyRoomSessionModel, StudyRoomSessionsModel } from "#contracts/classroom/study-room-sessions.ts"
import { StudyRoomLessonTargets } from "#web/screens/classroom/study-room-lesson-targets/show.tsx"
import { StudyRoomPosts } from "#web/screens/classroom/study-room-posts/index.tsx"
import { StudyRoomSessions } from "#web/screens/classroom/study-room-sessions/index.tsx"
import { NewStudyRoomSession } from "#web/screens/classroom/study-room-sessions/new.tsx"
import { StudyRoomSession } from "#web/screens/classroom/study-room-sessions/show.tsx"
import { StudyRoomReports } from "#web/screens/teams/study-room-reports/index.tsx"
import { one, press, texts } from "../communication/support.tsx"
import { mountFor, renderFor } from "./student-support.tsx"
import { question } from "./study-room-support.ts"

const ROOM = "/salle-de-revision/classe/c1"
const RECRE = `${ROOM}/recre`
const header = { kind: "classe", publicId: "c1", name: "3e A", members: 12 } as const
const room = { kind: "classe", publicId: "c1", name: "3e A" } as const
const guestRoom = { kind: "invite", publicId: "p1", name: "Salle du soir", members: 2 } as const
beforeEach(() => void vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} })))
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  localStorage.clear()
})
const hrefs = (root: ParentNode) => [...root.querySelectorAll("a")].map((link) => link.getAttribute("href"))
const buttons = (root: ParentNode) => texts(root, "form button")
const named = (root: ParentNode, name: string) =>
  [...root.querySelectorAll<HTMLInputElement>(`input[name=${name}]`)].map(({ value }) => value)

const at = "2026-12-08T09:30:00Z"
const post = (given: Partial<StudyRoomPostModel> = {}): StudyRoomPostModel => ({
  publicId: "m1",
  author: "Bintou Diallo",
  body: "On révise <b>quand</b> ?",
  at,
  own: false,
  replyTo: null,
  session: null,
  canMute: false,
  ...given,
})
const page = (given: Partial<StudyRoomPostsModel> = {}): StudyRoomPostsModel => ({
  room: header,
  announcements: [],
  messages: [],
  closed: false,
  muted: false,
  canAnnounce: false,
  announcing: false,
  canReport: true,
  canModerate: false,
  replyTo: null,
  subject: null,
  ...given,
})
const teacherPage = (given: Partial<StudyRoomPostsModel> = {}) => page({ canAnnounce: true, canModerate: true, ...given })
const posts = (model: StudyRoomPostsModel) => renderFor(<StudyRoomPosts page={model} />, { path: RECRE })

/** `lnclass:study-room:<séance>:<compte>`, la clé des pages de Rails. */
const RAILS_KEY = "lnclass:study-room:s1:77"

describe("les messages", () => {
  it("sans message, une seule ligne d'état au-dessus du champ ; les avis se posent en bas", async () => {
    const root = await posts(page())
    expect(one(root, "#room-empty").textContent).toBe("Aucun message pour l’instant")
    expect(root.querySelector("#room-announcements, #room-messages")).toBeNull()
    expect(one<HTMLTextAreaElement>(root, "#study_room_composer textarea#recreation-message").placeholder).toBe("Écrire un message")
    expect(root.querySelector("[data-toasts-bottom]")).not.toBeNull()
    expect(one(root, "main")).not.toBeNull()
  })

  it("chaque onglet dit où l'on est ; une salle privée mène à ses réglages", async () => {
    const mine = { kind: "privees", publicId: "p1", name: "Salle du soir", members: 1 } as const
    const messages = await posts(page())
    const sessions = await renderFor(<StudyRoomSessions room={mine} now={at} running={[]} upcoming={[]} finished={[]} />)
    expect(texts(messages, "#study_room_tabs a[aria-current=page]")).toEqual(["Messages"])
    expect(texts(sessions, "#study_room_tabs a[aria-current=page]")).toEqual(["Salle"])
    expect(hrefs(one(messages, "#study_room_tabs"))).toEqual([RECRE, `${ROOM}/seances`])
    expect([one(messages, "#inner_subtitle").textContent, one(sessions, "#inner_subtitle").textContent]).toEqual(["12 membres", "1 membre"])
    expect(hrefs(one(sessions, "#inner_subtitle"))).toEqual(["/salle-de-revision/privees/p1"])
  })

  it("les bulles gardent l'ordre et ne se replient pas ; les annonces se replient après trois", async () => {
    const four = (prefix: string) => [0, 1, 2, 3].map((index) => post({ publicId: `${prefix}${index}`, body: `Message ${index}` }))
    const root = await posts(teacherPage({ messages: four("m"), announcements: four("a") }))
    expect(texts(root, "#room-messages li summary > span.break-words")).toEqual(["Message 0", "Message 1", "Message 2", "Message 3"])
    expect(root.querySelectorAll("#room-messages li[hidden]")).toHaveLength(0)
    expect(root.querySelectorAll("#room-announcements li[hidden]")).toHaveLength(1)
    expect(texts(root, "#room-announcements button")).toContain("Voir plus (1)")
  })

  it("mes messages sont à droite et ne se signalent pas ; chaque action suit les droits", async () => {
    const messages = [
      post({ publicId: "m1", own: true, replyTo: { publicId: "m0", author: "Awa Koné" } }),
      post({ publicId: "m2", canMute: true, session: { publicId: "s1", title: "Fractions" } }),
    ]
    const root = await posts(teacherPage({ messages }))
    const [mine, other] = [one(root, "#post-m1"), one(root, "#post-m2")]
    expect([mine.dataset.own, mine.className, buttons(mine)]).toEqual(["true", "flex justify-end", ["Supprimer le message"]])
    expect(mine.textContent).toContain("En réponse à Awa Koné")
    expect(mine.textContent).toContain("On révise <b>quand</b> ?")
    expect(other.textContent).toContain("Sujet · Fractions")
    expect(buttons(other)).toEqual(["Signaler", "Supprimer le message", "Suspendre les messages pendant une heure"])
    expect(hrefs(other)).toEqual([`${RECRE}?reply_to=m2`])

    const student = await posts(page({ messages: messages.map((message) => ({ ...message, canMute: false })), muted: true }))
    expect(buttons(one(student, "#post-m2"))).toEqual(["Signaler"])
    expect(hrefs(one(student, "#room-messages"))).toEqual([])
    expect(texts(student, "#study_room_composer [role=status]")).toEqual(["Tes messages sont temporairement suspendus dans cette classe."])
    expect(student.querySelector("textarea")).toBeNull()
  })

  it("l'invité n'a ni coque, ni signalement, ni menu « + »", async () => {
    const model = page({ room: guestRoom, canReport: false, messages: [post()] })
    const root = await renderFor(<StudyRoomPosts page={model} />, { shell: { user: null } })
    expect(root.querySelector("aside, #study_room_composer details, #study_room_announce_banner")).toBeNull()
    expect(buttons(one(root, "#room-messages"))).toEqual([])
    expect(named(root, "post_kind")).toEqual(["message"])
  })
})

describe("le champ d'envoi", () => {
  const MENU = "details#study_room_composer_menu"
  it("le professeur a un menu « + » à gauche du champ, en mode message", async () => {
    const root = await posts(teacherPage())
    const summary = one(root, `#study_room_composer form ${MENU} summary`)
    expect([summary.getAttribute("aria-label"), summary.getAttribute("aria-expanded")]).toEqual(["Ajouter à la barre de message", "false"])
    expect(one(root, `${MENU} a[role=menuitem]`).getAttribute("href")).toBe(`${RECRE}?mode=announcement`)
    expect([one(root, MENU).hidden, one(root, "#study_room_announce_banner").hidden]).toEqual([false, true])
    expect(named(root, "post_kind")).toEqual(["message"])
    expect(root.textContent).not.toContain("Publier une annonce")
  })

  it("le mode annonce venu du serveur a son indication, son texte et sa sortie", async () => {
    const replyTo = { publicId: "m1", author: "Bintou" }
    const root = await posts(teacherPage({ announcing: true, replyTo }))
    expect([named(root, "post_kind"), named(root, "reply_to"), named(root, "subject")]).toEqual([["announcement"], [], []])
    expect(root.textContent).not.toContain("En réponse à")
    const banner = one(root, "#study_room_announce_banner")
    expect([banner.hidden, banner.textContent, hrefs(banner)]).toEqual([false, "Annonce visible de toute la salleAnnuler", [RECRE]])
    expect(one<HTMLTextAreaElement>(root, "textarea").placeholder).toBe("Écrire une annonce")
    expect(one(root, "button[aria-label='Publier l’annonce']")).not.toBeNull()
    expect(one(await posts(teacherPage({ announcing: true })), MENU).hidden).toBe(true)
  })

  it("l'élève n'a ni menu ni mode annonce ; une réponse ou une séance vise sa cible", async () => {
    const reply = await posts(teacherPage({ replyTo: { publicId: "m1", author: "Bintou" } }))
    expect(one(reply, "#study_room_composer").textContent).toContain("En réponse à BintouAnnuler la réponse")
    expect([named(reply, "reply_to"), named(reply, "subject"), reply.querySelector(MENU)]).toEqual([["m1"], [], null])
    const student = await posts(page({ subject: { publicId: "s1", title: "Fractions" } }))
    expect([named(student, "subject"), named(student, "reply_to")]).toEqual([["s1"], []])
    expect(student.querySelector(`${MENU}, #study_room_announce_banner`)).toBeNull()
  })

  it("pendant une composition : l'annonce seule pour le professeur, un statut pour l'élève", async () => {
    const root = await posts(teacherPage({ closed: true, announcing: true }))
    expect(one(root, "#study_room_composer [role=status]").textContent).toContain("composition est en cours")
    expect(named(root, "post_kind")).toEqual(["announcement"])
    expect(root.querySelector(`${MENU}, #study_room_announce_banner a`)).toBeNull()
    expect(one(root, "#study_room_announce_banner").hidden).toBe(false)
    expect((await posts(page({ closed: true }))).querySelector("textarea")).toBeNull()
  })
})

describe("les séances", () => {
  const session = (index: number, state: "open" | "enrolled" | "none" = "none") => ({
    publicId: `s${index}`,
    title: `Séance ${index}`,
    startsAt: at,
    state,
  })
  const list = (given: Partial<StudyRoomSessionsModel> = {}): StudyRoomSessionsModel => ({
    room: header,
    now: at,
    running: [],
    upcoming: [],
    finished: [],
    ...given,
  })
  it("sans séance, une seule ligne d'état et le bouton « Programmer » ; les avis restent en haut", async () => {
    const root = await renderFor(<StudyRoomSessions {...list()} />)
    expect(texts(root, "section li")).toEqual(["Aucune séance programmée."])
    expect(one(root, "#study_room_schedule_fab").getAttribute("href")).toBe(`${ROOM}/seances/nouvelle`)
    expect(root.querySelector("[data-toasts-bottom]")).toBeNull()
  })
  it("la séance en cours en tête, puis à venir (la quatrième repliée) et terminées", async () => {
    const running = [{ publicId: "s9", title: "Fractions", endsAt: "2026-12-08T09:42:00Z" }]
    const upcoming = [session(0, "open"), session(1, "enrolled"), session(2), session(3)]
    const root = await renderFor(<StudyRoomSessions {...list({ running, upcoming, finished: [session(4)] })} />)
    expect(one(root, "#study_room_live").textContent).toContain("Il reste 12 minutes")
    expect(root.querySelectorAll("#study_room_upcoming li")).toHaveLength(4)
    expect(root.querySelectorAll("#study_room_upcoming li[hidden]")).toHaveLength(1)
    expect(texts(root, "#study_room_upcoming button")).toEqual(["Participer", "Voir plus (1)"])
    expect(one(root, "#study_room_upcoming form").getAttribute("action")).toBe(`${ROOM}/seances/s0/participation`)
    expect(one(root, "#study_room_upcoming").textContent).toContain("Inscrit")
    expect(hrefs(one(root, "#study_room_finished"))).toEqual([`${ROOM}/seances/s4`])
  })
})

describe("programmer une séance", () => {
  const NEW = `${ROOM}/seances/nouvelle`
  const show = (model: NewStudyRoomSessionModel) => renderFor(<NewStudyRoomSession model={model} />)
  const values = { title: "", instructions: "", startsAt: "", endsAt: "", exercisePublicId: "" }
  const back = (root: ParentNode) => one(root, "#inner_back").getAttribute("href")

  it("le sujet libre : cinq questions, la première ouverte, et l'entrée « Depuis un cours »", async () => {
    const root = await show({ room, step: "form", canPickLesson: true, source: null, values })
    expect(hrefs(one(root, "#study_room_from_lesson"))).toEqual([`${NEW}?from=lesson`])
    expect([...root.querySelectorAll("details")].map((details) => details.hasAttribute("open"))).toEqual([true, false, false, false, false])
    expect(one(root, "#questions_0_type option[selected]").getAttribute("value")).toBe("written")
    expect(root.querySelectorAll("#questions_0_type option")).toHaveLength(11)
    expect(one(root, "textarea[name='questions[4][prompt]']")).not.toBeNull()
    expect(back(root)).toBe(`${ROOM}/seances`)
  })
  it("le cours, puis la fiche, puis le formulaire de la feuille", async () => {
    const course = { slug: "fractions", name: "Les fractions" }
    const courses = await show({ room, step: "course", courses: [course] })
    expect([hrefs(one(courses, "#study_room_courses")), back(courses)]).toEqual([[`${NEW}?course_slug=fractions`], NEW])
    expect((await show({ room, step: "course", courses: [] })).textContent).toContain("Aucun cours n’est disponible")

    const sheet = { domId: "sujet-1", kind: "devoirs", number: 1, title: "Devoir" } as const
    const sheets = await show({ room, step: "sheet", course, sheets: [sheet] })
    expect(hrefs(one(sheets, "#study_room_sheets_devoirs"))).toEqual([`${NEW}?course_slug=fractions&sheet=sujet-1`])
    expect([one(sheets, "#inner_subtitle").textContent, back(sheets)]).toEqual(["Les fractions", `${NEW}?from=lesson`])
    expect((await show({ room, step: "sheet", course, sheets: [] })).textContent).toContain("aucune fiche")

    const source = { courseSlug: "fractions", sheet: "sujet-1", title: "Devoir", exercises: [{ publicId: "e1", title: "Exercice 1" }] }
    const form = await show({ room, step: "form", canPickLesson: false, source, values: { ...values, title: "Devoir" } })
    expect(texts(form, "select[name=exercise_public_id] option")).toEqual(["Toute la feuille", "Exercice 1"])
    expect([named(form, "course_slug"), named(form, "sheet"), named(form, "title")]).toEqual([["fractions"], ["sujet-1"], ["Devoir"]])
    expect([form.querySelector("details"), back(form)]).toEqual([null, `${NEW}?course_slug=fractions`])
  })
})

describe("une séance", () => {
  const session = (given: Partial<StudyRoomSessionModel> = {}): StudyRoomSessionModel => ({
    room,
    publicId: "s1",
    title: "Révision du soir",
    instructions: "Prends ton cahier",
    state: "waiting",
    startsAt: "2026-12-08T10:00:00Z",
    endsAt: "2026-12-08T11:00:00Z",
    untilStart: 725,
    lesson: null,
    participation: null,
    canJoin: false,
    compose: null,
    resultsOpen: false,
    retentionOver: false,
    retained: null,
    participants: [],
    ...given,
  })
  const show = (given: Partial<StudyRoomSessionModel> = {}) => renderFor(<StudyRoomSession session={session(given)} />)

  it("en attente : le décompte, l'horaire, les consignes et « Participer »", async () => {
    const root = await show({ canJoin: true, lesson: { name: "Les fractions", exercisesCount: 2 } })
    expect(one(root, "#study_room_state").textContent).toBe("En attente du début")
    expect(texts(root, "h2")).toEqual(["Consignes"])
    expect(root.textContent).toContain("Le sujet s’ouvre dans12 min 05 s")
    expect(root.textContent).toContain("Les fractions · 2 exercices")
    const form = one(root, `form[action='${ROOM}/seances/s1/participation']`)
    expect(one(form, "button").className).toBe("ui-button ui-button-primary ui-button-md")
    expect(root.querySelector("div.fixed.bg-mist")).not.toBeNull()
    expect(hrefs(root)).toContain(`${RECRE}?subject=s1`)
  })

  it("en cours : composer, reprendre, ou commencer en retard", async () => {
    const compose = async (button: StudyRoomSessionModel["compose"]) =>
      one(await show({ state: "running", participation: "joined", compose: button }), "#study_room_compose")
    expect((await compose({ kind: "compose" })).textContent).toBe("Composer")
    expect((await compose({ kind: "resume" })).getAttribute("href")).toBe(`${ROOM}/seances/s1/copie`)
    expect((await compose({ kind: "late", remaining: 600 })).textContent).toBe("Commencer, il reste 10 min 00 s")
    expect((await show({ state: "running", participation: "removed" })).textContent).toContain("retirée par un professeur")
  })

  it("terminée : les résultats et la version retenue, ou la fin de la conservation", async () => {
    const copy = { questions: [question(), question({ key: "q2", prompt: "Cite un gaz" })], answers: { q1: "La lumière" } }
    const root = await show({ state: "closed", participation: "joined", resultsOpen: true, retained: { copy, railsDraftKey: RAILS_KEY } })
    expect(one(root, "#study_room_results_link").getAttribute("href")).toBe(`${ROOM}/seances/s1/resultats`)
    expect(texts(root, "#study_room_retained li")).toEqual([
      "Question 1Explique la photosynthèseLa lumière",
      "Question 2Cite un gazPas de réponse",
    ])
    expect((await show({ state: "closed", retained: { copy: null, railsDraftKey: RAILS_KEY } })).textContent).toContain(
      "Tu n’as rendu aucune copie.",
    )
    const over = await show({ state: "closed", participation: "joined", retentionOver: true })
    expect(one(over, "#study_room_retention_over").textContent).toContain("ne sont plus conservés")
    expect(over.querySelector("#study_room_retained, #study_room_results_link")).toBeNull()
  })

  it("le professeur lit les participants, le quatrième replié", async () => {
    const participants = [1, 2, 3, 4].map((index) => ({ publicId: `u${index}`, name: `Élève ${index}` }))
    const root = await show({ participants })
    expect(texts(root, "#study_room_participants li span")).toEqual(["Élève 1", "Élève 2", "Élève 3", "Élève 4"])
    expect(root.querySelectorAll("#study_room_participants li[hidden]")).toHaveLength(1)
    const [remove] = root.querySelectorAll("#study_room_participants form")
    expect(remove?.getAttribute("action")).toBe(`${ROOM}/seances/s1/participants/u1`)
  })

  it("le brouillon jamais parti est signalé, puis effacé", async () => {
    const KEY = "lnclass:study-room:s1:abc"
    const closed = <StudyRoomSession session={session({ state: "closed", retained: { copy: null, railsDraftKey: RAILS_KEY } })} />
    const leftovers = async (draft: string | null) => {
      if (draft !== null) localStorage.setItem(KEY, draft)
      const root = await mountFor(closed, { shell: { offlineKey: "abc" } })
      const [notice] = root.querySelectorAll<HTMLElement>("#study_room_retained [role=status]")
      return [notice?.hidden, localStorage.getItem(KEY)]
    }
    expect(await leftovers(JSON.stringify({ revision: 1, entries: [], unsynced: true }))).toEqual([false, null])
    expect(await leftovers(JSON.stringify({ revision: 1, entries: [], unsynced: false }))).toEqual([true, null])
    expect(await leftovers(null)).toEqual([true, null])

    // Celui d'une page de Rails aussi ; celui d'un autre compte du téléphone n'est ni lu, ni effacé.
    const draft = JSON.stringify({ revision: 1, entries: [], unsynced: true })
    localStorage.setItem("lnclass:study-room:s1:78", draft)
    expect(await leftovers(null)).toEqual([true, null])
    localStorage.setItem(RAILS_KEY, draft)
    expect(await leftovers(null)).toEqual([false, null])
    expect([localStorage.getItem(RAILS_KEY), localStorage.getItem("lnclass:study-room:s1:78")]).toEqual([null, draft])
  })

  it("le décompte suit les secondes du serveur et s'arrête à zéro", async () => {
    vi.useFakeTimers()
    const root = await mountFor(<StudyRoomSession session={session({ untilStart: 3 })} />)
    const shown = () => one(root, "p.tabular-nums").textContent
    expect(shown()).toBe("3 s")
    await act(async () => vi.advanceTimersByTime(1000))
    expect(shown()).toBe("2 s")
    await act(async () => vi.advanceTimersByTime(5000))
    expect([shown(), vi.getTimerCount()]).toEqual(["0 s", 0])
  })
})

describe("les autres écrans", () => {
  it("les salles qui reçoivent une feuille : la classe, puis les salles privées ; sinon une ligne d'état", async () => {
    const lesson = { courseSlug: "fractions", sheet: "notion-a" }
    const [classroom, mine] = [
      { publicId: "c1", name: "3e A" },
      { publicId: "p1", name: "Salle du soir" },
    ]
    const root = await renderFor(<StudyRoomLessonTargets {...lesson} classrooms={[classroom]} privateRooms={[mine]} />)
    const query = "?course_slug=fractions&sheet=notion-a"
    expect(hrefs(one(root, "#study_room_targets"))).toEqual([`${ROOM}/seances/nouvelle${query}`])
    expect(hrefs(one(root, "#study_room_private_targets"))).toEqual([`/salle-de-revision/privees/p1/seances/nouvelle${query}`])
    expect(one(root, "#inner_back").getAttribute("href")).toBe("/courses/fractions/feuilles/notion-a")
    const empty = await renderFor(<StudyRoomLessonTargets {...lesson} classrooms={[]} privateRooms={[]} />)
    expect(one(empty, "#study_room_targets").textContent).toContain("Cette feuille n’est disponible dans aucune")
    expect(empty.querySelector("#study_room_private_targets")).toBeNull()
  })

  it("l'équipe retire ou classe un signalement", async () => {
    const user = { name: "Awa", role: "team", detail: null, avatarUrl: null, publicId: null, about: null } as const
    const reported = [{ publicId: "m1", author: "Awa Koné", room: "3e A", body: "À instruire" }]
    const root = await renderFor(<StudyRoomReports posts={reported} />, { shell: { user }, path: "/teams/study-room-reports" })
    expect(texts(root, "main li p, li p")).toEqual(["Awa Koné · 3e A", "À instruire"])
    expect(named(root, "operation")).toEqual(["hide", "dismiss"])
    expect(texts(root, "h1")).toEqual(["Signalements des Révisions"])
    const none = await renderFor(<StudyRoomReports posts={[]} />, { shell: { user } })
    expect(none.textContent).toContain("Aucun signalement à traiter.")
  })
})

describe("la fin de la discussion", () => {
  it("vient à l'écran à l'ouverture ; dans une fenêtre fermée, elle attend d'avoir une boîte", async () => {
    vi.stubGlobal("requestAnimationFrame", (work: () => void) => {
      work()
      return 1
    })
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {})
    const boxes = vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as never)
    await mountFor(<StudyRoomPosts page={page()} />)
    expect(scroll.mock.calls).toEqual([[{ block: "end", behavior: "instant" }]])

    let seen: () => void = () => {}
    const disconnect = vi.fn()
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        disconnect = disconnect
        constructor(callback: () => void) {
          seen = callback
        }
        observe() {}
      },
    )
    boxes.mockReturnValue([] as never)
    await mountFor(<StudyRoomPosts page={page()} />)
    seen()
    expect([scroll.mock.calls.length, disconnect.mock.calls.length]).toEqual([1, 0])
    boxes.mockReturnValue([{}] as never)
    seen()
    expect([scroll.mock.calls.length, disconnect.mock.calls.length]).toEqual([2, 1])
  })
})

describe("le menu « + » et le mode annonce", () => {
  const open = async (given: Partial<StudyRoomPostsModel> = {}) => {
    const root = await mountFor(<StudyRoomPosts page={teacherPage(given)} />, { path: RECRE })
    const menu = root.querySelector<HTMLDetailsElement>("#study_room_composer_menu")
    const toggle = async (isOpen: boolean) => {
      if (!menu) throw new Error("menu absent")
      await act(async () => {
        menu.open = isOpen
        menu.dispatchEvent(new Event("toggle"))
      })
    }
    const button = root.querySelector<HTMLElement>("#study_room_composer_menu summary")
    return { root, menu, button, toggle, field: root.querySelector<HTMLTextAreaElement>("#recreation-message") }
  }
  const state = (root: ParentNode) => [
    named(root, "post_kind")[0],
    one<HTMLTextAreaElement>(root, "#recreation-message").placeholder,
    one(root, "label[for=recreation-message]").textContent,
    one(root, "#study_room_announce_banner").hidden,
    one(root, "#study_room_composer button[type=submit]").getAttribute("aria-label"),
  ]
  const MESSAGE = ["message", "Écrire un message", "Écrire un message", true, "Envoyer"]
  const ANNOUNCEMENT = ["announcement", "Écrire une annonce", "Écrire une annonce", false, "Publier l’annonce"]

  it("« Annonce » passe le champ en annonce et ferme le menu ; « Annuler » revient au message", async () => {
    const { root, menu, toggle, field } = await open()
    await toggle(true)
    await press(one(root, "a[role=menuitem]"))
    expect(state(root)).toEqual(ANNOUNCEMENT)
    expect([menu?.hidden, menu?.open, document.activeElement === field]).toEqual([true, false, true])
    await press(one(root, "#study_room_announce_banner a"))
    expect([state(root), menu?.hidden]).toEqual([MESSAGE, false])
  })

  it("pendant une composition, l'annonce seule n'a pas de menu", async () => {
    const { root, menu } = await open({ closed: true, announcing: true })
    expect([state(root), menu]).toEqual([ANNOUNCEMENT, null])
  })

  it("aria-expanded suit le menu ; Échap le ferme et rend le focus ; un clic dehors le ferme", async () => {
    const { menu, button, toggle } = await open()
    await toggle(true)
    expect(button?.getAttribute("aria-expanded")).toBe("true")
    await act(async () => menu?.querySelector("ul")?.dispatchEvent(new MouseEvent("click", { bubbles: true })))
    expect(menu?.open).toBe(true)
    await press(document.body)
    expect(menu?.open).toBe(false)
    await toggle(false)
    expect(button?.getAttribute("aria-expanded")).toBe("false")
    await toggle(true)
    await act(async () => menu?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })))
    expect([menu?.open, document.activeElement === button]).toEqual([false, true])
  })
})
