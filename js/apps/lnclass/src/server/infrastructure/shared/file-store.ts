import { createHash, randomInt } from "node:crypto"
import { afterCommit, db, transaction } from "@lnclass/db"
import { type Config, config } from "#server/config.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { S3Service } from "./s3-service.ts"
import { type ByteRange, DiskService, type StorageService } from "./storage-service.ts"

export { type ByteRange, FileNotFoundError } from "./storage-service.ts"

/** Les modèles qui portent un fichier : le record_type d'Active Storage et sa table. */
const TABLES = {
  "Orm::User": "users",
  "Orm::Message": "messages",
  "Orm::ArticleImage": "article_images",
  "Orm::QuestionImage": "question_images",
  "Orm::ImportReport": "import_reports",
  "Orm::CrmGeneration": "crm_generations",
} as const
export type RecordType = keyof typeof TABLES
/** has_one_attached / has_many_attached : { recordType: "Orm::User", recordId: user.id, name: "photo" } */
export type Slot = { readonly recordType: RecordType; readonly recordId: number; readonly name: string }

export type FileInput = {
  readonly data: Uint8Array
  readonly filename: string
  readonly contentType: string
  /** « identified » s'y ajoute toujours, comme en Rails. { analyzed: true } : l'appelant a déjà contrôlé les octets. */
  readonly metadata?: Readonly<Record<string, unknown>>
  /** true : le type se lit dans les octets, le type annoncé ne sert qu'à défaut (identify: true, l'usage de Rails par défaut). */
  readonly identify?: boolean
}
export type StoredFile = {
  /** L'id du blob : interne, jamais dans une réponse. */
  readonly blobId: number
  readonly key: string
  readonly filename: string
  readonly contentType: string | null
  readonly byteSize: number
}

const KEY_LENGTH = 28
const BASE36 = "0123456789abcdefghijklmnopqrstuvwxyz"
/** SecureRandom.base36(28) : ActiveStorage::Blob.generate_unique_secure_token. */
const newKey = (): string => Array.from({ length: KEY_LENGTH }, () => BASE36[randomInt(36)]).join("")

/** ActiveStorage::Filename#sanitized. (?<!…) : un nom de 100 000 espaces se lit une seule fois. */
export const sanitizedFilename = (name: string): string =>
  name
    .toWellFormed()
    .replace(/^[\0\s]+|(?<![\0\s])[\0\s]+$/g, "")
    .replace(/[\u202E\0%$|:;/<>?*"\t\r\n\\]/g, "-")

/** Les seules signatures qu'un fichier d'import mal nommé peut porter ; Marcel en connaît d'autres. */
const SIGNATURES: readonly (readonly [type: string, start: string])[] = [
  ["image/jpeg", "\xff\xd8\xff"],
  ["image/png", "\x89PNG\r\n\x1a\n"],
  ["image/gif", "GIF8"],
  ["application/pdf", "%PDF-"],
  ["application/zip", "PK\x03\x04"],
  ["application/x-dosexec", "MZ"],
]
const identified = (data: Uint8Array, declared: string): string => {
  const head = Buffer.from(data.subarray(0, 256)).toString("latin1")
  if (/^\s*<(?:!doctype html|html)/i.test(head)) return "text/html"
  return SIGNATURES.find(([, start]) => head.startsWith(start))?.[0] ?? declared
}

const SERVED_AS_BINARY =
  /^(?:text\/(?:html|xml|cache-manifest)|image\/svg\+xml|application\/(?:postscript|x-shockwave-flash|xml|xhtml\+xml|mathml\+xml))$/
const ALLOWED_INLINE = /^(?:image\/(?:webp|avif|png|gif|jpeg|tiff|bmp|vnd\.adobe\.photoshop|vnd\.microsoft\.icon)|application\/pdf)$/
const percent = (text: string, kept: RegExp): string =>
  [...Buffer.from(text)]
    .map((byte) =>
      kept.test(String.fromCharCode(byte)) ? String.fromCharCode(byte) : `%${byte.toString(16).toUpperCase().padStart(2, "0")}`,
    )
    .join("")

/** Blob#service_metadata et ActionDispatch::Http::ContentDisposition : le bucket ne fait jamais ouvrir un fichier risqué. */
export function objectHeaders(contentType: string, filename: string): { contentType: string; contentDisposition: string | null } {
  if (ALLOWED_INLINE.test(contentType)) return { contentType, contentDisposition: null }
  const name = sanitizedFilename(filename)
  const ascii = name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\P{ASCII}/gu, "?")
  return {
    contentType: SERVED_AS_BINARY.test(contentType) ? "application/octet-stream" : contentType,
    contentDisposition: `attachment; filename="${percent(ascii, /[ A-Za-z0-9!#$+.^_`|~-]/)}"; filename*=UTF-8''${percent(name, /[A-Za-z0-9!#$&+.^_`|~-]/)}`,
  }
}

