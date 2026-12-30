import { useRef, useState } from "react"
import type { ArticleFormImage } from "#contracts/teams/articles.ts"
import type { UploadedImage } from "#web/lib/image-upload.ts"

export type ImageAlt = Omit<ArticleFormImage, "alt"> & { alt: string; shown: boolean }
type Attachment = { getAttribute(name: string): string | undefined }
type TextEditor = HTMLElement & {
  editor?: {
    getDocument(): { getAttachments(): Attachment[]; getRangeOfAttachment(attachment: Attachment): readonly [number, number] }
    setSelectedRange(position: number): void
  }
}

/**
 * `communication--image-alts` : une ligne par image du texte, dans l'ordre du texte. Une image retirée cache sa ligne et garde sa
 * description, pour une annulation. `container` entoure l'éditeur ; `uploaded` : l'annonce « Image %{number} ajoutée… ».
 */
export function useImageAlts(images: readonly ArticleFormImage[], uploaded: string) {
  const container = useRef<HTMLDivElement>(null)
  const [rows, setRows] = useState<readonly ImageAlt[]>(() => images.map((image) => ({ ...image, alt: image.alt ?? "", shown: true })))
  // Un envoi dure : sa fin lit les lignes du moment, pas celles du rendu où il a commencé.
  const latest = useRef(rows)

  const text = () => container.current?.querySelector<TextEditor>("trix-editor") ?? null
  // Avant le chargement de Trix, l'ordre du serveur vaut.
  const attachments = () => text()?.editor?.getDocument().getAttachments() ?? []
  /** Les lignes montrées d'abord, dans l'ordre du texte : leur rang est leur numéro. */
  const change = (next: readonly ImageAlt[]) => {
    const order = attachments().map((attachment) => attachment.getAttribute("sgid"))
    const rank = ({ sgid }: ImageAlt) => (order.includes(sgid) ? order.indexOf(sgid) : order.length)
    const sorted = [...next.filter(({ shown }) => shown).sort((a, b) => rank(a) - rank(b)), ...next.filter(({ shown }) => !shown)]
    if (sorted.length === latest.current.length && sorted.every((row, index) => row === latest.current[index])) return
    latest.current = sorted
    setRows(sorted)
  }
  const patch = (sgid: string, values: Partial<ImageAlt>) =>
    change(latest.current.map((row) => (row.sgid === sgid ? { ...row, ...values } : row)))

  return {
    container,
    rows,
    renumber: () => change(latest.current),
    /** Le curseur reste dans le texte : la nouvelle ligne porte son badge « À compléter ». Rend l'annonce de l'éditeur. */
    add({ public_id: publicId, sgid, url }: UploadedImage): string {
      change([...latest.current, { publicId, sgid, url, alt: "", shown: true }])
      return uploaded.replace("%{number}", String(latest.current.findIndex((row) => row.sgid === sgid) + 1))
    },
    show: (sgid: string) => patch(sgid, { shown: true }),
    hide: (sgid: string) => patch(sgid, { shown: false }),
    describe: (sgid: string, alt: string) => patch(sgid, { alt }),
    /** Entrée n'envoie jamais le formulaire depuis une description : elle revient au texte, juste après l'image. */
    backToText(sgid: string) {
      const element = text()
      element?.focus()
      const attachment = attachments().find((each) => each.getAttribute("sgid") === sgid)
      if (attachment) element?.editor?.setSelectedRange(element.editor.getDocument().getRangeOfAttachment(attachment)[1])
    },
  }
}
