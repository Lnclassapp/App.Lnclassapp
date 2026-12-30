import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { db, jsonb, sql } from "../src/index.ts"
import { create, inRollback, useTestDatabase } from "../src/testing/index.ts"
import { answer, change, make, remove, type Values } from "./refus.ts"

let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
}, 60_000)
afterAll(() => drop())

const NOW = new Date("2026-12-01T10:00:00.000Z")

describe("articles", () => {
  const published = { status: "published", excerpt: "Un plan.", published_at: NOW }

  test.each<[string, Values, string]>([
    ["un brouillon", {}, "acceptée"],
    ["un article publié complet", published, "acceptée"],
    ["un article archivé et daté", { ...published, status: "archived", archived_at: NOW }, "acceptée"],
    ["un statut en français", { status: "publié" }, "23514 articles_status_values"],
    ["une signature inconnue", { signature: "x" }, "23514 articles_signature_values"],
    ["un titre vide", { title: "  " }, "23514 articles_title_present"],
    ["un article publié sans extrait", { ...published, excerpt: " " }, "23514 articles_published_complete"],
    ["un article publié sans date", { ...published, published_at: null }, "23514 articles_published_complete"],
    ["un article archivé sans date d'archive", { ...published, status: "archived", archived_at: null }, "23514 articles_archived_at"],
    ["une date d'archive sur un brouillon", { archived_at: NOW }, "23514 articles_archived_at"],
    ["un nombre de lectures négatif", { reads_count: -1 }, "23514 articles_reads_count_positive"],
  ])("%s", (_, values, expected) =>
    inRollback(async () => {
      expect(await answer(() => make("articles", { status: "draft", signature: "team", reads_count: 0, ...values }))).toBe(expected)
    })(),
  )

  test.each<[string, Values, string]>([
    ["une image de 1600 px", { width: 1600 }, "acceptée"],
    ["une image d'un pixel et d'un mébioctet", { width: 1, height: 1, byte_size: 1_048_576 }, "acceptée"],
    ["une image de 1601 px", { width: 1601 }, "23514 article_images_sides"],
    ["une image de 0 px", { height: 0 }, "23514 article_images_sides"],
    ["un GIF", { content_type: "image/gif" }, "23514 article_images_content_type_values"],
    ["un fichier vide", { byte_size: 0 }, "23514 article_images_byte_size"],
    ["un mébioctet et un octet", { byte_size: 1_048_577 }, "23514 article_images_byte_size"],
  ])("%s", (_, values, expected) =>
    inRollback(async () => {
      const image = { content_type: "image/jpeg", byte_size: 1000, width: 800, height: 900, ...values }
      expect(await answer(() => make("article_images", image))).toBe(expected)
    })(),
  )
})

describe("annonces", () => {
  const SHAPE = { name: "rect", attributes: { x: "8", y: "8", width: "48", height: "48" }, children: [] }
  const drawing = (values: Values = {}) => make("message_illustrations", { shapes: jsonb([SHAPE]), ...values })

  test(
    "une annonce a l'un des dix thèmes, ciel par défaut",
    inRollback(async () => {
      const message = (theme: unknown) => answer(() => make("messages", { theme }))
      const themes = "ciel lagune menthe citron mangue corail hibiscus lavande indigo nuit".split(" ")
      for (const theme of themes) expect(await message(theme), theme).toBe("acceptée")
      for (const theme of ["rouge", "Ciel", "", " ciel"]) expect(await message(theme), theme).toBe("23514 messages_theme_values")
      expect(await message(null)).toBe("23502 theme")
      expect(await make("messages", { theme: sql`DEFAULT` })).toMatchObject({ theme: "ciel" })
    }),
  )

  test(
    "une annonce a exactement une illustration, de base ou de l'équipe",
    inRollback(async () => {
      const illustration_id = (await drawing()).id
      const message = (values: Values) => answer(() => make("messages", values))
      expect(await message({ illustration: "info", illustration_id: null })).toBe("acceptée")
      expect(await message({ illustration: null, illustration_id })).toBe("acceptée")
      expect(await message({ illustration: null, illustration_id: null })).toBe("23514 messages_one_illustration")
      expect(await message({ illustration: "info", illustration_id })).toBe("23514 messages_one_illustration")
      expect(await message({ illustration: "rocket" })).toBe("23514 messages_illustration_values")
      expect(await message({ illustration: null, illustration_id: 0 })).toMatch(/^23503 /)
    }),
  )

  test(
    "un dessin a un nom de 30 signes au plus, un cadre et 500 formes au plus",
    inRollback(async () => {
      const draw = (values: Values) => answer(() => drawing(values))
      expect(await draw({ name: "a".repeat(30), retired_at: NOW })).toBe("acceptée")
      expect(await draw({ name: "a".repeat(31) })).toBe("22001")
      for (const name of ["", "   "]) expect(await draw({ name })).toBe("23514 message_illustrations_name_present")
      for (const column of ["name", "view_box", "shapes", "created_by_id"])
        expect(await draw({ [column]: null }), column).toBe(`23502 ${column}`)
      expect(await draw({ created_by_id: 0 })).toMatch(/^23503 /)
      expect(await draw({ shapes: jsonb(Array(500).fill(SHAPE)) })).toBe("acceptée")
      expect(await draw({ shapes: jsonb(Array(501).fill(SHAPE)) })).toBe("23514 message_illustrations_shapes_max")
      for (const shapes of [{}, "rect", 1, SHAPE])
        expect(await draw({ shapes: jsonb(shapes) }), JSON.stringify(shapes)).toBe("23514 message_illustrations_shapes_array")
    }),
  )

  test(
    "un dessin ne part pas sous une annonce, ni son auteur sous lui",
    inRollback(async () => {
      const { id, created_by_id } = await create("message_illustrations")
      await make("messages", { illustration_id: id })
      expect(await answer(() => remove("message_illustrations", id))).toMatch(/^23503 /)
      expect(await answer(() => remove("users", created_by_id))).toMatch(/^23503 /)
    }),
  )
})

