import { type ChangeEvent, useEffect, useEffectEvent, useRef, useState } from "react"
import type { EditorImages } from "#web/components/rich-text-editor.tsx"

type Cover = { publicId: string; url: string | null }

/**
 * `communication--cover-picker` : la couverture part seule vers l'adresse de l'équipe, dès son choix ; le formulaire n'envoie que
 * son identifiant. Un refus laisse la couverture d'avant. « Enregistrer » pendant l'envoi attend sa fin, et s'arrête s'il a échoué :
 * l'article partirait sans couverture, et la fenêtre fermée cacherait le refus.
 */
export function useCoverPicker(initial: Cover, { uploadUrl, accept, maxSide, maxBytes, messages }: EditorImages) {
  const [cover, setCover] = useState(initial)
  const [status, setStatus] = useState("")
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const errorBox = useRef<HTMLParagraphElement>(null)
  /** Rend la phrase du refus, ou null une fois la couverture envoyée. */
  const pending = useRef<Promise<string | null> | null>(null)

  const send = async (file: File): Promise<string | null> => {
    try {
      const { prepareImage, uploadImage } = await import("#web/lib/image-upload.ts")
      const image = await uploadImage(await prepareImage(file, { accept, maxSide, maxBytes }), { url: uploadUrl })
      setCover({ publicId: image.public_id, url: image.url })
      return null
    } catch (error) {
      const { reason = "failed", detail = "" } = error as { reason?: string; detail?: string }
      const values: Record<string, string> = { name: file.name, reason: detail || (messages[reason] ?? messages.failed) }
      const line = messages.refused.replace(/%\{(\w+)\}/g, (token, key: string) => values[key] ?? token)
      setRefusal(line)
      return line
    }
  }
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const field = event.currentTarget
    const [file] = field.files ?? []
    if (!file) return
    setRefusal(null)
    setBusy(true)
    setStatus(messages.uploading)
    pending.current = send(file).finally(() => {
      pending.current = null
      field.value = ""
      setBusy(false)
      setStatus("")
    })
  }
  const clear = () => {
    setCover({ publicId: "", url: null })
    input.current?.focus()
  }

  const hold = useEffectEvent((event: SubmitEvent) => {
    const form = event.target
    if (!pending.current || !(form instanceof HTMLFormElement)) return
    event.preventDefault()
    event.stopImmediatePropagation()
    setStatus(messages.waiting)
    void pending.current.then((line) => {
      if (line === null) return form.requestSubmit(event.submitter)
      setRefusal(`${line} ${messages.not_saved}`)
      requestAnimationFrame(() => errorBox.current?.focus())
    })
  })
  useEffect(() => {
    const form = input.current?.closest("form")
    const submit = (event: SubmitEvent) => hold(event)
    form?.addEventListener("submit", submit)
    return () => form?.removeEventListener("submit", submit)
  }, [])

  return { cover, status, busy, refusal, input, errorBox, pick, clear }
}
