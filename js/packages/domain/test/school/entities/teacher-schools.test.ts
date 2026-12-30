import { expect, test } from "vitest"
import { TeacherSchools } from "../../../src/school/entities/teacher-schools.ts"

test("un enseignant a trois établissements au plus", () => {
  expect(TeacherSchools.MAX).toBe(3)
})
