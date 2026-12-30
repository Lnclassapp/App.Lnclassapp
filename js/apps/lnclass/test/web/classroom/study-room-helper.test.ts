import { createMemoryHistory, createRootRoute, createRoute, createRouter } from "@tanstack/react-router"
import { describe, expect, it } from "vitest"
import {
  STUDY_ROOM_DURATION_LABELS,
  studyRoomAnswerText,
  studyRoomDuration,
  studyRoomNumber,
  studyRoomPreview,
  studyRoomTime,
} from "#web/screens/classroom/study-room-helper.ts"
import { staysInWindow } from "#web/screens/classroom/use-study-room-window.ts"
import { type HistoryStack, WindowTrail } from "#web/screens/classroom/window-trail.ts"

describe("les textes d'une salle", () => {
  it("l'heure d'une ligne : l'heure aujourd'hui, hier, puis la date", () => {
    const now = new Date("2026-12-08T15:00:00Z")
    expect(["2026-12-08T09:30:00Z", "2026-12-07T23:00:00Z", "2026-12-01T09:00:00Z"].map((at) => studyRoomTime(at, now))).toEqual([
      "09:30",
      "hier",
      "01/12",
    ])
  })
  it("l'aperçu d'un message garde son texte tel quel ; React l'échappe une fois", () => {
    const post = { type: "post", author: "Bintou", excerpt: "Salut, c'est <b>183</b>", at: "2026-12-08T09:30:00Z" } as const
    expect(studyRoomPreview(post)).toBe("Bintou : Salut, c'est <b>183</b>")
  })
  it("les points s'écrivent avec une virgule, sans zéro inutile", () => {
    expect([6.5, 10, 0, 13.333].map(studyRoomNumber)).toEqual(["6,5", "10", "0", "13,33"])
  })
  it("les mots d'une durée gardent leur nombre à remplir ; une durée se lit en heures, minutes ou secondes", () => {
    expect(Object.keys(STUDY_ROOM_DURATION_LABELS)).toEqual(["hours", "minutes", "seconds"])
    for (const label of Object.values(STUDY_ROOM_DURATION_LABELS)) expect(label).toContain("%{count}")
    expect([3900, 725, 39.2, -5].map(studyRoomDuration)).toEqual(["1 h 05 min", "12 min 05 s", "40 s", "0 s"])
  })
  it("une association se lit par paires ; un identifiant inconnu reste tel quel", () => {
    const blankOptions = [
      [
        { id: "o1", text: "Abidjan" },
        { id: "o2", text: "Dakar" },
      ],
    ]
    expect(studyRoomAnswerText({ blankOptions }, { b1: "o1", b2: "o2" })).toBe("b1 → Abidjan · b2 → Dakar")
    expect([studyRoomAnswerText({ blankOptions }, ""), studyRoomAnswerText({ blankOptions }, undefined)]).toEqual([null, null])
  })
})

describe("la fenêtre d'une salle, sur ordinateur", () => {
  it("les écrans d'une salle y restent, les autres pages prennent l'écran entier", () => {
    for (const path of [
      "/classe/c1/seances",
      "/classe/c1/recre",
      "/privees/p1/seances/nouvelle",
      "/privees/p1",
      "/invite/p1/seances/s1/copie",
    ])
      expect([path, staysInWindow(`/salle-de-revision${path}`)]).toEqual([path, true])
    for (const path of ["/salle-de-revision", "/salle-de-revision/rejoindre", "/salle-de-revision/classe/c1", "/students", "/login"])
      expect([path, staysInWindow(path)]).toEqual([path, false])
  })

  /** L'historique du navigateur : ses entrées et la place courante. */
  function browser() {
    const entries: { state: unknown; href: string }[] = [
      { state: { __TSR_index: 0 }, href: "/students" },
      { state: { __TSR_index: 1 }, href: "/salle-de-revision" },
    ]
    let at = 1
    const go = (delta: number) => {
      at = Math.max(0, at + delta)
    }
    const history: HistoryStack = {
      get state() {
        return entries[at]?.state
      },
      go,
      push(state, href) {
        entries.splice(at + 1, entries.length, { state, href })
        at += 1
      },
    }
    return { history, go, trail: new WindowTrail(history), href: () => entries[at]?.href, size: () => entries.length }
  }

  it("l'adresse suit la salle ; fermer revient à la liste, même après plusieurs écrans", () => {
    const { trail, href, size } = browser()
    trail.visited("/salle-de-revision/classe/c1/seances")
    trail.visited("/salle-de-revision/classe/c1/recre")
    trail.visited("/salle-de-revision/classe/c1/recre") // relu après un message
    expect([href(), size()]).toEqual(["/salle-de-revision/classe/c1/recre", 4])
    trail.rewind()
    expect(href()).toBe("/salle-de-revision")
    trail.rewind()
    expect(href()).toBe("/salle-de-revision")
  })

  it("« Retour » du navigateur jusqu'à la liste ferme la fenêtre, une seule fois", () => {
    const { trail, go, history } = browser()
    trail.visited("/a")
    trail.visited("/b")
    go(-1)
    expect([trail.returned(), trail.holds(history.state)]).toEqual([false, true])
    go(-1)
    expect([trail.returned(), trail.returned()]).toEqual([true, false])
  })
})

describe("les adresses", () => {
  it("la salle d'une classe et ses séances mènent chacune à leur écran", () => {
    const room = "/salle-de-revision"
    const session = `${room}/$kind/$room_public_id/seances/$public_id`
    const paths = [room, `${room}/rejoindre`, ...["classe", "privees", "invite"].map((kind) => `${room}/${kind}/$public_id`)]
    const root = createRootRoute()
    const routes = [...paths, `${session}/copie`, `${session}/resultats`].map((path) => createRoute({ getParentRoute: () => root, path }))
    const router = createRouter({ routeTree: root.addChildren(routes), history: createMemoryHistory() })
    const last = (pathname: string) => router.matchRoutes(pathname, {}).at(-1)?.routeId
    expect(["", "/rejoindre", "/classe/c1", "/privees/p1", "/invite/p1"].map((path) => last(room + path))).toEqual(paths)
    for (const kind of ["classe", "privees", "invite"])
      expect(["copie", "resultats"].map((page) => last(`${room}/${kind}/x1/seances/s1/${page}`))).toEqual([
        `${session}/copie`,
        `${session}/resultats`,
      ])
  })
})
