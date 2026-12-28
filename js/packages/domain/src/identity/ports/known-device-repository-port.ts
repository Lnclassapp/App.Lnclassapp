import type { KnownDevice } from "../entities/known-device.ts"

/** Appareils reconnus : comptes retenus par le haché du jeton d'appareil, 3 au plus, 90 jours. */
export interface KnownDeviceRepositoryPort {
  /**
   * Rattache le compte (ou renouvelle son lastUsedAt) et supprime, au-delà de KnownDevice.MAX_ACCOUNTS, le plus ancien.
   * previousDigest : le haché de l'ancien jeton ; s'il désigne un appareil, sa ligne et ses comptes sont conservés et
   * seul son haché devient tokenDigest ; sinon (null ou inconnu) l'appareil est créé.
   */
  remember(input: { tokenDigest: string; userId: number; at: Date; previousDigest?: string | null }): Promise<boolean>
  /**
   * Comptes inutilisés depuis RETENTION et comptes anonymisés ignorés, lastUsedAt décroissant.
   * → null si l'appareil est inconnu ou n'a plus de compte valide
   */
  findByTokenDigest(input: { tokenDigest: string; at: Date }): Promise<KnownDevice | null>
  /** Le numéro d'un compte valide de CET appareil, pour l'authentification, jamais pour l'affichage. */
  contactFor(input: { tokenDigest: string; publicId: string; at: Date }): Promise<string | null>
  /** Retire le compte de cet appareil seulement ; l'appareil disparaît avec son dernier compte. → comptes restants */
  forget(input: { tokenDigest: string; publicId: string }): Promise<number>
  /** Toutes les lignes du compte, sur tous les appareils (changement de code, de numéro, récupération). → lignes supprimées */
  revokeAllFor(input: { userId: number }): Promise<number>
  /** Supprime les comptes inutilisés depuis RETENTION, puis les appareils laissés vides. → comptes supprimés */
  purgeExpired(input: { at: Date }): Promise<number>
}
