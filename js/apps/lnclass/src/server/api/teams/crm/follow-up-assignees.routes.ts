import { ManageCrmPolicy } from "@lnclass/domain/crm/policies/manage-crm-policy"
import { ReassignFollowUp } from "@lnclass/domain/crm/use-cases/reassign-follow-up"
import { type EditFollowUpAssigneeModel, FollowUpAssigneeBody } from "#contracts/teams/crm/follow-up-assignees.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { flashOf, forbidden, notFound, sendResult } from "#server/http/responses.ts"
import { AssignableMembersQuery } from "#server/infrastructure/crm/queries/assignable-members-query.ts"
import { FollowUpsQuery } from "#server/infrastructure/crm/queries/follow-ups-query.ts"
import { FollowUpRepository } from "#server/infrastructure/crm/repositories/follow-up-repository.ts"
import { crmOnly, openFollowUp } from "./base.ts"
import { memberModel, renameAssigneeError } from "./follow-ups.routes.ts"

/** Réattribue une relance ouverte ; l'admin ou le responsable de l'école seuls. */
export default (router: Router): void => {
  router.get("/api/teams/follow-ups/:follow_up_public_id/assignee/edit", team(), crmOnly, async (c) => {
    const followUpPublicId = c.req.param("follow_up_public_id")
    const followUp = await openFollowUp(followUpPublicId)
    if (!followUp) return notFound(c)
    const members = await new AssignableMembersQuery().call()
    const ownerId = await new FollowUpsQuery().ownerId({ schoolId: followUp.schoolId })
    if (!ReassignFollowUp.isAllowed({ actor: c.var.actor, ownerId })) return forbidden(c)

    // Un destinataire indisponible n'est pas dans la liste : rien n'est présélectionné.
    const current = members.find(({ userId }) => userId === followUp.assigneeId)
    return c.json({
      followUpPublicId,
      members: members.map(memberModel),
      values: { assignee_public_id: current?.publicId ?? null },
    } satisfies EditFollowUpAssigneeModel)
  })

  router.on(["PATCH", "PUT"], "/api/teams/follow-ups/:follow_up_public_id/assignee", team(), crmOnly, async (c) => {
    const publicId = c.req.param("follow_up_public_id")
    if (!(await openFollowUp(publicId))) return notFound(c)
    const assignable = new AssignableMembersQuery()
    const members = await assignable.call()
    const { assignee_public_id } = await readJson(c, FollowUpAssigneeBody)
    const assignee = members.find((member) => member.publicId === assignee_public_id)
    const result = await new ReassignFollowUp({
      followUps: new FollowUpRepository(),
      owners: new FollowUpsQuery(),
      policy: new ManageCrmPolicy(),
      assignable,
    }).call({ actor: c.var.actor, publicId, assigneeId: assignee?.userId ?? null })
    const done = () => ({ flash: flashOf({ notice: t("teams.crm.follow_ups.reassign.done", { name: assignee?.name ?? "" }) }) })
    return sendResult(c, renameAssigneeError(result), done, { modelKey: "follow_up_assignee_form" })
  })
}