let opened: { storage: Config["storage"]; service: StorageService } | null = null
function service(): StorageService {
  const { storage } = config()
  if (opened?.storage !== storage) opened = { storage, service: storage.bucket ? new S3Service(storage.bucket) : new DiskService(storage) }
  return opened.service
}

const COLUMNS = [
  "blob.id as blobId",
  "blob.key",
  "blob.filename",
  "blob.content_type as contentType",
  "blob.byte_size as byteSize",
] as const
const attached = ({ recordType, recordId, name }: Slot) =>
  db()
    .selectFrom("active_storage_attachments as attachment")
    .innerJoin("active_storage_blobs as blob", "blob.id", "attachment.blob_id")
    .where("attachment.record_type", "=", recordType)
    .where("attachment.record_id", "=", recordId)
    .where("attachment.name", "=", name)
    .orderBy("attachment.id")
    .select([...COLUMNS, "attachment.id as attachmentId"])

type Row = { blobId: number; key: string; filename: string; contentType: string | null; byteSize: number | string | bigint }
const toFile = ({ blobId, key, filename, contentType, byteSize }: Row): StoredFile => ({
  blobId,
  key,
  filename: sanitizedFilename(filename),
  contentType,
  byteSize: Number(byteSize),
})

const checksumOf = (data: Uint8Array): string => createHash("md5").update(data).digest("base64")
const contentTypeOf = ({ data, contentType, identify = false }: FileInput): string =>
  identify ? identified(data, contentType) : contentType

async function insertBlob(input: FileInput): Promise<StoredFile> {
  const row = await db()
    .insertInto("active_storage_blobs")
    .values({
      key: newKey(),
      filename: input.filename,
      content_type: contentTypeOf(input),
      metadata: JSON.stringify({ ...input.metadata, identified: true }),
      service_name: config().storage.service,
      byte_size: input.data.byteLength,
      checksum: checksumOf(input.data),
      created_at: new Date(),
    })
    .returning(["id as blobId", "key", "filename", "content_type as contentType", "byte_size as byteSize"])
    .executeTakeFirstOrThrow()
  return toFile(row)
}

const upload = (file: StoredFile, input: FileInput): Promise<void> =>
  service().upload(file.key, input.data, { checksum: checksumOf(input.data), ...objectHeaders(file.contentType ?? "", file.filename) })

const linkBlob = ({ recordType, recordId, name }: Slot, blobId: number) =>
  db()
    .insertInto("active_storage_attachments")
    .values({ record_type: recordType, record_id: recordId, name, blob_id: blobId, created_at: new Date() })
    .execute()

/** belongs_to :record, touch: true. Lève si la ligne n'existe pas. */
const touch = ({ recordType, recordId }: Slot) =>
  db()
    .updateTable(TABLES[recordType])
    .set({ updated_at: new Date() })
    .where("id", "=", recordId)
    .returning("id")
    .executeTakeFirstOrThrow(() => new Error(`${recordType} introuvable`))

const unlink = (attachmentIds: readonly number[]) =>
  attachmentIds.length === 0 ? null : db().deleteFrom("active_storage_attachments").where("id", "in", attachmentIds).execute()

/** Blob#purge : la ligne puis le fichier. Un blob encore attaché ailleurs reste (clé étrangère). */
async function purgeBlob({ blobId, key }: Pick<StoredFile, "blobId" | "key">): Promise<void> {
  const { numDeletedRows } = await db()
    .deleteFrom("active_storage_blobs as blob")
    .where("blob.id", "=", blobId)
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom("active_storage_attachments")
            .select("active_storage_attachments.id")
            .whereRef("active_storage_attachments.blob_id", "=", "blob.id"),
        ),
      ),
    )
    .executeTakeFirst()
  if (numDeletedRows > 0n) await service().delete(key)
}

/** purge_later : après la validation. Un échec est signalé ; la purge des fichiers sans attache le reprendra, ou un orphelin reste au bucket. */
const purgeLater = (files: readonly Pick<StoredFile, "blobId" | "key">[]): Promise<void> =>
  afterCommit(async () => {
    for (const file of files) {
      try {
        await purgeBlob(file)
      } catch (error) {
        errorReporter.report(error, { handled: true, severity: "error", source: "storage.purge" })
      }
    }
  })

