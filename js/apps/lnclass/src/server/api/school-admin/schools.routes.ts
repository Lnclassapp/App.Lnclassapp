import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { Staff } from "@lnclass/domain/school/entities/staff"
import { ManageSchoolStructurePolicy } from "@lnclass/domain/school/policies/manage-school-structure-policy"
import { RemoveSchoolStaffPolicy } from "@lnclass/domain/school/policies/remove-school-staff-policy"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { DirectionSchoolModel } from "#contracts/school-admin/schools.ts"
import type { SchoolStaffRowModel } from "#contracts/teams/school-staff-members.ts"
import { inviteLink } from "#server/api/classroom/colleague-invitation.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { LevelClassroomsQuery } from "#server/infrastructure/school/queries/level-classrooms-query.ts"
import { SchoolStaffQuery, type SchoolStaffQueryRow } from "#server/infrastructure/school/queries/school-staff-query.ts"
import { gestureAllowed, ownSchool, rankNote, readOwnSchool } from "./base.ts"

/** « Établissement » : le lien des enseignants, la direction, les classes par niveau. L'activité récente a son adresse. */
export default (router: Router): void => {
  router.get("/api/school-admin/school", roles("school_admin"), ownSchool, async (c) => {
    const { actor, schoolId } = c.var
    const school = await readOwnSchool(schoolId)
    const block = await new LevelClassroomsQuery().call({ publicId: school.publicId })
    const structureManageable = gestureAllowed(new ManageSchoolStructurePolicy(), { actor, school })
    return c.json({
      name: school.name,
      type: school.schoolType as DirectionSchoolModel["type"], // liste fermée par une contrainte de la base
      status: school.status,
      link: inviteLink(c, school.directionInviteToken),
      rankNote: rankNote({ actor, school }, { allowed: structureManageable, hideable: true }),
      structureManageable,
      // La classe que « − » retirerait : seulement à qui l'écran montre ce bouton.
      levelClassrooms: (block?.rows ?? []).map((row) => (structureManageable ? row : { ...row, lastClassroom: null })),
      ...(await staffBlock({ actor, schoolId, school })),
    } satisfies DirectionSchoolModel)
  })
}

type Viewed = { actor: Actor; schoolId: number; school: { isActive: boolean } }

/** Le menu ⋮ d'une ligne est la RemoveSchoolStaffPolicy évaluée sur elle, jamais une règle recopiée dans l'écran. */
async function staffBlock({ actor, schoolId, school }: Viewed) {
  const query = new SchoolStaffQuery()
  const rows = await query.activeFor({ schoolId })
  const now = systemClock.now()
  const own = rows.find(({ userId }) => userId === actor.userId)
  const actorStaff = own ? staffOf(own, schoolId) : null
  const policy = new RemoveSchoolStaffPolicy()
  return {
    staff: rows.map((row) => ({
      publicId: row.publicId,
      name: row.name,
      joinedAt: row.joinedAt,
      // Des contraintes de la base ferment les listes de fonctions et de voies d'arrivée.
      position: row.position as SchoolStaffRowModel["position"],
      joinedVia: row.joinedVia as SchoolStaffRowModel["joinedVia"],
      isViewer: row === own,
      removable: policy.call({ actor, school, target: { schoolId, userId: row.userId }, actorStaff, now }).ok,
    })),
    byCodeCount: await query.byCodeCount({ schoolId }),
    codeCap: Staff.CODE_CAP,
    newcomer: school.isActive && (actorStaff?.isNewcomer(now) ?? false),
  }
}

const staffOf = ({ userId, publicId, joinedVia, joinedAt, position }: SchoolStaffQueryRow, schoolId: number): Staff =>
  new Staff({ userId, userPublicId: publicId, schoolId, joinedVia, joinedAt, position, archivedAt: null, archivedById: null })
