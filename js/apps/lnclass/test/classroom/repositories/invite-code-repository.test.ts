import { db } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { InviteCode } from "@lnclass/domain/classroom/entities/invite-code"
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest"
import { InviteCodeRepository } from "#server/infrastructure/classroom/repositories/invite-code-repository.ts"
import { at, countOf } from "./support.ts"

const repository = new InviteCodeRepository()

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())
afterEach(() => void vi.restoreAllMocks())

const codeOf = async (studentId: number, from = repository): Promise<string> => {
  const result = await from.codeFor({ studentId })
  if (!result.ok) throw new Error(result.code)
  return result.value
}

it(
  "le code est créé une fois, stable et bien formé",
  inRollback(async () => {
    const { id } = await create("users")
    const first = await codeOf(id)
    expect(await codeOf(id)).toBe(first)
    expect(InviteCode.isValid(first)).toBe(true)
    expect(await countOf("student_invite_codes")).toBe(1)
  }),
)

it(
  "le code est le tirage tel quel : ni l'id ni le public_id n'y entrent",
  inRollback(async () => {
    const student = await create("users")
    vi.spyOn(InviteCode, "generate").mockReturnValue("abcdefgh")
    expect(await codeOf(student.id)).toBe("abcdefgh")
  }),
)

it(
  "l'invitant se retrouve par le code, quelle que soit la casse",
  inRollback(async () => {
    const { id } = await create("users")
    const code = await codeOf(id)
    expect(await repository.inviterFor({ code })).toBe(id)
    expect(await repository.inviterFor({ code: ` ${code.toUpperCase()} ` })).toBe(id)
  }),
)

it(
  "un élève anonymisé, un code inconnu, mal formé ou vide ne désignent personne",
  inRollback(async () => {
    const { id } = await create("users")
    const code = await codeOf(id)
    await db().updateTable("users").set({ anonymized_at: at }).where("id", "=", id).execute()
    for (const nobody of [code, "zzzzzzzz", "nope", ""]) expect(await repository.inviterFor({ code: nobody })).toBeNull()
  }),
)

it(
  "une collision est retentée, trois fois au plus",
  inRollback(async () => {
    const [other, student, third] = [await create("users"), await create("users"), await create("users")]
    const taken = await codeOf(other.id)
    const generate = vi.spyOn(InviteCode, "generate")
    generate.mockReturnValueOnce(taken).mockReturnValueOnce(taken).mockReturnValueOnce("abcdefgh")
    expect(await codeOf(student.id)).toBe("abcdefgh")

    vi.spyOn(console, "error").mockImplementation(() => undefined)
    generate.mockClear().mockReturnValue(taken)
    expect(await repository.codeFor({ studentId: third.id })).toMatchObject({ ok: false, code: "unavailable" })
    expect(generate).toHaveBeenCalledTimes(3)
  }),
)

it(
  "deux créations simultanées pour un élève rendent le code qui a gagné",
  inRollback(async () => {
    class Raced extends InviteCodeRepository {
      protected override async insert({ studentId }: { studentId: number }): Promise<boolean> {
        await create("student_invite_codes", { student_id: studentId, code: "abcdefgh" })
        return false
      }
    }
    const { id } = await create("users")
    expect(await codeOf(id, new Raced())).toBe("abcdefgh")
    expect(await countOf("student_invite_codes")).toBe(1)
  }),
)
