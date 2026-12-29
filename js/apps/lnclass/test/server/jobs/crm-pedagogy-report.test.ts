import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import { config } from "#server/config.ts"
import { performGeneration } from "#server/jobs/crm/generation.ts"
import { pedagogyReportPlan } from "#server/jobs/crm/pedagogy-report.job.ts"
import { FakeLanguageModel, generation, pendingGeneration } from "../../crm/generation-support.ts"
import { classroom, done, exerciseWith, pupil } from "../../crm/queries/support.ts"
import { testDatabase, testStorage } from "../../crm/repositories/support.ts"

testDatabase()
testStorage()

/** Une école où un élève vient de finir un exercice, et son rapport en attente. */
async function world() {
  const school = await create("schools", { name: "Lycée Classique d'Abidjan" })
  const group = await classroom(school)
  const student = await pupil(group.id, { first_name: "Zébulon", last_name: "Quentarin", joinedAt: new Date() })
  const now = new Date()
  await done(student.id, (await exerciseWith()).id, 80, { started_at: now, completed_at: now })
  const publicId = await pendingGeneration(school.id, "pedagogy_report")
  return {
    school,
    group,
    student,
    run: async (model: FakeLanguageModel) => {
      await performGeneration(pedagogyReportPlan, publicId, { languageModel: model })
      return generation(publicId)
    },
  }
}
const sent = (model: FakeLanguageModel) => model.calls[0]?.messages.map(({ content }) => content).join("\n") ?? ""

it(
  "le modèle reçoit les chiffres ; la réponse garde six lignes au plus",
  inRollback(async () => {
    const { run } = await world()
    const model = new FakeLanguageModel("- Un\n- Deux\n- Trois\n- Quatre\n- Cinq\n- Six\n- Sept")
    expect(await run(model)).toMatchObject({ status: "done", content: "Un\nDeux\nTrois\nQuatre\nCinq\nSix" })
    expect(model.calls).toMatchObject([{ model: config().languageModels.modelText, maxTokens: 500, json: false, audio: null }])
    expect(model.calls[0]?.messages.at(-1)?.content).toContain("Élèves actifs : 1")
  }),
)

it(
  "ni nom d'élève, ni nom d'école ou de classe, ni identifiant n'atteint le modèle",
  inRollback(async () => {
    const { school, group, student, run } = await world()
    const model = new FakeLanguageModel("Un")
    await run(model)
    expect(sent(model)).toContain("Élèves actifs")
    for (const personal of [student.first_name, student.last_name, student.public_id, school.name, school.public_id, group.name])
      expect(sent(model)).not.toContain(personal)
  }),
)

it(
  "une école qui a perdu son activité avant le départ échoue sans appeler le modèle",
  inRollback(async () => {
    const { run } = await world()
    await db().deleteFrom("exercise_sessions").execute()
    const model = new FakeLanguageModel("Un")
    expect(await run(model)).toMatchObject({ status: "failed", errorCode: "invalid_response" })
    expect(model.calls).toEqual([])
  }),
)

it(
  "une panne du modèle est gardée avec son code ; une réponse vide est un échec, pas une synthèse vide",
  inRollback(async () => {
    expect(await (await world()).run(new FakeLanguageModel("").failWith("timeout"))).toMatchObject({
      status: "failed",
      errorCode: "timeout",
    })
    expect(await (await world()).run(new FakeLanguageModel("  \n "))).toMatchObject({ status: "failed", errorCode: "invalid_response" })
  }),
)
