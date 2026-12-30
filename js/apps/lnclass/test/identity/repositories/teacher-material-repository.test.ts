import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import { TeacherMaterialRepository } from "#server/infrastructure/identity/repositories/teacher-material-repository.ts"
import { AT, addTeacherSchool, after, MINUTE, teacher, withDatabase } from "./support.ts"

const repository = new TeacherMaterialRepository()
type Id = { id: number }
const setup = async () => {
  const [pc, svt, maths] = [await create("materials"), await create("materials"), await create("materials")]
  const school = await create("schools")
  const user = await teacher({ school, materials: [pc] })
  const list = (at: Id = school) => repository.materialIdsFor({ teacherId: user.id, schoolId: at.id })
  const replace = (materials: Id[], { at = AT, where = school }: { at?: Date; where?: Id } = {}) =>
    repository.replace({ teacherId: user.id, schoolId: where.id, materialIds: materials.map((material) => material.id), at })
  const inherit = (where: Id, from: Id | null) =>
    repository.inherit({ teacherId: user.id, schoolId: where.id, fromSchoolId: from?.id ?? null, at: AT })
  return { pc, svt, maths, school, user, list, replace, inherit }
}

withDatabase()

it(
  "materialIdsFor lit la liste de cet établissement seulement, dans l'ordre d'ajout",
  inRollback(async () => {
    const { pc, svt, maths, school, user, list } = await setup()
    const other = await create("schools")
    await addTeacherSchool(user, other, { materials: [svt, maths] })
    expect(await list()).toEqual([pc.id])
    expect(await list(other)).toEqual([svt.id, maths.id])
    expect(await repository.materialIdsFor({ teacherId: (await teacher()).id, schoolId: school.id })).toEqual([])
  }),
)

it(
  "replace garde le rang des matières conservées, ajoute les nouvelles, retire les autres ; une liste vide vide tout",
  inRollback(async () => {
    const { pc, svt, maths, list, replace } = await setup()
    expect(await replace([svt, pc], { at: after(MINUTE) })).toBe(true)
    expect(await list()).toEqual([pc.id, svt.id])
    await replace([svt, maths], { at: after(2 * MINUTE) })
    expect(await list()).toEqual([svt.id, maths.id])
    await replace([maths, pc, svt], { at: after(2 * MINUTE) })
    expect(await list()).toEqual([svt.id, maths.id, pc.id])
    expect(await replace([])).toBe(true)
    expect(await list()).toEqual([])
  }),
)

it(
  "replace n'écrit rien et rend false sans rattachement à cet établissement",
  inRollback(async () => {
    const { pc, svt, list, replace } = await setup()
    const other = await create("schools")
    // Un collègue y est rattaché : cela ne donne aucun droit.
    await teacher({ school: other })
    expect(await replace([svt], { where: other })).toBe(false)
    expect(await list(other)).toEqual([])
    expect(await list()).toEqual([pc.id])
  }),
)

it(
  "replace ne touche ni la liste d'un collègue, ni celle d'un autre établissement",
  inRollback(async () => {
    const { pc, svt, maths, school, user, list, replace } = await setup()
    const colleague = await teacher({ school, materials: [pc] })
    const other = await create("schools")
    await addTeacherSchool(user, other, { materials: [pc] })
    expect(await replace([svt, maths])).toBe(true)
    expect(await list()).toEqual([svt.id, maths.id])
    expect(await list(other)).toEqual([pc.id])
    expect(await repository.materialIdsFor({ teacherId: colleague.id, schoolId: school.id })).toEqual([pc.id])
  }),
)

it(
  "inherit donne à un nouvel établissement la liste de celui d'où il est ajouté",
  inRollback(async () => {
    const { svt, maths, user, list, inherit } = await setup()
    const [other, third] = [await create("schools"), await create("schools")]
    await addTeacherSchool(user, other, { materials: [svt, maths] })
    await addTeacherSchool(user, third)
    expect(await inherit(third, other)).toBe(true)
    expect(await list(third)).toEqual([svt.id, maths.id])
  }),
)

it(
  "inherit garde la liste déjà connue de cet établissement (un retour), sinon prend la dernière écrite",
  inRollback(async () => {
    const { maths, school, user, list, inherit } = await setup()
    const [back, fresh] = [await create("schools"), await create("schools")]
    await addTeacherSchool(user, back, { at: after(MINUTE), materials: [maths] })
    await inherit(back, school)
    expect(await list(back)).toEqual([maths.id])
    await inherit(fresh, null)
    expect(await list(fresh)).toEqual([maths.id])
  }),
)

it(
  "inherit n'écrit rien pour un enseignant sans aucune liste",
  inRollback(async () => {
    const { school } = await setup()
    const { id: teacherId } = await teacher({ school: null })
    expect(await repository.inherit({ teacherId, schoolId: school.id, fromSchoolId: null, at: AT })).toBe(true)
    expect(await db().selectFrom("teacher_school_materials").select("id").where("teacher_id", "=", teacherId).execute()).toEqual([])
  }),
)
