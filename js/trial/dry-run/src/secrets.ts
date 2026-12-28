import type { AttributeCipher, Unreadable } from "@lnclass/rails-compat"
import type { ClientBase } from "pg"

export type SecretCounts = {
  total: number
  readable: number
  /** Déchiffré, et de la forme que Rails tire. */
  expected_shape: number
  unreadable: Record<Unreadable, number>
}

/** Entities::Billing::ActivationCode : 12 signes, sans 0, O, 1, I, L. */
const CARD_CODE = /^[A-HJKMNP-Z2-9]{12}$/
/** ROTP::Base32.random : 20 octets. */
const TOTP_SECRET = /^[A-Z2-7]{32}$/

export const checkCards = async (client: ClientBase, cipher: AttributeCipher): Promise<SecretCounts & { same_ciphertext: number }> => {
  const { rows } = await client.query<{ stored: unknown }>("select code as stored from billing_activation_cards")
  const counts = { ...noCounts(rows.length), same_ciphertext: 0 }
  for (const { stored } of rows) {
    const text = check(counts, cipher, CARD_CODE, stored)
    // La recherche d'une carte se fait par égalité du chiffré : Node doit écrire exactement ce que Rails a écrit.
    if (text !== null && cipher.encrypt(text) === stored) counts.same_ciphertext++
  }
  return counts
}

export const checkTotp = async (client: ClientBase, cipher: AttributeCipher): Promise<SecretCounts> => {
  const { rows } = await client.query<{ stored: unknown }>("select secret as stored from totp_credentials")
  const counts = noCounts(rows.length)
  for (const { stored } of rows) check(counts, cipher, TOTP_SECRET, stored)
  return counts
}

const noCounts = (total: number): SecretCounts => ({
  total,
  readable: 0,
  expected_shape: 0,
  unreadable: { format: 0, key: 0, tag: 0, text: 0 },
})

/** Rend le texte clair s'il a la forme attendue, null sinon. */
const check = (counts: SecretCounts, cipher: AttributeCipher, shape: RegExp, stored: unknown): string | null => {
  const opened = cipher.open(stored)
  if (!opened.ok) {
    counts.unreadable[opened.reason]++
    return null
  }
  counts.readable++
  if (!shape.test(opened.text)) return null
  counts.expected_shape++
  return opened.text
}
