import type { ReactNode } from "react"
import layouts from "#i18n/generated/shared/layouts.ts"
import { scope } from "#i18n/index.ts"
import { useHydrated } from "#web/lib/shell-context.tsx"
import { toast } from "#web/lib/toasts.ts"
import { Button, type ButtonProps } from "./button.tsx"

const t = scope(layouts, "shared.clipboard")

export type CopyButtonProps = ButtonProps & {
  /** La valeur copiée. */
  text: string
  /** Le message de la notification : « Lien copié. ». */
  copied: string
  failed?: string
  onCopied?: () => void
}

/** `ui_copy_button` : caché sans JavaScript, comme les deux boutons suivants. */
export function CopyButton({ text, copied, failed = t(".failed"), onCopied, ...button }: CopyButtonProps) {
  const hydrated = useHydrated()
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => {
        toast(copied, { type: "success" })
        onCopied?.()
      },
      () => toast(failed, { type: "error" }),
    )
  // Comme Rails, un <span> autour : dans une colonne flex, le bouton garde sa largeur.
  return (
    <span>
      <Button variant="secondary" size="sm" icon="clipboard-document" {...button} hidden={!hydrated} onClick={() => void copy()} />
    </span>
  )
}

/** Le contrôleur `print`. */
export function PrintButton({ children, ...button }: ButtonProps & { children: ReactNode }) {
  const hydrated = useHydrated()
  return (
    <Button icon="printer" {...button} hidden={!hydrated} onClick={() => window.print()}>
      {children}
    </Button>
  )
}

/** Le contrôleur `download` : un fichier texte écrit dans le navigateur, sans demande au serveur. */
export function DownloadButton({
  content,
  filename,
  saved,
  ...button
}: ButtonProps & { content: string; filename: string; saved?: string }) {
  const hydrated = useHydrated()
  const save = () => {
    const url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }))
    Object.assign(document.createElement("a"), { href: url, download: filename }).click()
    URL.revokeObjectURL(url)
    if (saved) toast(saved, { type: "success" })
  }
  return <Button variant="secondary" size="sm" icon="arrow-down-tray" {...button} hidden={!hydrated} onClick={save} />
}
