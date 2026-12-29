import { memo, type ReactNode, useEffect, useEffectEvent, useId, useRef, useState } from "react"
import type { TrixAttachment, TrixEditorElement, TrixRange } from "trix"
import trixSheet from "trix/dist/trix.css?url"
import components from "#i18n/generated/shared/components.ts"
import { scope } from "#i18n/index.ts"
import { cx } from "#web/lib/cx.ts"
import { useFormField } from "#web/lib/forms.ts"
import type { ImageLimits, UploadedImage } from "#web/lib/image-upload.ts"
import { Button } from "./button.tsx"
import { FieldError } from "./field.tsx"
import { Icon } from "./icon.tsx"

const t = scope(components, "components.rich_text_editor")
const FRAME = "trix-content block min-h-48 w-full rounded-ln border bg-white px-4 py-3 text-base text-ink"

export type EditorImages = ImageLimits & {
  /** L'adresse de Rails qui reçoit une image, sans `/api`. */
  uploadUrl: string
  uploadField?: string
  uploadTimeout?: number
  maxCount: number
  /** Essaie des qualités plus basses avant de refuser une image trop lourde. */
  squeeze?: boolean
  /** Le bouton « Insérer une image ». */
  button: string
  /** `refused` prend %{name} et %{reason} ; les autres clés sont les raisons : format, too_many, too_heavy, web_image, expired, forbidden, failed. */
  messages: Readonly<Record<"refused" | "uploading" | "waiting" | "not_saved" | "failed" | (string & {}), string>>
}
export type RichTextEditorProps = {
  name: string
  label: ReactNode
  hint?: ReactNode
  placeholder?: string
  id?: string
  images?: EditorImages
  className?: string
  onChange?: () => void
  /** Une image est posée dans le texte, avant son envoi. */
  onInserting?: (file: File) => void
  /** Rendre un texte remplace l'annonce « Envoi de l'image… » du lecteur d'écran. */
  onUploaded?: (image: UploadedImage, file: File) => unknown
  /** Une image déjà enregistrée revient (annulation, texte relu). */
  onAttached?: (sgid: string) => void
  onRemoved?: (sgid: string) => void
}

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/%\{(\w+)\}/g, (token, key: string) => values[key] ?? token)
const attachmentOf = (event: Event): TrixAttachment => (event as Event & { attachment: TrixAttachment }).attachment

/** Trix y écrit le texte. Jamais rendu une seconde fois : React y remettrait le texte de départ. */
const TrixValue = memo(({ id, name, initial }: { id: string; name: string; initial: string }) => (
  <input type="hidden" id={id} name={name} defaultValue={initial} autoComplete="off" />
))

