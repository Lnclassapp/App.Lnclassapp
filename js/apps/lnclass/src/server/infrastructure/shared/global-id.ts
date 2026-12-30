import { type MessageVerifier, messageVerifier } from "@lnclass/rails-compat"
import { keys } from "#server/config.ts"

const APP = "app-lnclassapp"
const PURPOSE = "attachable"
export type GlobalId = { readonly model: string; readonly id: number }

const verifier = (): MessageVerifier => messageVerifier(keys().generateKey("signed_global_ids"), { encoding: "base64url-padded" })

/** record.attachable_sgid d'Action Text : l'identifiant signé, sans échéance, d'une image citée dans un texte riche. */
export const attachableSgid = ({ model, id }: GlobalId): string =>
  verifier().generate(`gid://${APP}/${model}/${id}?expires_in`, { purpose: PURPOSE })

/** SignedGlobalID.parse(sgid, for: "attachable") : null si l'identifiant est altéré ou fait pour autre chose. Aucune requête. */
export function parseAttachableSgid(sgid: unknown): GlobalId | null {
  const uri = verifier().verified(sgid, PURPOSE)
  const match = typeof uri === "string" ? uri.match(/^gid:\/\/[\w-]+\/([\w:]+)\/(\d+)(?:\?.*)?$/) : null
  return match?.[1] && match[2] ? { model: match[1], id: Number(match[2]) } : null
}
