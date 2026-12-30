import { createHash } from "node:crypto"
import { type ErrorEntry, Errors } from "../../shared/errors.ts"
import { type ImportDefinition, ImportKind } from "../entities/import-kind.ts"

const MEGABYTE = 1024 * 1024
const MAX_MEGABYTES = ImportKind.MAX_BYTES / MEGABYTE

const sha256 = (content: Uint8Array | string): string => createHash("sha256").update(content).digest("hex")
const totalSize = (files: readonly Upload[]): number => files.reduce((sum, file) => sum + file.byteSize, 0)

/** Un fichier téléversé, avec ses octets. */
export class Upload {
  readonly content: Uint8Array
  readonly filename: string

  constructor({ content, filename }: { content: Uint8Array; filename: string }) {
    this.content = content
    this.filename = filename
  }

  get byteSize(): number {
    return this.content.byteLength
  }

  get checksumSha256(): string {
    return sha256(this.content)
  }
}

/** Forme d'un envoi d'import : type connu, un à N fichiers JSON dans les plafonds du type, empreinte. */
export class ImportUploadInput {
  static readonly modelKey = "dtos/catalog/import_upload_input"
  static readonly MAX_MEGABYTES = MAX_MEGABYTES

  readonly kind: string | null
  readonly files: readonly Upload[]
  readonly errors = new Errors()
  #checksum: string | null = null

  constructor(attributes: { kind?: string | null | undefined; files?: Upload | readonly Upload[] | null | undefined } = {}) {
    const { files = null } = attributes
    this.kind = attributes.kind ?? null
    this.files = files === null ? [] : files instanceof Upload ? [files] : files

    if (!ImportKind.isValid(this.kind)) this.errors.add("kind", "inclusion")
    const refusal = refusalOf(this.kind, this.files)
    if (refusal !== null) this.errors.add("files", refusal)
  }

  get isValid(): boolean {
    return this.errors.empty
  }

  get byteSize(): number {
    return totalSize(this.files)
  }

  /** Un fichier : son empreinte. Plusieurs : l'empreinte de leurs empreintes, dans l'ordre d'envoi (ADR-0068). */
  get checksumSha256(): string {
    if (this.#checksum === null) {
      const checksums = this.files.map((file) => file.checksumSha256)
      const [first] = checksums
      this.#checksum = checksums.length === 1 && first !== undefined ? first : sha256(checksums.join("\n"))
    }
    return this.#checksum
  }
}

/** Un seul refus à la fois, du plus simple à corriger au plus global. */
const refusalOf = (kind: string | null, files: readonly Upload[]): ErrorEntry | null => {
  if (files.length === 0) return "blank"
  if (!ImportKind.isValid(kind)) return null

  const definition = ImportKind.fetch(kind)
  if (files.length > definition.maxFiles) return { code: "too_many", count: definition.maxFiles, value: files.length }
  return fileRefusal(files) ?? totalRefusal(files, definition)
}

const fileRefusal = (files: readonly Upload[]): ErrorEntry | null => {
  const notJson = files.find(({ filename }) => !/\.json$/i.test(filename))
  if (notJson) return { code: "not_json", filename: notJson.filename }
  const tooLarge = files.find(({ byteSize }) => byteSize > ImportKind.MAX_BYTES)
  return tooLarge ? { code: "too_large", filename: tooLarge.filename, count: MAX_MEGABYTES } : null
}

const totalRefusal = (files: readonly Upload[], { maxTotalBytes }: ImportDefinition): ErrorEntry | null => {
  const total = totalSize(files)
  if (total <= maxTotalBytes) return null
  return { code: "total_too_large", count: maxTotalBytes / MEGABYTE, value: (total / MEGABYTE).toFixed(1).replace(".", ",") }
}
