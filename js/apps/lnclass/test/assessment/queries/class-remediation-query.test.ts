import { jsonb } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { ClassRemediationQuery } from "#server/infrastructure/assessment/queries/class-remediation-query.ts"
import { assignment, database, done, exerciseWith, gap, leave, publishedEssential, student, update } from "./support.ts"

database()

async function setup() {
  const classroom = await create("classrooms")
  const essential = await publishedEssential()
  await update("essentials", essential.id, { name: "Lever une forme indéterminée", sheet: jsonb({ pitfall: "Conclure « 0/0 = 0 »." }) })
  const assigned = await exerciseWith({ essential_id: essential.id, title: "Calculer des limites" }, 3)
  const given = await assignment(classroom.id, assigned.id)
  const [first, second] = [await student(classroom.id), await student(classroom.id), await student(classroom.id)]
  const openGap = async (studentId: number, essentialId = essential.id) =>
    gap(studentId, essentialId, { source_session_id: (await done(studentId, assigned.id, 30)).id })
  const proposal = (input: { rates?: (number | null)[]; showRoster?: boolean; assignmentPublicId?: string } = {}) =>
    new ClassRemediationQuery().call({
      classroomPublicId: classroom.public_id,
      assignmentPublicId: given.public_id,
      rates: [80, 40, 20],
      showRoster: true,
      ...input,
    })
  return { classroom, essential, first, second, openGap, proposal }
}

describe("ClassRemediationQuery", () => {
  it(
    "un autre exercice de la fiche, les questions les moins réussies, la lacune et le piège",
    inRollback(async () => {
      const { essential, first, second, openGap, proposal } = await setup()
      const other = await exerciseWith({ essential_id: essential.id, title: "S'entraîner aux formes 0/0" }, 2)
      await openGap(first.id)
      await openGap(second.id)

      expect(await proposal()).toMatchObject({
        exercisePublicId: other.public_id,
        exerciseTitle: "S'entraîner aux formes 0/0",
        questionCount: 2,
        targets: [3, 2],
        essentialName: "Lever une forme indéterminée",
        gapCount: 2,
        present: 3,
        pitfall: "Conclure « 0/0 = 0 ».",
      })
    }),
  )

  it(
    "jamais l'exercice du devoir : rien d'autre sur la fiche, pas de proposition",
    inRollback(async () => {
      const { first, openGap, proposal } = await setup()
      await openGap(first.id)

      expect(await proposal()).toBeNull()
    }),
  )

  it(
    "rien sans lacune sur la fiche, sans question à viser ou sans droit sur la liste d'élèves",
    inRollback(async () => {
      const { essential, first, openGap, proposal } = await setup()
      await exerciseWith({ essential_id: essential.id })
      expect(await proposal()).toBeNull()

      await openGap(first.id)
      expect(await proposal({ rates: [100, 100, 100] })).toBeNull()
      expect(await proposal({ showRoster: false })).toBeNull()
      expect(await proposal()).not.toBeNull()
    }),
  )

  it(
    "ni la lacune d'une autre fiche, ni un brouillon, ni un devoir inconnu, ni un élève parti",
    inRollback(async () => {
      const { essential, first, second, openGap, proposal } = await setup()
      const draft = await exerciseWith({ essential_id: essential.id, status: "draft" })
      await openGap(first.id, (await publishedEssential({ course_id: essential.course_id })).id)
      expect(await proposal()).toBeNull()
      await update("exercises", draft.id, { status: "published" })
      expect(await proposal()).toBeNull()
      expect(await proposal({ assignmentPublicId: "unknown" })).toBeNull()

      await openGap(second.id)
      expect(await proposal()).not.toBeNull()
      await leave(second.id)
      expect(await proposal()).toBeNull()
    }),
  )

  it(
    "un exercice de toute la leçon n'a rien à remédier",
    inRollback(async () => {
      const { classroom, proposal } = await setup()
      const wide = await assignment(classroom.id, (await exerciseWith({ essential_id: null })).id)

      expect(await proposal({ assignmentPublicId: wide.public_id, rates: [10] })).toBeNull()
    }),
  )
})
