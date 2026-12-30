import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { InviteCode } from "@lnclass/domain/classroom/entities/invite-code"
import { afterEach, describe, expect, it, vi } from "vitest"
import classInvites from "#server/api/classroom/class-invites.routes.ts"
import { InviteCodeRepository } from "#server/infrastructure/classroom/repositories/invite-code-repository.ts"
import { leave } from "../../../assessment/queries/support.ts"
import { type Client, expectRights, testApp, withDatabase } from "../../../support/index.ts"
import { ayaInClass } from "./student-support.ts"

withDatabase()
testApp(classInvites)
afterEach(() => vi.restoreAllMocks())

const PATH = "/api/students/class-invite"
const WHATSAPP = "https://wa.me/?text="
const invite = async (client: Client) => (await client.post<{ redirect: string }>(PATH)).json.redirect
const codes = () => db().selectFrom("student_invite_codes").select("student_id").execute()

describe("POST /students/class-invite", () => {
  it(
    "les droits : un enseignant, la direction et l'équipe sont refusés, sans code créé",
    inRollback(async () => {
      await expectRights(`POST ${PATH}`, { visitor: 401, student: 200, teacher: 403, school_admin: 403, team: 403 })
      expect(await codes()).toEqual([])
    }),
  )

  it(
    "WhatsApp avec le lien de la classe et le code de l'élève, deux fois le même ; jamais son nom",
    inRollback(async () => {
      const { client, aya, classroom } = await ayaInClass()
      const first = await invite(client)
      const text = decodeURIComponent(first.slice(WHATSAPP.length))
      expect(first.startsWith(WHATSAPP)).toBe(true)
      expect(text).toContain("Rejoins la classe Tle D 1 de Lycée Classique sur Lnclass : ")
      expect(text).toMatch(new RegExp(`/c/${classroom.link_token}\\?i=[a-hjkmnp-z2-9]{8}$`))
      expect(text).not.toMatch(/Aya|Kouassi/)
      expect(await invite(client)).toBe(first)
      expect(await codes()).toEqual([{ student_id: aya.id }])
    }),
  )

  it(
    "sans classe active : l'accueil, et aucun code",
    inRollback(async () => {
      const { client, aya } = await ayaInClass()
      await leave(aya.id)
      expect(await invite(client)).toBe("/students")
      expect(await codes()).toEqual([])
    }),
  )

  it(
    "trois collisions : 503, rien de créé, et le journal ne nomme que l'élève",
    inRollback(async () => {
      const { client, aya } = await ayaInClass()
      const other = await create("users", { role: "student" })
      const taken = await new InviteCodeRepository().codeFor({ studentId: other.id })
      if (!taken.ok) throw new Error("code attendu")
      vi.spyOn(InviteCode, "generate").mockReturnValue(taken.value)
      const log = vi.spyOn(console, "error").mockImplementation(() => undefined)

      const { status, text } = await client.post(PATH)
      expect([status, text]).toEqual([503, ""])
      expect(await codes()).toEqual([{ student_id: other.id }])
      const lines = log.mock.calls.map((call) => call.join(" "))
      expect(lines.filter((line) => line.includes("InviteCodeRepository"))).toEqual([
        `InviteCodeRepository: code unavailable for student_id=${aya.id}`,
      ])
      expect(lines.join()).not.toContain(taken.value)
    }),
  )
})
