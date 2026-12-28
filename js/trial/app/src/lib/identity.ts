// Quel élève est connecté sur ce téléphone. Le jeton, lui, est dans un cookie HttpOnly : ni la page ni la base ne le voient.
import type { Student } from "@lnclass/trial-contract"
import { type Db, phone } from "./db.ts"

/** expired : le serveur a refusé le cookie. L'élève se reconnecte ; ses copies l'attendent. */
export type Identity = Student & { expired: boolean }

type Meta = Pick<Db<"meta">, "get" | "put" | "remove">
const KEY = "student"
const SIGNING_OUT = "signing-out"

export function parseIdentity(value: unknown): Identity | null {
  if (typeof value !== "object" || value === null) return null
  if (!("public_id" in value) || typeof value.public_id !== "string" || value.public_id === "") return null
  if (!("first_name" in value) || typeof value.first_name !== "string") return null
  return { public_id: value.public_id, first_name: value.first_name, expired: "expired" in value && value.expired === true }
}

export const identityStore = (db: Meta = phone) => ({
  read: async (): Promise<Identity | null> => parseIdentity(await db.get("meta", KEY)),
  write: (identity: Identity): Promise<void> => db.put("meta", KEY, identity),
  clear: (): Promise<void> => db.remove("meta", KEY),
  /** Déconnexion faite sans réseau : le cookie est encore bon, il reste à le dire au serveur. */
  readSigningOut: async (): Promise<boolean> => (await db.get("meta", SIGNING_OUT)) === true,
  writeSigningOut: (waiting: boolean): Promise<void> => (waiting ? db.put("meta", SIGNING_OUT, true) : db.remove("meta", SIGNING_OUT)),
})

export type IdentityStore = ReturnType<typeof identityStore>