async function replace(slot: Slot, keep: () => Promise<{ blobId: number; done?: () => Promise<void> }>): Promise<void> {
  await transaction(async () => {
    const before = await attached(slot).execute()
    const { blobId, done } = await keep()
    await unlink(before.map((row) => row.attachmentId))
    await linkBlob(slot, blobId)
    await touch(slot)
    if (done) await afterCommit(done)
    await purgeLater(before)
  })
}

const readStream = async (stream: ReadableStream<Uint8Array>): Promise<Uint8Array> =>
  new Uint8Array(await new Response(stream as ReadableStream<Uint8Array<ArrayBuffer>>).arrayBuffer())

/** Active Storage : mêmes tables, mêmes clés, même rangement. Les droits et l'existence de la ligne porteuse restent à l'appelant. */
export const fileStore = {
  /** has_one_attached : record.file.attach(…). Remplace le fichier précédent ; l'envoi part après la validation de la transaction. */
  attach: ({ recordType, recordId, name, ...input }: Slot & FileInput): Promise<void> =>
    replace({ recordType, recordId, name }, async () => {
      const file = await insertBlob(input)
      return { blobId: file.blobId, done: () => upload(file, input) }
    }),

  /** record.file.attach(blob), pour un fichier déjà envoyé (createAndUpload). */
  attachBlob: (slot: Slot, file: StoredFile): Promise<void> => replace(slot, () => Promise.resolve(file)),

  /** has_many_attached : record.files.attach([…]). Ajoute, dans l'ordre. */
  append: ({ files, ...slot }: Slot & { files: readonly FileInput[] }): Promise<void> =>
    transaction(async () => {
      for (const input of files) {
        const file = await insertBlob(input)
        await linkBlob(slot, file.blobId)
        await afterCommit(() => upload(file, input))
      }
      await touch(slot)
    }),

  /** Blob.create_and_upload! : la ligne, puis le fichier, tout de suite. */
  async createAndUpload(input: FileInput): Promise<StoredFile> {
    const file = await insertBlob(input)
    await upload(file, input)
    return file
  },

  /** attached? et ses attributs, sans lire le fichier. */
  async find(slot: Slot): Promise<StoredFile | null> {
    const row = await attached(slot).executeTakeFirst()
    return row ? toFile(row) : null
  },
  async list(slot: Slot): Promise<StoredFile[]> {
    return (await attached(slot).execute()).map(toFile)
  },

  /** Le fichier attaché et ses octets ; null si rien n'est attaché. Lève FileNotFoundError si le fichier manque. */
  async read(slot: Slot): Promise<(StoredFile & { data: Uint8Array }) | null> {
    const file = await fileStore.find(slot)
    return file && { ...file, data: await fileStore.download(file) }
  },

  /** blob.download, ou download_chunk avec un intervalle. */
  download: async ({ key }: Pick<StoredFile, "key">, range?: ByteRange): Promise<Uint8Array> =>
    readStream(await service().stream(key, range)),
  /** Le même, sans tout garder en mémoire : new Response(await fileStore.stream(file, range)). */
  stream: ({ key }: Pick<StoredFile, "key">, range?: ByteRange): Promise<ReadableStream<Uint8Array>> => service().stream(key, range),

  /** record.file.purge : tout de suite, fichier compris. → false si rien n'était attaché */
  async purge(slot: Slot): Promise<boolean> {
    const files = await transaction(async () => {
      const rows = await attached(slot).execute()
      if (rows.length === 0) return rows
      await unlink(rows.map((row) => row.attachmentId))
      await touch(slot)
      return rows
    })
    for (const file of files) await purgeBlob(file)
    return files.length > 0
  },

  /** La ligne porteuse va être détruite (dependent: :purge_later) : à appeler dans sa transaction, avant son DELETE. */
  detach: (slot: Slot): Promise<void> =>
    transaction(async () => {
      const rows = await attached(slot).execute()
      await unlink(rows.map((row) => row.attachmentId))
      await purgeLater(rows)
    }),

  /** blob.purge si le blob existe encore. */
  purgeFile: (file: StoredFile): Promise<void> => purgeBlob(file),

  /** Blob.unattached.where(created_at: ...before), effacés un par un. → nombre */
  async purgeUnattached({ before }: { before: Date }): Promise<number> {
    const rows = await db()
      .selectFrom("active_storage_blobs as blob")
      .leftJoin("active_storage_attachments as attachment", "attachment.blob_id", "blob.id")
      .where("attachment.id", "is", null)
      .where("blob.created_at", "<", before)
      .orderBy("blob.id")
      .select(["blob.id as blobId", "blob.key"])
      .execute()
    await purgeLater(rows)
    return rows.length
  },
}