/** `rich-text-editor` : Trix en français, et ses images envoyées une à une par l'adresse de l'équipe. */
export function RichTextEditor(props: RichTextEditorProps) {
  const { name, label, hint, placeholder, images, className } = props
  const field = useFormField(name, { id: props.id, hint })
  const inputId = `${field.id}_trix_input`
  const labelId = useId()
  const [initial] = useState(() => String(field.value ?? ""))
  const holder = useRef<HTMLDivElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const errorBox = useRef<HTMLDivElement>(null)
  const editor = useRef<TrixEditorElement>(null)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problems, setProblems] = useState<readonly string[]>([])
  const [status, setStatus] = useState("")
  const work = useRef({
    pending: new Set<Promise<boolean>>(),
    queue: Promise.resolve() as Promise<unknown>,
    /** Images déjà réduites : Trix les accepte telles quelles. */
    shrunk: new WeakSet<File>(),
    /** Le nom choisi par la personne, avant la réduction. */
    names: new WeakMap<File, string>(),
    dropped: null as File[] | null,
  })

  const refuse = (file: string, error: unknown) => {
    if (!images) return
    const { messages } = images
    const { reason = "failed", detail = "" } = error as { reason?: string; detail?: string }
    const line = fill(messages.refused, { name: file, reason: detail || messages[reason] || messages.failed })
    setProblems((lines) => [...lines, line])
  }
  const track = (job: Promise<boolean>) => {
    const { pending } = work.current
    pending.add(job)
    setBusy(true)
    void job.finally(() => {
      pending.delete(job)
      if (pending.size === 0) setBusy(false)
    })
  }
  const insertFiles = (files: readonly File[]) => {
    if (files.length === 0) return
    setProblems([])
    track(prepare(files))
  }
  const prepare = async (files: readonly File[]) => {
    const element = editor.current
    if (!images || !element) return false
    let inserted = true
    const tools = await import("#web/lib/image-upload.ts").catch(() => null)
    for (const file of files) {
      try {
        if (!tools) throw new Error("image-upload")
        const full = element.editor.getDocument().getAttachments().length >= images.maxCount
        const shrunk = await tools.prepareImage(file, { ...images, full })
        work.current.shrunk.add(shrunk)
        work.current.names.set(shrunk, file.name)
        props.onInserting?.(shrunk)
        element.editor.insertFile(shrunk)
      } catch (error) {
        inserted = false
        refuse(file.name, error)
      }
    }
    return inserted
  }
  const upload = async (attachment: TrixAttachment, file: File) => {
    const inText = () => Boolean(editor.current?.editor.getDocument().getAttachmentById(attachment.id))
    const chosen = work.current.names.get(file) ?? file.name
    if (!images) return false
    try {
      const { uploadImage } = await import("#web/lib/image-upload.ts")
      // Une image à la fois : le réseau d'un téléphone ne porte pas mieux deux envois.
      const sent = work.current.queue.then(() => {
        setStatus(images.messages.uploading)
        return uploadImage(file, {
          url: images.uploadUrl,
          ...(images.uploadField && { field: images.uploadField }),
          ...(images.uploadTimeout && { timeout: images.uploadTimeout }),
          onProgress: (percent) => attachment.setUploadProgress(percent),
        })
      })
      work.current.queue = sent.catch(() => undefined)
      const image = await sent
      if (!inText()) return true // retirée pendant l'envoi
      attachment.setAttributes({ sgid: image.sgid, url: image.url, width: image.width, height: image.height })
      const announced = props.onUploaded?.(image, file)
      if (typeof announced === "string") setStatus(announced)
      return true
    } catch (error) {
      if (inText()) attachment.remove()
      setStatus("")
      refuse(chosen, error)
      return false
    }
  }

  const accept = useEffectEvent((event: Event) => {
    const { file } = event as Event & { file: File }
    if (images && work.current.shrunk.has(file)) return
    event.preventDefault()
    if (!images) return
    // Trix annonce les fichiers déposés un par un : ils sont préparés ensemble.
    if (!work.current.dropped) {
      const batch: File[] = []
      work.current.dropped = batch
      queueMicrotask(() => {
        work.current.dropped = null
        insertFiles(batch)
      })
    }
    work.current.dropped.push(file)
  })
  const added = useEffectEvent((event: Event) => {
    const attachment = attachmentOf(event)
    if (!images) return attachment.remove()
    const sgid = attachment.getAttribute("sgid")
    if (sgid) return props.onAttached?.(sgid)
    if (attachment.file) return track(upload(attachment, attachment.file))
    // Une image collée d'un autre site n'est jamais gardée.
    attachment.remove()
    const url = attachment.getURL() ?? ""
    refuse(attachment.getFilename() || url.split(/[/?#]/).filter(Boolean).pop() || "", { reason: "web_image" })
  })
  const removed = useEffectEvent((event: Event) => {
    const sgid = images && attachmentOf(event).getAttribute("sgid")
    if (sgid) props.onRemoved?.(sgid)
  })
  const changed = useEffectEvent(() => props.onChange?.())
  /** Un envoi du formulaire attend la fin des images, puis repart ; il s'arrête si l'une a échoué. */
  const hold = useEffectEvent((event: SubmitEvent) => {
    const { pending } = work.current
    const form = event.target
    if (!images || pending.size === 0 || !(form instanceof HTMLFormElement)) return
    event.preventDefault()
    event.stopImmediatePropagation()
    setStatus(images.messages.waiting)
    void Promise.all([...pending]).then((sent) => {
      if (sent.every(Boolean)) return form.requestSubmit(event.submitter)
      setStatus("")
      setProblems((lines) => [...lines, images.messages.not_saved])
      requestAnimationFrame(() => errorBox.current?.focus())
    })
  })

  const setUp = useEffectEvent((element: TrixEditorElement) => {
    element.id = field.id
    element.setAttribute("input", inputId)
    if (placeholder) element.setAttribute("placeholder", placeholder)
  })
  const withImages = images !== undefined
  useEffect(() => {
    const target = holder.current
    const form = target?.closest("form")
    if (!target) return
    let gone = false
    const listeners: [string, (event: Event) => void][] = [
      ["trix-file-accept", (event) => accept(event)],
      ["trix-attachment-add", (event) => added(event)],
      ["trix-attachment-remove", (event) => removed(event)],
      ["trix-change", () => changed()],
    ]
    for (const [type, listener] of listeners) target.addEventListener(type, listener)
    const submit = (event: SubmitEvent) => hold(event)
    form?.addEventListener("submit", submit)
    import("trix").then(
      ({ default: Trix }) => {
        if (gone) return
        Object.assign(Trix.config.lang, t.raw(".lang"))
        if (withImages) Trix.config.attachments.preview.caption = { name: false, size: false }
        const element = document.createElement("trix-editor") as TrixEditorElement
        setUp(element)
        element.addEventListener("trix-initialize", () => keepOtherFieldsFocus(element), { once: true })
        target.append(element)
        editor.current = element
        setReady(true)
      },
      (error: unknown) => console.error("éditeur non chargé", error),
    )
    return () => {
      gone = true
      editor.current = null
      for (const [type, listener] of listeners) target.removeEventListener(type, listener)
      form?.removeEventListener("submit", submit)
      target.replaceChildren()
    }
  }, [withImages])

  // Trix pose lui-même son élément : ses attributs suivent ici l'erreur du champ.
  useEffect(() => {
    const element = editor.current
    if (!ready || !element) return
    element.className = cx(className ?? (withImages ? cx(FRAME, field.error ? "border-error" : "border-line") : "trix-content"))
    element.setAttribute("aria-labelledby", labelId)
    for (const attribute of ["aria-invalid", "aria-describedby"] as const) {
      const value = field.aria[attribute]
      if (value) element.setAttribute(attribute, value)
      else element.removeAttribute(attribute)
    }
  })

  const title = (
    <label id={labelId} htmlFor={field.id} className={cx("block text-sm font-medium text-ink", field.error && "mb-0")}>
      {label}
    </label>
  )
  return (
    <div className={images ? "space-y-2" : "space-y-1.5"} aria-busy={busy || undefined}>
      <link rel="stylesheet" href={trixSheet} precedence="default" />
      {images ? (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            {title}
            <Button variant="secondary" size="sm" icon="photo" hidden={!ready} onClick={() => picker.current?.click()}>
              {images.button}
            </Button>
          </div>
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            accept={images.accept.join(",")}
            onChange={(event) => {
              const files = [...(event.currentTarget.files ?? [])]
              event.currentTarget.value = ""
              insertFiles(files)
            }}
          />
        </>
      ) : (
        title
      )}
      <TrixValue id={inputId} name={field.name} initial={initial} />
      <div ref={holder} className={images ? undefined : "rounded-ln bg-white"} />
      {images && (
        <>
          <div ref={errorBox} className="space-y-1" role="alert" tabIndex={-1} hidden={problems.length === 0}>
            {problems.map((line, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: deux images peuvent être refusées avec la même phrase
              <p key={index} className="flex items-center gap-1.5 text-sm font-medium text-error">
                <Icon name="exclamation-circle" variant="mini" size="sm" />
                <span>{line}</span>
              </p>
            ))}
          </div>
          <p className="sr-only" aria-live="polite">
            {status}
          </p>
        </>
      )}
      {hint && (
        <p id={`${field.id}_hint`} className="text-sm text-mute">
          {hint}
        </p>
      )}
      {field.error && <FieldError id={`${field.id}_error`}>{field.error}</FieldError>}
    </div>
  )
}

function typingElsewhere(element: TrixEditorElement): boolean {
  const active = document.activeElement
  if (!(active instanceof HTMLElement) || active === document.body || element.contains(active)) return false
  if (element.toolbarElement?.contains(active)) return false
  return active.matches("input, textarea, select") || active.isContentEditable
}

/** Trix reprend le curseur quand une image arrive : la personne qui écrit dans un autre champ y reste. */
function keepOtherFieldsFocus(element: TrixEditorElement): void {
  const manager = element.editorController?.selectionManager
  if (typeof manager?.setLocationRange !== "function" || typeof manager.updateCurrentLocationRange !== "function") return
  const setLocationRange = manager.setLocationRange.bind(manager)
  manager.setLocationRange = (range: TrixRange) => {
    if (manager.lockedLocationRange || range === null || range === undefined || !typingElsewhere(element)) return setLocationRange(range)
    const [start, end] = "index" in range ? [range, range] : range
    if (start?.index === undefined) return
    try {
      manager.updateCurrentLocationRange([start, end ?? start])
    } catch (error) {
      console.warn("position de l'éditeur rendue par Trix", error)
      setLocationRange(range)
    }
  }
}
