import { type FormEvent, useCallback, useEffect, useRef, useState } from "react"

const MAX_SIDE = 512
const QUALITY = 0.8

/** L'image se décode, mais en rien : 0 × 0, ou aucun pixel visible. */
class EmptyImage extends Error {}

/**
 * `photo-picker` : la photo choisie est recadrée en carré, allégée et montrée avant l'envoi. Une image vide est refusée ici ;
 * une image que le navigateur ne sait pas lire part telle quelle, et le serveur l'explique.
 */
export function usePhotoPicker({ unreadableMessage }: { unreadableMessage: string }) {
  const input = useRef<HTMLInputElement>(null)
  const cropping = useRef<Promise<void> | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [unreadable, setUnreadable] = useState(false)
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])

  // La bulle du navigateur reprend notre message au lieu d'en afficher un second (« Veuillez sélectionner un fichier »).
  const showUnreadable = useCallback(
    (shown: boolean) => {
      setUnreadable(shown)
      input.current?.setCustomValidity(shown ? unreadableMessage : "")
    },
    [unreadableMessage],
  )

  const crop = async (field: HTMLInputElement, file: File) => {
    try {
      const photo = await cropPhoto(file)
      const files = new DataTransfer()
      files.items.add(photo)
      field.files = files.files
      setPreview(URL.createObjectURL(photo))
    } catch (error) {
      if (!(error instanceof EmptyImage)) return
      field.value = ""
      setPreview(null)
      showUnreadable(true)
    }
  }

  const onChange = () => {
    const field = input.current
    const file = field?.files?.[0]
    if (!field || !file) return
    const { form } = field
    // ActionForm tient `aria-busy` pendant l'envoi seulement : le recadrage le pose lui-même.
    form?.setAttribute("aria-busy", "true")
    showUnreadable(false)
    cropping.current = crop(field, file).finally(() => {
      cropping.current = null
      form?.removeAttribute("aria-busy")
    })
  }

  /** Un envoi pendant le recadrage attend sa fin, puis repart avec la photo allégée. */
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (!cropping.current) return
    event.preventDefault()
    const form = event.currentTarget
    const { submitter } = event.nativeEvent as SubmitEvent
    void cropping.current.finally(() => form.requestSubmit(submitter))
  }

  /** Après un refus du serveur, la fenêtre revient à la photo actuelle et le champ se vide. */
  const reset = () => {
    if (input.current) input.current.value = ""
    setPreview(null)
  }
  return { input, preview, unreadable, onChange, onSubmit, reset }
}

async function cropPhoto(file: File): Promise<File> {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    if (!image.naturalWidth || !image.naturalHeight) throw new EmptyImage()
    return await encode(square(image))
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Carré centré, jamais agrandi ; le dessin ne recopie ni l'Exif ni la position GPS. */
function square(image: HTMLImageElement): HTMLCanvasElement {
  const { naturalWidth: width, naturalHeight: height } = image
  const side = Math.min(width, height)
  const size = Math.min(MAX_SIDE, side)
  const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size })
  const context = canvas.getContext("2d", { willReadFrequently: true })
  if (!context) throw new Error("canvas 2d")
  context.drawImage(image, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size)
  if (!isVisible(context.getImageData(0, 0, size, size).data)) throw new EmptyImage()
  // Un fond blanc sous les parties transparentes : en JPEG elles deviendraient noires.
  context.globalCompositeOperation = "destination-over"
  context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--color-white")
  context.fillRect(0, 0, size, size)
  return canvas
}

/** Au moins un pixel non transparent : sinon, on enverrait un carré blanc. */
function isVisible(pixels: Uint8ClampedArray): boolean {
  for (let alpha = 3; alpha < pixels.length; alpha += 4) if (pixels[alpha]) return true
  return false
}

/** WebP d'abord ; un navigateur qui ne sait pas l'écrire rend un PNG : la photo passe alors en JPEG. */
async function encode(canvas: HTMLCanvasElement): Promise<File> {
  const webp = await toBlob(canvas, "image/webp")
  if (webp.type === "image/webp") return new File([webp], "photo.webp", { type: webp.type })
  return new File([await toBlob(canvas, "image/jpeg")], "photo.jpg", { type: "image/jpeg" })
}

const toBlob = (canvas: HTMLCanvasElement, type: string): Promise<Blob> =>
  new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error(type))), type, QUALITY))
