import type { ModalProps } from "#web/components/modal.tsx"
import { useShell } from "#web/lib/shell-context.tsx"

/** `profile_modal_layout` : une feuille au téléphone pour l'élève ; une petite fenêtre centrée pour les autres rôles. */
export function useProfileModalLayout(): Pick<ModalProps, "size" | "placement"> {
  const { user } = useShell()
  return user?.role === "student" ? { size: "form", placement: "phone_sheet" } : { size: "sm" }
}
