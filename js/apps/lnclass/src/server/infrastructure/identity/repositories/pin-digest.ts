import { hash, verify } from "@node-rs/bcrypt"

/** has_secure_password de Rails : version 2a, coût 12. Rails relit ce que Node écrit. */
const RAILS_BCRYPT = { cost: 12, version: "2a" } as const

export const digestPin = (pin: string): Promise<string> => {
  if (pin === "") throw new RangeError("PIN vide")
  return hash(pin, RAILS_BCRYPT)
}

export const pinMatches = (pin: string, digest: string): Promise<boolean> => verify(pin, digest)
