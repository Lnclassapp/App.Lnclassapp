import type { RejectReason } from "@lnclass/trial-contract"
import type { KeptCopy } from "@lnclass/trial-queue"
import { Icon, type IconName } from "./icon.tsx"

const REFUSALS: Partial<Record<RejectReason, string>> = {
  stale: "Exercice modifié depuis : copie non comptée.",
  expired: "Copie trop ancienne : elle n'a pas été comptée.",
}

export const refusalText = (copy: KeptCopy): string => (copy.reason && REFUSALS[copy.reason]) || "Copie refusée par le serveur."

const LOOKS: Record<KeptCopy["status"], { icon: IconName; text: string; className: string }> = {
  pending: { icon: "clock", text: "À envoyer", className: "text-mute" },
  synced: { icon: "correct", text: "Envoyée", className: "text-success" },
  rejected: { icon: "warning", text: "Refusée", className: "text-warning" },
}

export function CopyStatus({ status }: { status: KeptCopy["status"] }) {
  const { icon, text, className } = LOOKS[status]
  return (
    <span data-copy-status={status} className={`inline-flex items-center gap-1 text-sm font-medium ${className}`}>
      <Icon name={icon} className="size-4" />
      {text}
    </span>
  )
}
