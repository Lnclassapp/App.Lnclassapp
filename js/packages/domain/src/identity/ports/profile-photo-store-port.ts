export type StoredPhoto = { readonly contentType: string; readonly data: Uint8Array }

/** Stockage de la photo de profil, une au plus par compte (ADR-0047, 0060). */
export interface ProfilePhotoStorePort {
  /** Remplace la photo existante, dont le fichier est effacé. data : octets déjà vérifiés. → true */
  attach(input: { userId: number; data: Uint8Array; contentType: string }): Promise<boolean>
  isAttached(input: { userId: number }): Promise<boolean>
  /** Efface le fichier du stockage, pas seulement le lien. → true si une photo a été retirée */
  remove(input: { userId: number }): Promise<boolean>
  read(input: { userId: number }): Promise<StoredPhoto | null>
}