describe("fiches et exercices", () => {
  test(
    "une fiche emporte ses lectures, un élève lu ne part pas",
    inRollback(async () => {
      const read = await create("essential_reads")
      const { student_id, essential_id } = read
      expect(await answer(() => create("essential_reads", { student_id, essential_id }))).toMatch(/^23505 /)
      expect(await answer(() => remove("users", student_id))).toMatch(/^23503 /)
      expect(await answer(() => remove("essentials", essential_id))).toBe("acceptée")
      expect(await db().selectFrom("essential_reads").select("id").where("id", "=", read.id).execute()).toEqual([])
    }),
  )

  test(
    "un exercice se rattache à un sujet ou à une notion, jamais aux deux",
    inRollback(async () => {
      const subject = await create("subjects")
      const essential_id = (await create("essentials", { course_id: subject.course_id })).id
      const exercise = { course_id: subject.course_id }
      const refused = "23514 exercises_subject_without_essential"
      expect(await answer(() => create("exercises", { ...exercise, position: 1, subject_id: subject.id }))).toBe("acceptée")
      expect(await answer(() => create("exercises", { ...exercise, position: 2, subject_id: subject.id, essential_id }))).toBe(refused)
      const { id } = await create("exercises", { ...exercise, position: 3, essential_id })
      expect(await answer(() => change("exercises", id, { subject_id: subject.id }))).toBe(refused)
    }),
  )

  test(
    "deux sujets d'un cours n'ont pas la même position",
    inRollback(async () => {
      const { course_id, position } = await create("subjects")
      expect(await answer(() => create("subjects", { course_id, position }))).toMatch(/^23505 index_subjects_/)
      expect(await answer(() => create("subjects", { course_id, position: position + 1 }))).toBe("acceptée")
      expect(await answer(() => create("subjects", { position }))).toBe("acceptée")
    }),
  )

  test(
    "un indice est absent, ou de 1 à 400 signes",
    inRollback(async () => {
      const hint = (text: string | null) => answer(() => create("exercises", { hint: text }))
      for (const text of [null, "Pense à Thalès.", "a".repeat(400)]) expect(await hint(text)).toBe("acceptée")
      for (const text of ["", "   ", "a".repeat(401)]) expect(await hint(text)).toBe("23514 exercises_hint_length")
    }),
  )
})

describe("devoirs et jours de séance", () => {
  test(
    "une échéance va du lendemain à une semaine, comptée à l'heure d'Abidjan",
    inRollback(async () => {
      const exercise = await create("exercises")
      const classroom = await create("classrooms")
      const assign = (due_on: string | null, assigned_at = new Date("2026-10-03T23:30:00.000Z")) =>
        make("classroom_assignments", { classroom_id: classroom.id, assignable_id: exercise.id, assigned_at, due_on })
      for (const due of [null, "2026-10-04", "2026-10-05", "2026-10-10"]) {
        const row = await assign(due)
        expect(row.due_on).toBe(due)
        await change("classroom_assignments", row.id, { status: "archived", archived_at: NOW })
      }
      for (const due of ["2026-10-03", "2026-10-02", "2026-10-11"])
        expect(await answer(() => assign(due)), due).toBe("23514 classroom_assignments_due_on_within_a_week")
      const { rows } = await sql<{ definition: string }>`SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
        WHERE conname = 'classroom_assignments_due_on_within_a_week'`.execute(db())
      expect(rows[0]?.definition).toContain("Africa/Abidjan")
    }),
  )

  test(
    "un devoir n'est actif qu'une fois par classe",
    inRollback(async () => {
      const { classroom_id, assignable_id } = await create("classroom_assignments")
      expect(await answer(() => create("classroom_assignments", { classroom_id, assignable_id }))).toMatch(/^23505 /)
      expect(await answer(() => create("classroom_assignments", { classroom_id }))).toBe("acceptée")
    }),
  )

  test(
    "un jour de séance va du lundi au samedi, une fois par enseignant et par classe",
    inRollback(async () => {
      const { teacher_id, classroom_id } = await create("teacher_classrooms")
      const day = (weekday: number) => answer(() => create("classroom_session_days", { teacher_id, classroom_id, weekday }))
      for (const weekday of [1, 2, 3, 4, 5, 6]) expect(await day(weekday), String(weekday)).toBe("acceptée")
      for (const weekday of [0, 7]) expect(await day(weekday), String(weekday)).toBe("23514 classroom_session_days_weekday_range")
      expect(await day(1)).toMatch(/^23505 /)
    }),
  )

  test(
    "un jour de séance suppose la déclaration de l'enseignant dans la classe, et la retient",
    inRollback(async () => {
      const declared = await create("teacher_classrooms")
      const other = await create("teacher_classrooms")
      const day = (teacher_id: number, classroom_id: number) =>
        answer(() => create("classroom_session_days", { teacher_id, classroom_id, weekday: 1 }))
      expect(await day(declared.teacher_id, other.classroom_id)).toMatch(/^23503 /)
      expect(await day(other.teacher_id, declared.classroom_id)).toMatch(/^23503 /)
      expect(await day(declared.teacher_id, declared.classroom_id)).toBe("acceptée")
      expect(await answer(() => remove("teacher_classrooms", declared.id))).toMatch(/^23503 /)
      expect(await answer(() => remove("teacher_classrooms", other.id))).toBe("acceptée")
    }),
  )
})
