// Les comptes que le porteur peut ouvrir. Leurs codes sont tirés sur le serveur, montrés une fois, et seule leur empreinte est gardée.
// Tous les autres comptes fictifs restent fermés : personne n'a leur code. Un compte de l'équipe passe en plus par le double facteur :
// sans appareil enregistré, l'application l'oblige à en ajouter un juste après le code, avant tout autre écran.
import { randomInt } from "node:crypto"
import type pg from "pg"
import { digestPin } from "#server/infrastructure/identity/repositories/pin-digest.ts"

export type Access = { readonly role: string; readonly name: string; readonly contact: string; readonly pin: string }

/** L'identifiant du compte dans reference/, et ce qu'il montre. */
export const OPENED = [
  { id: 18, role: "Élève 3e (compte complet)" },
  { id: 22, role: "Élève Tle D (salle de révision)" },
  { id: 19, role: "Élève 3e (débute)" },
  { id: 20, role: "Élève sans classe" },
  { id: 11, role: "Enseignant (compte complet)" },
  { id: 13, role: "Enseignant (deux écoles)" },
  { id: 15, role: "Enseignant nouveau" },
  { id: 5, role: "École : chef" },
  { id: 6, role: "École : adjoint" },
  { id: 7, role: "École : éducateur" },
  { id: 8, role: "École : secrétariat" },
  { id: 1, role: "Équipe : administration" },
  { id: 2, role: "Équipe : contenus" },
  { id: 3, role: "Équipe : terrain" },
] as const

/** 1111, 1234, 9876… et le code commun de la référence se devinent. */
export const isGuessable = (pin: string): boolean => {
  if (pin === "2468") return true
  const steps = new Set([...pin].slice(1).map((digit, index) => Number(digit) - Number(pin[index])))
  return steps.size === 1 && [-1, 0, 1].includes([...steps][0] ?? 0)
}

/** Des codes tous différents, à quatre chiffres comme l'application les veut. */
export function drawPins(count: number): string[] {
  const pins = new Set<string>()
  while (pins.size < count) {
    const pin = String(randomInt(10_000)).padStart(4, "0")
    if (!isGuessable(pin)) pins.add(pin)
  }
  return [...pins]
}

/** Un compte supprimé à l'écran depuis la préparation est passé. À appeler dans une transaction. */
export async function openAccounts(client: pg.ClientBase): Promise<Access[]> {
  const { rows } = await client.query<{ id: string; name: string; contact: string }>(
    `SELECT id::text, first_name || ' ' || last_name AS name, contact FROM public.users
     WHERE id = ANY($1::bigint[]) AND contact IS NOT NULL AND anonymized_at IS NULL FOR UPDATE`,
    [OPENED.map(({ id }) => id)],
  )
  const pins = drawPins(OPENED.length)
  const accesses: Access[] = []
  for (const [index, { id, role }] of OPENED.entries()) {
    const user = rows.find((row) => row.id === String(id))
    const pin = pins[index]
    if (!user || !pin) continue
    await client.query("UPDATE public.users SET pin_digest = $2 WHERE id = $1", [id, await digestPin(pin)])
    accesses.push({ role, name: user.name, contact: user.contact, pin })
  }
  return accesses
}

/** Nouveaux codes : ce que l'ancien code avait ouvert se ferme, verrous et doubles facteurs compris. */
export async function renewAccounts(client: pg.ClientBase): Promise<Access[]> {
  const accesses = await openAccounts(client)
  const ids = [OPENED.map(({ id }) => id)]
  const contacts = [accesses.map(({ contact }) => contact)]
  await client.query("DELETE FROM public.push_subscriptions WHERE user_id = ANY($1::bigint[])", ids)
  await client.query("DELETE FROM public.sessions WHERE user_id = ANY($1::bigint[])", ids)
  await client.query("DELETE FROM public.known_device_accounts WHERE user_id = ANY($1::bigint[])", ids)
  await client.query("DELETE FROM public.pin_recovery_codes WHERE user_id = ANY($1::bigint[])", ids)
  await client.query("DELETE FROM public.backup_codes WHERE user_id = ANY($1::bigint[])", ids)
  await client.query("DELETE FROM public.totp_credentials WHERE user_id = ANY($1::bigint[])", ids)
  await client.query("DELETE FROM public.login_attempts WHERE NOT succeeded AND contact = ANY($1::text[])", contacts)
  return accesses
}

export function accessTable(accesses: readonly Access[]): string {
  const rows = [{ role: "RÔLE", name: "PERSONNE FICTIVE", contact: "CONTACT", pin: "CODE" }, ...accesses]
  const width = (key: "role" | "name" | "contact"): number => Math.max(...rows.map((row) => row[key].length))
  return rows
    .map(
      (row) => `${row.role.padEnd(width("role"))}  ${row.name.padEnd(width("name"))}  ${row.contact.padEnd(width("contact"))}  ${row.pin}`,
    )
    .join("\n")
}
