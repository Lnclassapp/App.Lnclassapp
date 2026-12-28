import { transaction } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import { TeacherMaterialRepository } from "#server/infrastructure/identity/repositories/teacher-material-repository.ts"
import { AT, teacher, withDatabase } from "./support.ts"

const ROUNDS = 20

withDatabase()

it("deux « Mes matières » simultanées : trois lignes au plus, la liste de l'une des deux (ADR-0103 §4.4)", async () => {
  const repository = new TeacherMaterialRepository()
  const school = await create("schools")
  const attachment = { teacherId: (await teacher({ school, materials: [] })).id, schoolId: school.id }
  const ids: number[] = []
  while (ids.length < 6) ids.push((await create("materials")).id)
  const lists = [ids.slice(0, 3), ids.slice(3)]
  for (let round = 0; round < ROUNDS; round++) {
    await repository.replace({ ...attachment, materialIds: [], at: AT })
    const written = await Promise.all(
      lists.map((materialIds) => transaction(() => repository.replace({ ...attachment, materialIds, at: AT }))),
    )
    expect(written).toEqual([true, true])
    expect(lists).toContainEqual(await repository.materialIdsFor(attachment))
  }
})
