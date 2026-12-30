export type AttachmentKind = "image" | "audio"

/** end : inclus, null jusqu'à la fin. start négatif : les derniers octets (-500), comme byteslice en Ruby. */
export type ByteRange = { readonly start: number; readonly end: number | null }

/** range : la plage servie, bornée au fichier (end inclus), null quand il est lu en entier ; byteSize : la taille du fichier. */
export type StoredFile = {
  readonly contentType: string
  readonly data: Uint8Array
  readonly byteSize: number
  readonly range: ByteRange | null
}

/** Un fichier de chaque kind au plus par annonce ; les octets arrivent déjà vérifiés par le domaine. */
export interface AttachmentStorePort {
  /** Remplace le fichier existant de ce kind, dont le fichier est effacé. */
  attach(input: { messageId: number; kind: AttachmentKind; io: Uint8Array; contentType: string; filename: string }): Promise<true>
  /** Efface le fichier du stockage, pas seulement le lien. → false s'il n'y en avait pas. */
  remove(input: { messageId: number; kind: AttachmentKind }): Promise<boolean>
  isAttached(input: { messageId: number; kind: AttachmentKind }): Promise<boolean>
  /** Une fin au-delà du fichier s'arrête à son dernier octet ; une plage hors du fichier est ignorée (lecture entière, range null). */
  read(input: { messageId: number; kind: AttachmentKind; range?: ByteRange | null }): Promise<StoredFile | null>
}
