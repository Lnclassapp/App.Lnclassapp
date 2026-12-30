import { REQUEST_HEADER } from "./api.ts"

const QUALITY = 0.82
const SQUEEZED_QUALITIES = [QUALITY, 0.7, 0.55]

export type ImageLimits = { accept: readonly string[]; maxSide: number; maxBytes: number }
export type UploadedImage = { public_id: string; sgid: string; url: string; width: number; height: number }

/** Une image refusée : une raison à traduire (`format`, `too_many`…) ou la phrase du serveur. */
export class Refusal extends Error {
  readonly reason: string
  readonly detail: string
  constructor(reason: string, detail = "") {
    super(reason)
    this.reason = reason
    this.detail = detail
  }
}
class EmptyImage extends Error {}

/** L'image prête à partir : réduite et recompressée ; refusée si son format, son nombre ou son poids dépassent. */
export async function prepareImage(
  file: File,
  { accept, maxSide, maxBytes, full = false, squeeze = false }: ImageLimits & { full?: boolean; squeeze?: boolean },
): Promise<File> {
  if (!accept.includes(file.type)) throw new Refusal("format")
  if (full) throw new Refusal("too_many")
  const ready = await shrinkImage(file, { maxSide, maxBytes, qualities: squeeze ? SQUEEZED_QUALITIES : [QUALITY] }).catch(
    (error: unknown) => {
      // Une image vide part telle quelle : le serveur la refuse avec sa phrase.
      if (error instanceof EmptyImage) return file
      throw error
    },
  )
  if (ready.size > maxBytes) throw new Refusal("too_heavy")
  return ready
}

/** Une image que le navigateur ne sait pas lire est rendue telle quelle. */
export async function shrinkImage(
  file: File,
  {
    maxSide,
    maxBytes = Number.POSITIVE_INFINITY,
    qualities = [QUALITY],
  }: { maxSide: number; maxBytes?: number; qualities?: readonly number[] },
): Promise<File> {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    const decoded = await image.decode().then(
      () => true,
      () => false,
    )
    if (!decoded) return file
    if (!image.naturalWidth || !image.naturalHeight) throw new EmptyImage()
    const canvas = draw(image, maxSide)
    let encoded = file
    for (const quality of qualities) {
      encoded = await encode(canvas, file.name, quality)
      if (encoded.size <= maxBytes) break
    }
    return encoded
  } finally {
    URL.revokeObjectURL(url)
  }
}

const STATUS_REASONS: Readonly<Record<number, string>> = { 401: "expired", 403: "forbidden" }

type UploadOptions = { url: string; field?: string; timeout?: number; onProgress?: (percent: number) => void }

/** Envoie l'image à une adresse de Rails (sans `/api`) ; XMLHttpRequest est seul à dire où en est l'envoi. */
export function uploadImage(
  file: File,
  { url, field = "article_image[file]", timeout = 60_000, onProgress }: UploadOptions,
): Promise<UploadedImage> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open("POST", `/api${url}`)
    request.timeout = timeout
    request.responseType = "json"
    request.setRequestHeader("Accept", "application/json")
    request.setRequestHeader(REQUEST_HEADER, "1")
    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100))
    })
    request.addEventListener("load", () => {
      const { status, response } = request
      if (status === 201) resolve(response as UploadedImage)
      else if ((status === 422 || status === 429) && response?.error) reject(new Refusal("server", String(response.error)))
      else reject(new Refusal(STATUS_REASONS[status] ?? "failed"))
    })
    for (const type of ["error", "timeout", "abort"]) request.addEventListener(type, () => reject(new Refusal("failed")))
    const data = new FormData()
    data.append(field, file)
    request.send(data)
  })
}

function draw(image: HTMLImageElement, maxSide: number): HTMLCanvasElement {
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight))
  const width = Math.max(1, Math.round(image.naturalWidth * scale))
  const height = Math.max(1, Math.round(image.naturalHeight * scale))
  const canvas = Object.assign(document.createElement("canvas"), { width, height })
  const context = canvas.getContext("2d", { willReadFrequently: true })
  if (!context) throw new Refusal("failed")
  context.drawImage(image, 0, 0, width, height)
  if (!isVisible(context.getImageData(0, 0, width, height).data)) throw new EmptyImage()
  // Un fond blanc sous les parties transparentes : en JPEG elles deviendraient noires.
  context.globalCompositeOperation = "destination-over"
  context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--color-white")
  context.fillRect(0, 0, width, height)
  return canvas
}

/** Vrai si un pixel au moins n'est pas transparent. */
function isVisible(pixels: Uint8ClampedArray): boolean {
  for (let alpha = 3; alpha < pixels.length; alpha += 4) if (pixels[alpha]) return true
  return false
}

async function encode(canvas: HTMLCanvasElement, name: string, quality: number): Promise<File> {
  const base = name.replace(/\.[^.]*$/, "") || "image"
  const webp = await toBlob(canvas, "image/webp", quality)
  if (webp.type === "image/webp") return new File([webp], `${base}.webp`, { type: webp.type })
  // Safari ancien n'écrit pas le WebP.
  return new File([await toBlob(canvas, "image/jpeg", quality)], `${base}.jpg`, { type: "image/jpeg" })
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> =>
  new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Refusal("failed"))), type, quality))
