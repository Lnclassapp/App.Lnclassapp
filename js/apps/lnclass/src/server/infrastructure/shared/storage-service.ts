import { createReadStream } from "node:fs"
import { access, mkdir, rm, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { Readable } from "node:stream"

/** Les octets de first à last, tous deux compris. */
export type ByteRange = { readonly first: number; readonly last: number }
export type ObjectHeaders = { readonly checksum: string; readonly contentType: string | null; readonly contentDisposition: string | null }

/** ActiveStorage::FileNotFoundError : la ligne existe, pas le fichier. */
export class FileNotFoundError extends Error {
  override readonly name = "FileNotFoundError"
}

/** Un service de config/storage.yml. Les clés viennent d'Active Storage : Rails et Node lisent les mêmes fichiers. */
export interface StorageService {
  upload(key: string, data: Uint8Array, headers: ObjectHeaders): Promise<void>
  /** Lève FileNotFoundError si le fichier manque. */
  stream(key: string, range?: ByteRange): Promise<ReadableStream<Uint8Array>>
  exists(key: string): Promise<boolean>
  /** Un fichier déjà absent n'est pas une erreur. */
  delete(key: string): Promise<void>
}

const isMissing = (error: unknown): boolean => error instanceof Error && "code" in error && error.code === "ENOENT"

/** service: Disk, même rangement que Rails : racine/ab/cd/abcd… */
export class DiskService implements StorageService {
  readonly #root: string
  constructor({ root }: { root: string }) {
    this.#root = root
  }

  pathFor(key: string): string {
    if (!/^[\w-]{4,}$/.test(key)) throw new Error("clé de fichier invalide")
    return join(this.#root, key.slice(0, 2), key.slice(2, 4), key)
  }

  async upload(key: string, data: Uint8Array): Promise<void> {
    const path = this.pathFor(key)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, data)
  }

  async stream(key: string, range?: ByteRange): Promise<ReadableStream<Uint8Array>> {
    if (!(await this.exists(key))) throw new FileNotFoundError(key)
    const file = createReadStream(this.pathFor(key), range && { start: range.first, end: range.last })
    return Readable.toWeb(file) as ReadableStream<Uint8Array>
  }

  async exists(key: string): Promise<boolean> {
    try {
      await access(this.pathFor(key))
      return true
    } catch (error) {
      if (isMissing(error)) return false
      throw error
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true })
  }
}
