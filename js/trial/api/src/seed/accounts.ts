import { ACCOUNTS } from "./content.ts"

export type SeedAccount = { public_id: string; first_name: string; contact: string; pin: string }
export type SeedAccounts = {
  accounts: readonly SeedAccount[]
  /** Donnés par TRIAL_PINS : ils remplacent aussi ceux d'une base déjà remplie. */
  chosen: boolean
}

const PAIR = /^(\+?\d{8,15}):(\d{4})$/

/** TRIAL_PINS=« contact:code,contact:code » : un couple par élève fictif, dans l'ordre, autres que ceux du dépôt. Les erreurs ne recopient jamais la valeur. */
export function accountsFrom(env: Record<string, string | undefined>): SeedAccounts {
  if (!env.TRIAL_PINS) {
    if (env.NODE_ENV === "production") throw new Error("TRIAL_PINS : à fournir en production, les codes du dépôt sont publics.")
    return { accounts: ACCOUNTS, chosen: false }
  }
  const pairs = env.TRIAL_PINS.split(",").map((pair) => PAIR.exec(pair.trim()))
  if (pairs.length !== ACCOUNTS.length) throw new Error(`TRIAL_PINS : ${ACCOUNTS.length} couples attendus.`)
  const published = new Set<string>(ACCOUNTS.flatMap((account) => [account.contact, account.pin]))
  const accounts = ACCOUNTS.map((account, index) => {
    const [, contact, pin] = pairs[index] ?? []
    if (contact === undefined || pin === undefined)
      throw new Error(`TRIAL_PINS, couple ${index + 1} : forme « contact:code », code à 4 chiffres.`)
    if (published.has(pin) || published.has(contact))
      throw new Error(`TRIAL_PINS, couple ${index + 1} : contact ou code public, choisis-en un autre.`)
    return { ...account, contact, pin }
  })
  if (new Set(accounts.map((account) => account.contact)).size < accounts.length) throw new Error("TRIAL_PINS : deux fois le même contact.")
  return { accounts, chosen: true }
}
