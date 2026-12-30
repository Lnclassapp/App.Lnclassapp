import { expect, test } from "vitest"
import { Message, type MessageFields } from "../../../src/communication/entities/message.ts"
import { actor } from "../builders.ts"

const announcement = (changes: Partial<MessageFields> = {}) =>
  new Message({
    id: 7,
    publicId: "abcdefghijkmno",
    authorId: 1,
    title: "Nouvelles fiches",
    body: "Elles sont en ligne.",
    audience: "classrooms",
    schoolId: 3,
    classroomIds: [11, 12],
    illustration: "sheets",
    status: "published",
    publishedAt: new Date("2026-10-01"),
    endsAt: new Date("2026-10-31"),
  }).with(changes)

test("porte chaque champ du contrat gelé ; une copie modifiée garde les autres", () => {
  expect(Object.keys(announcement())).toEqual([
    "id",
    "publicId",
    "authorId",
    "title",
    "body",
    "audience",
    "schoolId",
    "classroomIds",
    "illustration",
    "status",
    "publishedAt",
    "endsAt",
    "editedAt",
    "withdrawnAt",
    "withdrawnById",
    "theme",
    "illustrationId",
    "pushRequested",
  ])
  expect(announcement({ title: "Rentrée" })).toMatchObject({ title: "Rentrée", classroomIds: [11, 12], publicId: "abcdefghijkmno" })
})

test("une annonce à créer n'a ni id, ni publicId, ni classes, ni dates par défaut ; elle est « Ciel »", () => {
  const draft = new Message({ authorId: 1, title: "Rentrée", body: "Lundi.", audience: "all", illustration: "info", status: "draft" })
  expect(draft).toMatchObject({
    id: null,
    publicId: null,
    schoolId: null,
    classroomIds: [],
    publishedAt: null,
    endsAt: null,
    editedAt: null,
    withdrawnAt: null,
    withdrawnById: null,
    theme: "ciel",
    illustrationId: null,
    pushRequested: false,
  })
})

test("une annonce porte une clé de base, ou l'illustration de l'équipe qu'elle désigne", () => {
  expect(announcement({ illustration: null, illustrationId: 5, theme: "mangue" })).toMatchObject({
    illustration: null,
    illustrationId: 5,
    theme: "mangue",
  })
})

test("AV-07 — dix thèmes, dans l'ordre de l'ADR-0081, « Ciel » par défaut", () => {
  expect(Message.THEMES).toEqual(["ciel", "lagune", "menthe", "citron", "mangue", "corail", "hibiscus", "lavande", "indigo", "nuit"])
  expect(Message.DEFAULT_THEME).toBe("ciel")
})

test("AV-02, AV-03 et AN-20 — 30 jours en ligne, 3 annonces par auteur, titre de 60 caractères, texte de 140 et 10 mots", () => {
  expect([Message.DURATION, Message.LIVE_CAP]).toEqual([2_592_000_000, 3])
  expect([Message.TITLE_MAX, Message.BODY_MAX, Message.BODY_WORDS_MAX]).toEqual([60, 140, 10])
})

test("les listes fermées, dans l'ordre de l'UDR-0071", () => {
  expect(Message.AUDIENCES).toEqual(["all", "students", "teachers", "school_admins", "classrooms"])
  expect(Message.STATUSES).toEqual(["draft", "scheduled", "published", "archived", "withdrawn"])
  expect(Message.ILLUSTRATIONS).toEqual(["info", "calendar", "homework", "sheets", "exam", "meeting", "celebration", "holidays"])
})

test("une annonce archivée ou retirée est figée ; brouillon, programmée et publiée ne le sont pas", () => {
  expect(Message.STATUSES.filter((status) => announcement({ status }).isFrozen)).toEqual(["archived", "withdrawn"])
})

test("seule l'annonce d'enseignant cible des classes", () => {
  expect(Message.AUDIENCES.filter((audience) => announcement({ audience }).isByClassrooms)).toEqual(["classrooms"])
})

const ROLES = ["school_admin", "team", "teacher", "student"] as const

test("officielle quand son auteur est une direction, et seulement alors", () => {
  expect(ROLES.filter((authorRole) => announcement().isOfficial({ authorRole }))).toEqual(["school_admin"])
  expect(announcement().isOfficial({ authorRole: null })).toBe(false)
})

test("le plafond se compte par établissement pour un enseignant seulement", () => {
  expect(announcement().capSchoolId).toBe(3)
  expect(announcement({ audience: "students" }).capSchoolId).toBeNull()
})

test("seule l'équipe prévient les élèves, et par une annonce qui les vise", () => {
  const allowed = (authorRole: (typeof ROLES)[number]) =>
    [...Message.AUDIENCES, null].filter((audience) => Message.isPushAllowed({ authorRole, audience }))
  expect(ROLES.map(allowed)).toEqual([[], ["all", "students"], [], []])
})

test("l'équipe retire toute annonce d'un autre auteur, jamais la sienne", () => {
  const team = actor("team", { userId: 9, teamRole: "admin" })
  expect(announcement().isModeratableBy(team, { authorRole: "teacher" })).toBe(true)
  expect(announcement({ audience: "students" }).isModeratableBy(team, { authorRole: "school_admin" })).toBe(true)
  expect(announcement({ authorId: 9 }).isModeratableBy(team, { authorRole: "team" })).toBe(false)
})

test("la direction retire l'annonce d'un enseignant de son établissement, rien d'autre", () => {
  const admin = actor("school_admin", { userId: 4, schoolId: 3 })
  expect(announcement().isModeratableBy(admin, { authorRole: "teacher" })).toBe(true)
  expect(announcement({ schoolId: 5 }).isModeratableBy(admin, { authorRole: "teacher" })).toBe(false)
  expect(announcement({ audience: "students" }).isModeratableBy(admin, { authorRole: "school_admin" })).toBe(false)
  expect(announcement({ audience: "all", schoolId: null }).isModeratableBy(admin, { authorRole: "team" })).toBe(false)
})

test("un enseignant ou un élève ne retire rien", () => {
  expect(announcement().isModeratableBy(actor("teacher", { userId: 2, schoolId: 3 }), { authorRole: "teacher" })).toBe(false)
  expect(announcement().isModeratableBy(actor("student", { userId: 3 }), { authorRole: "teacher" })).toBe(false)
})
