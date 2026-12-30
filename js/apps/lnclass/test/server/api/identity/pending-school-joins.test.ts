import { create, inRollback } from "@lnclass/db/testing"
import { beforeAll, expect, it } from "vitest"
import type { PendingAccountModel } from "#contracts/identity/pending-accounts.ts"
import pendingSchoolJoins from "#server/api/identity/pending-school-joins.routes.ts"
import { type Client, clientFor, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { auditsOf, refused } from "./support.ts"
import { attachments, detach } from "./teacher-support.ts"

withDatabase()
beforeAll(() => void testApp(pendingSchoolJoins))

const NEUTRAL = "Cet établissement ne peut pas être rejoint."
type Reply = PendingAccountModel & { redirect?: string }

/** Retiré de A, l'enseignant peut rejoindre B, de la même DRENA. */
async function setup() {
  const drena = await create("drenas", { name: "Abidjan 1" })
  const school = (name: string, more: Parameters<typeof create<"schools">>[1] = {}) =>
    create("schools", { drena_id: drena.id, name, ...more })
  const a = await school("Lycée Moderne de Cocody")
  const b = await school("Lycée Classique d'Abidjan")
  const teacher = await signInAs("teacher", {}, { schoolId: null })
  await detach(teacher.user, a)
  const join = (to: { public_id: string }, client: Client = teacher, more = {}) =>
    client.post<Reply>("/api/account/pending/school", { school_public_id: to.public_id, ...more })
  return { drena, a, b, teacher, school, join }
}

it(
  "IE-18 : rattaché en établissement principal, sur son accueil, journal écrit",
  inRollback(async () => {
    const { b, teacher, join } = await setup()
    expect((await join(b)).json).toEqual({
      redirect: "/teachers",
      flash: { kind: "notice", message: "Bienvenue à Lycée Classique d'Abidjan." },
    })
    expect(await attachments(teacher.user.id)).toEqual([[b.id, true]])
    const metadata = { change: "teacher_joined", via: "standard" }
    expect(await auditsOf("school.changed")).toMatchObject([
      { actor_id: teacher.user.id, subject_type: "School", subject_id: b.id, metadata },
    ])
  }),
)

it(
  "IE-18 : un enseignant jamais configuré rejoint, puis arrive sur l'accueil",
  inRollback(async () => {
    const { b, join } = await setup()
    const user = await create("users", { role: "teacher" })
    await create("teacher_profiles", { user_id: user.id, onboarding_completed_at: null })
    expect((await join(b, await clientFor(user))).json.redirect).toBe("/teachers")
  }),
)

it(
  "IE-18 : l'établissement qui l'a retiré garde son choix ; un inactif n'en laisse aucun ; la même erreur neutre",
  inRollback(async () => {
    const { a, teacher, school, join } = await setup()
    const detached = await join(a)
    refused(detached, { school_public_id: [NEUTRAL] })
    const chosen = { publicId: a.public_id, name: a.name, drenaName: "Abidjan 1" }
    expect(detached.json).toMatchObject({ stage: "school_join", rejectedBy: null, search: { chosen, result: null, term: null } })
    const closed = await join(await school("Lycée fermé", { status: "inactive" }))
    refused(closed, { drena_public_id: [NEUTRAL] })
    expect(closed.json).toMatchObject({ search: { chosen: null } })
    expect(await attachments(teacher.user.id)).toEqual([])
  }),
)

it(
  "CA-9 : la DRENA vient de l'établissement, quelle que soit celle envoyée",
  inRollback(async () => {
    const { drena, teacher, join } = await setup()
    const elsewhere = await create("schools", { name: "Lycée de Bouaké" })
    expect((await join(elsewhere, teacher, { drena_public_id: drena.public_id })).json.redirect).toBe("/teachers")
    expect(await attachments(teacher.user.id)).toEqual([[elsewhere.id, true]])
  }),
)

it(
  "sans établissement : 422, le motif sous la recherche",
  inRollback(async () => {
    const { teacher } = await setup()
    const reply = await teacher.post("/api/account/pending/school")
    refused(reply, { school_public_id: ["Choisissez votre établissement."], drena_public_id: [NEUTRAL] })
    expect(await attachments(teacher.user.id)).toEqual([])
  }),
)

it(
  "GD-25 : une onzième tentative dans la minute : 429, sans formulaire ni recherche",
  inRollback(async () => {
    const { a, b, teacher, join } = await setup()
    for (let index = 0; index < 10; index++) expect((await join(a)).status).toBe(422)
    const { status, json } = await join(b)
    expect([status, json]).toEqual([429, { stage: "school_join", rejectedBy: null, pendingAt: null, search: null, errors: {} }])
    expect(await attachments(teacher.user.id)).toEqual([])
  }),
)

it(
  "GD-26 : une demande en attente ne retient pas ; refusée ou en attente, elle reste dite après une erreur",
  inRollback(async () => {
    const { a, b, join } = await setup()
    const pending = await signInAs("teacher", {}, { schoolId: null })
    await create("school_join_requests", { teacher_id: pending.user.id, school_id: a.id })
    expect((await pending.post<Reply>("/api/account/pending/school")).json).toMatchObject({ rejectedBy: null, pendingAt: a.name })
    expect((await join(b, pending)).json.redirect).toBe("/teachers")
    expect(await attachments(pending.user.id)).toEqual([[b.id, true]])

    const rejected = await signInAs("teacher", {}, { schoolId: null })
    const decided = { status: "rejected", decided_at: new Date(), decided_via: "team" }
    await create("school_join_requests", { teacher_id: rejected.user.id, school_id: a.id, ...decided })
    expect((await rejected.post<Reply>("/api/account/pending/school")).json).toMatchObject({ rejectedBy: a.name })
  }),
)

it(
  "un enseignant déjà rattaché, un élève, une direction : 403 ; un visiteur se connecte d'abord",
  inRollback(async () => {
    const { a, b, join } = await setup()
    for (const role of ["teacher", "student", "school_admin"] as const)
      expect((await join(b, await signInAs(role, {}, { schoolId: role === "student" ? null : a.id }))).status, role).toBe(403)
    const { status, json } = await join(b, visitor())
    expect([status, json]).toEqual([401, { redirect: "/login" }])
  }),
)
