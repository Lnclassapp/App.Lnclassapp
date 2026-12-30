import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { StaffPosition } from "@lnclass/domain/school/entities/staff-position"
import type { ManageSchoolStructurePolicy } from "@lnclass/domain/school/policies/manage-school-structure-policy"
import { ReadOwnSchoolPolicy } from "@lnclass/domain/school/policies/read-own-school-policy"
import type { MiddlewareHandler } from "hono"
import { t } from "#i18n/server.ts"
import type { AppEnv } from "#server/http/env.ts"
import { forbidden } from "#server/http/responses.ts"
import { OwnSchoolQuery, type OwnSchoolQueryRow } from "#server/infrastructure/school/queries/own-school-query.ts"

/** schoolId : celui du compte, jamais un paramètre (ADR-0065). */
type OwnSchoolEnv = AppEnv & { Variables: { actor: Actor; schoolId: number } }

/** SchoolAdmin::BaseController, après roles("school_admin") : une direction rattachée, ou 403. */
export const ownSchool: MiddlewareHandler<OwnSchoolEnv> = async (c, next) => {
  const { actor } = c.var
  if (!new ReadOwnSchoolPolicy().call({ actor }).ok || actor.schoolId === null) return forbidden(c)
  c.set("schoolId", actor.schoolId)
  return next()
}

/** L'établissement de la direction : sa clé étrangère garantit qu'il existe. */
export async function readOwnSchool(schoolId: number): Promise<OwnSchoolQueryRow> {
  const school = await new OwnSchoolQuery().call({ schoolId })
  if (school === null) throw new Error("établissement de la direction introuvable")
  return school
}

type GesturePolicy = Pick<ManageSchoolStructurePolicy, "call">
type Standing = { actor: Actor; school: Pick<OwnSchoolQueryRow, "status" | "schoolType"> }

/** Un geste n'est montré que si sa policy l'accorde (UDR-0092 §3.5) ; l'établissement jugé est celui du compte. */
export const gestureAllowed = (policy: GesturePolicy, { actor, school }: Standing): boolean =>
  actor.schoolId !== null && policy.call({ actor, school: { id: actor.schoolId, status: school.status } }).ok

/**
 * « Votre fonction (…) ne permet pas ces gestes » : sur un établissement actif, un refus de la policy vient de la fonction (rang « vie
 * scolaire »). hideable : la page a un geste à cacher ; sans lui, la note annoncerait une privation que la page ne montre pas.
 */
export function rankNote({ actor, school }: Standing, { allowed, hideable }: { allowed: boolean; hideable: boolean }): string | null {
  if (allowed || !hideable || school.status !== "active") return null
  const key = StaffPosition.labelKey(actor.staffPosition, { schoolType: school.schoolType })
  return t("school_admin.shared.rank_note", { position: t(`shared.staff_positions.${key}`) })
}
