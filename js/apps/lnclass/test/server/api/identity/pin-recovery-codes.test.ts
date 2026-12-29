import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { IssuedPinRecoveryCode } from "#contracts/identity/pin-recovery-codes.ts"
import pinRecoveryCodes from "#server/api/identity/pin-recovery-codes.routes.ts"
import { captureLogs } from "#server/http/log.ts"
import { events, expectRights, signInAs, testApp, type UserRow, visitor, withDatabase } from "../../../support/index.ts"
import { auditsOf, digest, expectSecret } from "./support.ts"

withDatabase()
testApp(pinRecoveryCodes)

type Answer = IssuedPinRecoveryCode & { flash: object }
const path = (user: { public_id: string }) => `/api/accounts/${user.public_id}/pin-recovery-codes`
const issued = () => db().selectFrom("pin_recovery_codes").selectAll().orderBy("id").execute()

/** Une classe, son enseignant connecté et une élève. */
async function classroom() {
  const teacher = await signInAs("teacher")
  if (teacher.schoolId === null) throw new Error("enseignant sans établissement")
  const room = await create("classrooms", { school_id: teacher.schoolId })
  await create("teacher_classrooms", { teacher_id: teacher.user.id, classroom_id: room.id })
  const student = await create("users", { first_name: "Awa", last_name: "Koné" })
  await create("classroom_students", { student_id: student.id, classroom_id: room.id, primary: true })
  return { teacher, student }
}

it(
  "l'enseignant donne un code à une élève de sa classe : rendu une fois, seule son empreinte est gardée",
  inRollback(async () => {
    const { teacher, student } = await classroom()
    const reply = await teacher.post<Answer>(path(student))
    expect(reply.status).toBe(200)
    expectSecret(reply)
    const [recovery, ...others] = await issued()
    expect(others).toEqual([])
    const { code, ...answer } = reply.json
    expect(answer).toEqual({
      name: "Awa Koné",
      expiresAt: recovery?.expires_at.toISOString(),
      flash: { kind: "notice", message: "Code de récupération généré." },
    })
    expect(code).toMatch(/^\d{4} \d{4}$/)
    expect(recovery).toMatchObject({ user_id: student.id, issued_by_id: teacher.user.id, code_digest: digest(code.replace(" ", "")) })
    expect(Math.abs((recovery?.expires_at.getTime() ?? 0) - Date.now() - 15 * 60_000)).toBeLessThan(5_000)
    expect(await auditsOf("pin.recovery_code_issued")).toMatchObject([{ actor_id: teacher.user.id, subject_id: student.id }])
    expect(await events("pin_reset_requested")).toHaveLength(1)
  }),
)

it(
  "le code n'est ni dans le message, ni dans le journal, ni dans l'audit",
  inRollback(async () => {
    const { teacher, student } = await classroom()
    const lines: string[] = []
    captureLogs((line) => lines.push(line))
    const reply = await teacher.post<Answer>(path(student)).finally(() => captureLogs(null))
    const digits = reply.json.code.replace(" ", "")
    const audits = await db().selectFrom("audit_events").select("metadata").execute()
    const written = [
      JSON.stringify(reply.json.flash),
      ...lines,
      JSON.stringify(audits),
      JSON.stringify(await events("pin_reset_requested")),
    ]
    for (const text of written) expect(text).not.toMatch(new RegExp(`${digits}|${reply.json.code}`))
  }),
)

it(
  "refusé pour l'élève d'une autre classe, et à une élève",
  inRollback(async () => {
    const { teacher, student } = await classroom()
    const { student: other } = await classroom()
    expect((await teacher.post(path(other))).status).toBe(403)
    await expectRights(`POST ${path(student) as `/${string}`}`, { visitor: 401, student: 403, teacher: 403, school_admin: 403, team: 200 })
    expect(await issued()).toEqual([])
  }),
)

const outcomes = async (role: string, targets: readonly UserRow[]) => {
  const client = await signInAs("team", { team_role: role })
  const statuses: number[] = []
  for (const target of [...targets, client.user]) statuses.push((await client.post(path(target))).status)
  return statuses
}
it(
  "B-001 : l'administration pour tout autre compte, le terrain jamais pour l'équipe, le contenu pour personne",
  inRollback(async () => {
    const teacher = await create("users", { role: "teacher" })
    const student = await create("users")
    const admin = await create("users", { role: "team" })
    expect(await outcomes("admin", [teacher, student])).toEqual([200, 200, 403])
    expect(await outcomes("field", [teacher, admin])).toEqual([200, 403, 403])
    expect(await outcomes("content", [admin, student])).toEqual([403, 403, 403])
    expect((await issued()).map((code) => code.user_id)).toEqual([teacher.id, student.id, teacher.id])
    expect((await auditsOf("pin.recovery_code_issued")).map((audit) => audit.subject_id)).not.toContain(admin.id)
  }),
)

it(
  "un compte inconnu : 404 ; un visiteur va à la connexion",
  inRollback(async () => {
    expect(await visitor().post(path({ public_id: "inconnu" }))).toMatchObject({ status: 401, json: { redirect: "/login" } })
    expect((await (await signInAs("teacher")).post(path({ public_id: "inconnu" }))).status).toBe(404)
  }),
)

it(
  "le onzième code d'une minute : 429, compté par compte émetteur ; un seul code reste actif",
  inRollback(async () => {
    const { teacher, student } = await classroom()
    for (let sent = 0; sent < 10; sent++) expect((await teacher.post(path(student))).status).toBe(200)
    expect((await teacher.post(path(student), undefined, { headers: { "X-Forwarded-For": "41.0.0.2" } })).status).toBe(429)
    expect((await issued()).filter((code) => code.used_at === null && code.revoked_at === null)).toHaveLength(1)
    expect((await (await signInAs("team")).post(path(student))).status).toBe(200)
  }),
)
