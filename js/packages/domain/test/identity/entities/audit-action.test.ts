import { expect, test } from "vitest"
import { AuditAction } from "../../../src/identity/entities/audit-action.ts"

test("la liste est fermée", () => {
  expect(AuditAction.ALL).toHaveLength(50)
  expect(AuditAction.isValid("pin.changed.twice")).toBe(false)
  expect(AuditAction.isValid("message.archived")).toBe(false)
})

test.each([
  ["la connexion, l'import et le PIN", "login.locked import.run pin.reset"],
  ["chaque nombre changé du barème des classes (ADR-0058)", "classroom_plan.changed"],
  ["le changement de nom, de numéro et de PIN (ADR-0055)", "profile.name_changed contact.changed pin.changed"],
  ["l'ajout, le changement et le retrait de la photo (ADR-0060)", "profile.photo_changed profile.photo_removed"],
  ["le changement de matières de l'enseignant (ADR-0103 §4.4)", "profile.materials_changed"],
  ["la publication et le retrait d'une annonce (ADR-0045, ADR-0078)", "message.published message.withdrawn"],
  ["le départ d'un enseignant (ADR-0094)", "teacher.left"],
  ["le changement de classe par l'élève (ADR-0095 §4.4)", "classroom.student_moved"],
  ["le retrait et la réintégration d'un enseignant (ADR-0071)", "teacher.detached teacher.reinstated"],
  [
    "l'inscription, le retrait, la restauration et la suppression d'une direction (ADR-0077)",
    "school_staff.registered school_staff.archived school_staff.restored school_staff.deleted",
  ],
  ["la vie d'un article du blog (ADR-0074, BL-07)", "article.created article.updated article.published article.archived"],
])("trace %s", (_, actions) => {
  for (const action of actions.split(" ")) expect(AuditAction.isValid(action), action).toBe(true)
})
