import { inRollback } from "@lnclass/db/testing"
import { ManageContentPolicy } from "@lnclass/domain/catalog/policies/manage-content-policy"
import { failure } from "@lnclass/domain/shared/result"
import { afterEach, expect, it, vi } from "vitest"
import essentials from "#server/api/teams/essentials.routes.ts"
import {
  assign,
  createClassroom,
  createCourse,
  createEssential,
  createSession,
  createStudent,
  exerciseOf,
} from "../../../catalog/queries/support.ts"
import { countOf, row } from "../../../catalog/repositories/support.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { audits, invalid, modelOf, refusedWith, said, teamOnly } from "./taxonomy-support.ts"

withDatabase()
testApp(essentials)
afterEach(() => void vi.restoreAllMocks())

const PATH = "/api/teams/essentials"
const PARENT = "La fiche de cours de cette fiche de révision n'est pas publiée : publiez d'abord la fiche de cours."
const SHEET = {
  remember: "Retiens.",
  method: ["Étape 1", "Étape 2"],
  example: { statement: "Énoncé", steps: ["Pas 1", "Pas 2"] },
  pitfall: "Piège.",
  practice: { kept: true },
}
const input = (given: Record<string, unknown> = {}) => ({
  name: "La méiose corrigée",
  remember: "Retiens bien.",
  method_steps: { 0: "Étape un", 1: "Étape deux" },
  example_statement: "Énoncé corrigé",
  example_steps: ["Pas un", "Pas deux"],
  pitfall: "Piège corrigé.",
  ...given,
})
const meiosis = async (given: Parameters<typeof createEssential>[1] = {}) =>
  createEssential(await createCourse(), { name: "La méiose", ...given })
const statusOf = async (id: number) => (await row("essentials", id)).status

it(
  "réservé à l'équipe ; rien n'est écrit pour les autres",
  inRollback(async () => {
    const { id, slug } = await meiosis({ status: "draft", sheet: SHEET })
    await expectRights(`PATCH ${PATH}/${slug}/publish`, teamOnly(200))
    await expectRights(`PATCH ${PATH}/${slug}/archive`, teamOnly(422))
    await expectRights(`PATCH ${PATH}/${slug}/publish-all`, teamOnly(200))
    await expectRights(`GET ${PATH}/${slug}/texte`, teamOnly(200))
    await expectRights(`PATCH ${PATH}/${slug}/texte`, teamOnly(200), { body: input() })
    expect(await row("essentials", id)).toMatchObject({ name: "La méiose", status: "draft", sheet: SHEET })
    expect(await audits()).toEqual([])
  }),
)

it(
  "ni création ni modification de structure : ces adresses n'existent pas ; une notion inconnue est introuvable",
  inRollback(async () => {
    const { slug } = await meiosis()
    const team = await signInAs("team")
    const replies = [
      await team.get(`/api/teams/courses/x/essentials/new`),
      await team.post(`/api/teams/courses/x/essentials`, input()),
      await team.get(`${PATH}/${slug}/edit`),
      await team.patch(`${PATH}/${slug}`, input()),
      await team.patch(`${PATH}/inconnue/publish`),
      await team.patch(`${PATH}/inconnue/archive`),
      await team.patch(`${PATH}/inconnue/publish-all`),
      await team.get(`${PATH}/inconnue/texte`),
      await team.patch(`${PATH}/inconnue/texte`, input()),
    ]
    expect(replies.map(({ status }) => status)).toEqual(Array(9).fill(404))
  }),
)

it(
  "publier un brouillon d'une leçon publiée, avec sa trace au journal",
  inRollback(async () => {
    const { id, slug } = await meiosis({ status: "draft" })
    const team = await signInAs("team")
    expect(await team.patch(`${PATH}/${slug}/publish`)).toMatchObject(said("Fiche de révision « La méiose » publiée."))
    expect(await row("essentials", id)).toMatchObject({ status: "published", published_at: expect.any(Date) })
    expect(await audits()).toMatchObject([
      { action: "content.published", actor_id: team.user.id, subject_type: "Essential", subject_id: id },
    ])
  }),
)

it(
  "refus dits avec leur raison : leçon en brouillon, brouillon à archiver",
  inRollback(async () => {
    const { id, slug } = await createEssential(await createCourse({ status: "draft" }), { status: "draft" })
    const team = await signInAs("team")
    expect(await team.patch(`${PATH}/${slug}/publish`)).toMatchObject(refusedWith(PARENT, "Publication impossible"))
    expect(await team.patch(`${PATH}/${slug}/archive`)).toMatchObject(
      refusedWith("Cette fiche de révision est déjà dans cet état, ou ne peut pas prendre ce statut.", "Archivage impossible"),
    )
    expect(await statusOf(id)).toBe("draft")
  }),
)

