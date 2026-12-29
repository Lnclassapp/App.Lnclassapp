import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { SchoolCode } from "@lnclass/domain/school/entities/school-code"
import { expect, it } from "vitest"
import routes from "#server/api/teams/school-codes.routes.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { attach, school, teacher } from "../../../school/queries/support.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { audits, outsiders, seen, TO_SECOND_FACTOR } from "./structure-support.ts"

withDatabase()
testApp(routes)

const OLD = "k7m4qz"
const path = ({ public_id }: { public_id: string }) => `/api/teams/schools/${public_id}/code` as const
const codeOf = async ({ id }: { id: number }): Promise<string> =>
  (await db().selectFrom("schools").select("school_code").where("id", "=", id).executeTakeFirstOrThrow()).school_code

it(
  "CE-07 : un nouveau code, annoncé tel qu'il se lit ; l'ancien est mort, les enseignants restent, le geste est tracé sans code",
  inRollback(async () => {
    const lycee = await school({ school_code: OLD })
    await attach(await teacher({ school: null }), lycee, { primary: true })
    const reply = await (await signInAs("team")).patch(path(lycee))
    const code = await codeOf(lycee)
    expect(code).not.toBe(OLD)
    const message = `Nouveau code d'établissement : ${SchoolCode.display(code)}.`
    expect(seen(reply)).toEqual({ status: 200, json: { flash: { kind: "notice", message } } })
    const repository = new SchoolRepository()
    expect(await repository.findBySchoolCode({ schoolCode: OLD })).toBeNull()
    expect(await repository.findBySchoolCode({ schoolCode: code })).toMatchObject({ id: lycee.id })
    expect(await db().selectFrom("teacher_schools").select("school_id").execute()).toEqual([{ school_id: lycee.id }])
    const written = await audits()
    expect(written).toMatchObject([{ action: "school.changed", subject_id: lycee.id, metadata: { change: "code_regenerated" } }])
    for (const secret of [OLD, code]) expect(JSON.stringify(written)).not.toContain(secret)
  }),
)

it(
  "CE-08, GD-05 : l'équipe seule, un établissement désactivé compris ; la direction de l'établissement est refusée",
  inRollback(async () => {
    const lycee = await school({ school_code: OLD, status: "inactive" })
    await expectRights(`PATCH ${path(lycee)}`, { ...outsiders, team: 200 }, { options: { schoolId: lycee.id } })
    await expectRights(`PUT ${path(lycee)}`, { ...outsiders, team: 200 })
    expect(await codeOf(lycee)).toBe(OLD)
    expect(seen(await (await signInAs("team", {}, { isVerified: false })).patch(path(lycee)))).toEqual(TO_SECOND_FACTOR)
    expect((await (await signInAs("team")).patch(path({ public_id: "inconnu" }))).status).toBe(404)
  }),
)
