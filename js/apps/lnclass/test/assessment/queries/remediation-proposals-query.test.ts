import { inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { RemediationProposalsQuery } from "#server/infrastructure/assessment/queries/remediation-proposals-query.ts"
import { database, done, exerciseWith, gap, publishedEssential, queriesOf, student, update } from "./support.ts"

database()

async function setup() {
  const thales = await publishedEssential()
  const on = (exercise_type: string) => exerciseWith({ essential_id: thales.id, exercise_type }, 1)
  const [e1, e2, e3] = [await on("evaluation"), await on("evaluation"), await on("fixation")]
  const awa = await student()
  const openGap = async (exercise = e1, essentialId = thales.id, status = "pending") =>
    gap(awa.id, essentialId, { status, source_session_id: (await done(awa.id, exercise.id, 20)).id })
  const call = (essentialSlugs?: string[], studentId = awa.id) =>
    new RemediationProposalsQuery().call({ studentId, ...(essentialSlugs ? { essentialSlugs } : {}) })
  const exerciseOf = async () => (await call()).get(thales.slug)?.exercisePublicId
  const archive = async (...exercises: { id: number }[]) => {
    for (const { id } of exercises) await update("exercises", id, { status: "archived", archived_at: new Date() })
  }
  return { thales, e1, e2, e3, openGap, call, exerciseOf, archive }
}

describe("RemediationProposalsQuery", () => {
  it(
    "la fixation d'abord, sinon le premier autre exercice, sinon celui qui a échoué, sinon la fiche seule",
    inRollback(async () => {
      const { thales, e1, e2, e3, openGap, call, exerciseOf, archive } = await setup()
      await openGap()
      expect(await exerciseOf()).toBe(e3.public_id)
      await archive(e3)
      expect(await exerciseOf()).toBe(e2.public_id)
      await archive(e2)
      expect(await exerciseOf()).toBe(e1.public_id)
      await archive(e1)

      const proposal = (await call()).get(thales.slug)
      expect(proposal).toMatchObject({ essentialSlug: thales.slug, exercisePublicId: null })
      expect(proposal?.courseSlug).toBeTruthy()
    }),
  )

  it(
    "CA-11 : une lacune levée ne propose rien",
    inRollback(async () => {
      const { thales, e1, openGap, call } = await setup()
      await openGap(e1, thales.id, "remediated")

      expect(await call()).toEqual(new Map())
    }),
  )

  it(
    "essentialSlugs restreint ; la lacune d'un autre élève ne se lit pas ; deux requêtes au plus",
    inRollback(async () => {
      const { thales, openGap, call } = await setup()
      await openGap()
      const other = await publishedEssential({ course_id: thales.course_id })
      await openGap(await exerciseWith({ essential_id: other.id }, 1), other.id)

      const { result, statements } = await queriesOf(() => call())
      expect([...result.keys()].sort()).toEqual([thales.slug, other.slug].sort())
      expect(statements.length).toBeLessThanOrEqual(2)
      expect([...(await call([other.slug])).keys()]).toEqual([other.slug])
      expect(await call(undefined, (await student()).id)).toEqual(new Map())
    }),
  )
})