it(
  "archiver garde les exercices, leurs séances et les devoirs",
  inRollback(async () => {
    const essential = await meiosis()
    const exercise = await exerciseOf(essential)
    await createSession(await createStudent(), exercise)
    await assign(await createClassroom(), exercise)
    expect(await (await signInAs("team")).patch(`${PATH}/${essential.slug}/archive`)).toMatchObject(
      said("Fiche de révision « La méiose » archivée."),
    )
    expect(await statusOf(essential.id)).toBe("archived")
    expect(await countOf("exercises", "exercise_sessions", "classroom_assignments")).toEqual([1, 1, 1])
    expect(await audits()).toMatchObject([{ action: "content.archived", subject_id: essential.id }])
  }),
)

it(
  "« Tout publier » : la notion et ses brouillons, pas les autres notions ; refusé sous une leçon en brouillon",
  inRollback(async () => {
    const course = await createCourse()
    const essential = await createEssential(course, { name: "La méiose", status: "draft" })
    const other = await createEssential(course, { status: "draft" })
    const drafts = [await exerciseOf(essential, { status: "draft" }), await exerciseOf(essential, { status: "draft" })]
    const archived = await exerciseOf(essential, { status: "archived" })
    const team = await signInAs("team")
    expect((await team.patch(`${PATH}/${essential.slug}/publish-all`)).json).toEqual({
      flash: { kind: "notice", message: "Tout est publié dans « La méiose » : 2 exercices publiés.", also: [] },
    })
    expect([await statusOf(essential.id), await statusOf(other.id)]).toEqual(["published", "draft"])
    const statuses = []
    for (const { id } of [...drafts, archived]) statuses.push((await row("exercises", id)).status)
    expect(statuses).toEqual(["published", "published", "archived"])

    const blocked = await createEssential(await createCourse({ status: "draft" }), { status: "draft" })
    const exercise = await exerciseOf(blocked, { status: "draft" })
    expect(await team.patch(`${PATH}/${blocked.slug}/publish-all`)).toMatchObject(refusedWith(PARENT))
    expect([await statusOf(blocked.id), (await row("exercises", exercise.id)).status]).toEqual(["draft", "draft"])
  }),
)

it(
  "le texte d'une notion publiée, chaque bloc rempli ; une notion sans fiche importée est vide",
  inRollback(async () => {
    const { slug } = await meiosis({ sheet: SHEET })
    const team = await signInAs("team")
    expect(await modelOf(team, `${PATH}/${slug}/texte`)).toEqual({
      slug,
      status: "published",
      name: "La méiose",
      remember: "Retiens.",
      methodSteps: ["Étape 1", "Étape 2"],
      exampleStatement: "Énoncé",
      exampleSteps: ["Pas 1", "Pas 2"],
      pitfall: "Piège.",
    })
    const empty = await createEssential(await createCourse(), {})
    expect(await modelOf(team, `${PATH}/${empty.slug}/texte`)).toMatchObject({ remember: "", methodSteps: [], exampleSteps: [] })
  }),
)

it(
  "le texte corrigé est enregistré, l'entraînement gardé",
  inRollback(async () => {
    const { id, slug } = await meiosis({ sheet: SHEET })
    expect(await (await signInAs("team")).patch(`${PATH}/${slug}/texte`, input())).toMatchObject(
      said("Texte de la fiche de révision « La méiose corrigée » enregistré."),
    )
    expect(await row("essentials", id)).toMatchObject({
      name: "La méiose corrigée",
      slug,
      sheet: {
        remember: "Retiens bien.",
        method: ["Étape un", "Étape deux"],
        example: { statement: "Énoncé corrigé", steps: ["Pas un", "Pas deux"] },
        pitfall: "Piège corrigé.",
        practice: { kept: true },
      },
    })
    expect(await audits()).toMatchObject([{ action: "content.corrected", subject_id: id }])
  }),
)

it(
  "un bloc vide, une étape vidée ou une étape ajoutée : 422 avec la raison, rien n'est écrit",
  inRollback(async () => {
    const { id, slug } = await meiosis({ sheet: SHEET })
    const team = await signInAs("team")
    const send = (given: Record<string, unknown>) => team.patch(`${PATH}/${slug}/texte`, input(given))
    const blank = ["Ce champ est obligatoire."]
    expect(await send({ remember: " " })).toMatchObject(invalid({ remember: blank }))
    expect(await send({ method_steps: { 0: "Un", 1: "" }, name: "" })).toMatchObject(invalid({ name: blank, "method[1]": blank }))
    expect(await send({ method_steps: ["Un", "Deux", "Trois"] })).toMatchObject(
      invalid({ base: ["La fiche de révision a changé depuis l'ouverture de cette fenêtre. Fermez-la et rouvrez-la."] }),
    )
    expect((await team.patch(`${PATH}/${slug}/texte`, {})).status).toBe(400)
    expect(await row("essentials", id)).toMatchObject({ name: "La méiose", sheet: SHEET })
  }),
)

it(
  "la règle répond avant toute lecture : refusée, le texte ne sort pas",
  inRollback(async () => {
    const { slug } = await meiosis({ sheet: SHEET })
    const team = await signInAs("team")
    vi.spyOn(ManageContentPolicy.prototype, "call").mockReturnValue(failure("forbidden"))
    const reply = await team.get(`${PATH}/${slug}/texte`)
    expect(reply.status).toBe(403)
    expect(reply.text).not.toContain("Retiens.")
  }),
)
