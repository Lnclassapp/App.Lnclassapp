import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { expect, it } from "vitest"
import type { BackupCodesModel, SecondFactorEnrollmentModel } from "#contracts/identity/second-factor-enrollments.ts"
import enrollments from "#server/api/identity/second-factor-enrollments.routes.ts"
import { captureLogs } from "#server/http/log.ts"
import { qrDrawing } from "#web/lib/qr-drawing.ts"
import { signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { auditsOf, cipher, currentCode, digest, expectSecret, refused, unverifiedMember } from "./support.ts"

withDatabase()
testApp(enrollments)

const PATH = "/api/identity/second-factor/enrollment"
const credential = (userId: number) =>
  db().selectFrom("totp_credentials").selectAll().where("user_id", "=", userId).executeTakeFirstOrThrow()

it(
  "l'activation montre un QR code et le secret, hors de tout cache ; rouvrir la page garde le même",
  inRollback(async () => {
    const { client, user } = await unverifiedMember({ enrolled: false })
    const reply = await client.get<SecondFactorEnrollmentModel>(`${PATH}/new`)
    expect(reply.status).toBe(200)
    expectSecret(reply)
    expect(reply.json.secret).toBe(cipher.decrypt((await credential(user.id)).secret))
    expect(Object.keys(reply.json)).toEqual(["secret", "qr"])
    expect(reply.json.qr.size).toBeGreaterThan(40)
    expect((await client.get(`${PATH}/new`)).json).toEqual(reply.json)
  }),
)

it("le tracé du QR code couvre exactement ses modules noirs", () => {
  const { size, path } = qrDrawing("otpauth://totp/Lnclass:x?secret=ABC&issuer=Lnclass")
  const dark = new Set<string>()
  for (const [, x, y, width] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g))
    for (let at = Number(x); at < Number(x) + Number(width); at++) dark.add(`${at},${y}`)
  // Les trois repères : un anneau de 7 modules, un blanc de 1, un carré de 3.
  for (const [left, top] of [
    [0, 0],
    [size - 7, 0],
    [0, size - 7],
  ] as const)
    for (let y = 0; y < 7; y++)
      for (let x = 0; x < 7; x++) {
        const ring = Math.max(Math.abs(x - 3), Math.abs(y - 3))
        expect(dark.has(`${left + x},${top + y}`)).toBe(ring !== 2)
      }
})

it(
  "le premier code active le second facteur et rend 10 codes de secours, une seule fois, sans message ni journal",
  inRollback(async () => {
    const { client, user } = await unverifiedMember({ enrolled: false })
    const { secret } = (await client.get<SecondFactorEnrollmentModel>(`${PATH}/new`)).json
    // Un second onglet ne rend pas faux le QR code déjà lu.
    await client.get(`${PATH}/new`)
    const lines: string[] = []
    captureLogs((line) => lines.push(line))
    const reply = await client.post<BackupCodesModel>(PATH, { code: currentCode(secret) }).finally(() => captureLogs(null))
    expect(reply.status).toBe(200)
    expectSecret(reply)
    const { backupCodes, ...rest } = reply.json
    expect(rest).toEqual({ date: toCalendarDate(new Date()) })
    expect(backupCodes).toHaveLength(10)
    const kept = await db().selectFrom("backup_codes").select("code_digest").where("user_id", "=", user.id).execute()
    expect(kept.map((row) => row.code_digest).sort()).toEqual(backupCodes.map(digest).sort())
    for (const code of [...backupCodes, secret]) expect(lines.join("\n")).not.toContain(code)
    expect((await credential(user.id)).confirmed_at).not.toBeNull()
    const session = await db().selectFrom("sessions").selectAll().where("user_id", "=", user.id).executeTakeFirstOrThrow()
    expect(session.second_factor_verified_at).not.toBeNull()
    expect(await auditsOf("totp.enrolled")).toHaveLength(1)
    // Retour arrière : l'accueil, jamais les codes ni le secret.
    expect((await client.get(`${PATH}/new`)).json).toEqual({ redirect: "/teams" })
    expect((await client.post(PATH, { code: currentCode(secret) })).json).toEqual({ redirect: "/teams" })
  }),
)

it(
  "un code faux est refusé, hors de tout cache ; le secret enregistré ne change pas",
  inRollback(async () => {
    const { client, user } = await unverifiedMember({ enrolled: false })
    const { secret } = (await client.get<SecondFactorEnrollmentModel>(`${PATH}/new`)).json
    for (const [code, message] of [
      ["000000", "Code incorrect."],
      ["", "doit être rempli(e)"],
      ["Hx3kP9wQ2m", "Code incorrect."],
    ] as const) {
      const reply = await client.post(PATH, { code })
      refused(reply, { code: [message] })
      expectSecret(reply)
    }
    // Un code envoyé comme liste manque : seul, le formulaire est vide ; avec le secret du formulaire de Rails, le champ est vide.
    for (const body of [{}, { code: ["123456"] }]) expect((await client.post(PATH, body)).status).toBe(400)
    refused(await client.post(PATH, { code: ["123456"], secret }), { code: ["doit être rempli(e)"] })
    expect(cipher.decrypt((await credential(user.id)).secret)).toBe(secret)
    expect((await credential(user.id)).confirmed_at).toBeNull()
  }),
)

it(
  "déjà activé : la vérification ; un autre rôle : son accueil ; un visiteur : la connexion",
  inRollback(async () => {
    const { client } = await unverifiedMember()
    for (const reply of [await client.get(`${PATH}/new`), await client.post(PATH, { code: "123456" })])
      expect(reply.json).toEqual({ redirect: "/identity/second-factor/new" })
    expect((await (await signInAs("teacher")).get(`${PATH}/new`)).json).toEqual({ redirect: "/teachers" })
    expect(await visitor().get(`${PATH}/new`)).toMatchObject({ status: 401, json: { redirect: "/login" } })
    expect(await visitor().post(PATH, { code: "123456" })).toMatchObject({ status: 401, json: { redirect: "/login" } })
  }),
)

it("le QR code a la taille de celui de RQRCode : l'adresse entière en octets, au niveau H", () => {
  const uri = "otpauth://totp/Lnclass:Awa%20Traore?secret=QPVUFLN7LLZ5HBOGZJSN5DRMD6F7AIEK&issuer=Lnclass"
  expect(qrDrawing(uri).size).toBe(53)
})
