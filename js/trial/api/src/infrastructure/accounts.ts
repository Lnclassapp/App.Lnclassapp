import { hash, verify } from "@node-rs/bcrypt"
import type { Account } from "../domain/sign-in.ts"
import type { Db } from "./database.ts"

export const PIN_COST = 12
const PIN_MAX = 12
// Empreinte d'une valeur tirée au hasard puis oubliée, au même coût que les vraies.
let decoy: Promise<string> | undefined

export const hashPin = (pin: string): Promise<string> => hash(pin, { cost: PIN_COST })

export function accountRepository(db: Db) {
  decoy ??= hashPin(crypto.randomUUID())
  const unknown = decoy
  return {
    async find(contact: string): Promise<Account | null> {
      const columns = ["public_id", "first_name", "pin_digest"] as const
      return (await db.selectFrom("students").select(columns).where("contact", "=", contact).executeTakeFirst()) ?? null
    },
    async checkPin(pin: string, digest: string | null): Promise<boolean> {
      const readable = digest !== null && pin.length <= PIN_MAX
      const matches = await verify(pin, readable ? digest : await unknown)
      return readable && matches
    },
  }
}

export async function usesPublicPin(db: Db, publicPins: readonly string[]): Promise<boolean> {
  const students = await db.selectFrom("students").select("pin_digest").execute()
  const checks = students.flatMap(({ pin_digest }) => publicPins.map((pin) => verify(pin, pin_digest)))
  return (await Promise.all(checks)).includes(true)
}
