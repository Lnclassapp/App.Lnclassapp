import type { AssignedReply } from "#contracts/classroom/assignments.ts"
import { toast } from "#web/lib/toasts.ts"

/** « Assigné à la 3ème B · pour lun. 12 oct. », avec « Annuler » : la carte de l'exercice n'a pas demandé de confirmation. */
export function showUndoToast(reply: AssignedReply): void {
  if (reply.message && reply.undo) toast(reply.message, { type: "success", action: reply.undo })
}
