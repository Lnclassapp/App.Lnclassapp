import type { Classroom } from "@lnclass/domain/classroom/entities/classroom"
import { DeclareTeachingPolicy } from "@lnclass/domain/classroom/policies/declare-teaching-policy"
import { WithdrawTeachingPolicy } from "@lnclass/domain/classroom/policies/withdraw-teaching-policy"
import { DeclareTeaching } from "@lnclass/domain/classroom/use-cases/declare-teaching"
import { WithdrawTeaching } from "@lnclass/domain/classroom/use-cases/withdraw-teaching"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { TeachingReply } from "#contracts/classroom/teachings.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { sendResult } from "#server/http/responses.ts"
import { TeachingSelectionQuery } from "#server/infrastructure/classroom/queries/teaching-selection-query.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { TeachingRepository } from "#server/infrastructure/classroom/repositories/teaching-repository.ts"
import { teacherScope } from "./teacher-scope.ts"

const PATH = "/api/teachers/classrooms/:classroom_public_id/teaching"
const repositories = () => ({ classrooms: new ClassroomRepository(), teachings: new TeachingRepository() })

export default (router: Router): void => {
  router.post(PATH, roles("teacher"), async (c) => {
    const { actor } = c.var
    const declare = new DeclareTeaching({ ...repositories(), policy: new DeclareTeachingPolicy(), clock: systemClock })
    const result = await declare.call({ actor, classroomPublicId: c.req.param("classroom_public_id") })
    return sendResult(c, result, (classroom) => toggled(actor, classroom, true))
  })

  // Audit B-013 : se retirer reste permis sur une classe archivée, que se déclarer refuse.
  router.delete(PATH, roles("teacher"), async (c) => {
    const { actor } = c.var
    const withdraw = new WithdrawTeaching({ ...repositories(), policy: new WithdrawTeachingPolicy() })
    const result = await withdraw.call({ actor, classroomPublicId: c.req.param("classroom_public_id") })
    return sendResult(c, result, (classroom) => toggled(actor, classroom, false))
  })
}

/** La bascule et le compteur relu : les deux changent ensemble. */
async function toggled(actor: Actor, { publicId, name }: Classroom, declared: boolean): Promise<TeachingReply> {
  const { declaredCount } = await new TeachingSelectionQuery().call(teacherScope(actor))
  return { classroom: { publicId, name, declared }, declaredCount }
}
