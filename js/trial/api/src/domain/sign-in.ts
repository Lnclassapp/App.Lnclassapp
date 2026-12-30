import type { Student } from "@lnclass/trial-contract"
import type { AttemptLimiter, Clock } from "./ports.ts"

export type Account = Student & { pin_digest: string }
export type SignInDeps = {
  limiter: AttemptLimiter
  findAccount(contact: string): Promise<Account | null>
  /** Vérifie toujours une empreinte, même sans compte : la durée ne dit pas si le numéro existe. */
  checkPin(pin: string, digest: string | null): Promise<boolean>
  openSession(studentId: string, now: Date): Promise<string>
  clock: Clock
}
export type SignInResult = { state: "signed_in"; token: string; student: Student } | { state: "invalid" } | { state: "rate_limited" }

export const ATTEMPT_WINDOW_MS = 15 * 60 * 1000
export const ATTEMPTS_PER_CONTACT = 5
// Un code n'a que 4 chiffres : sans ce second plafond, 480 essais par jour le trouveraient en deux semaines.
export const DAY_WINDOW_MS = 24 * 3600 * 1000
export const DAILY_ATTEMPTS_PER_CONTACT = 20
// Large : une classe entière peut sortir par la même adresse (opérateur mobile, partage de connexion).
export const ATTEMPTS_PER_IP = 30

export async function signIn(deps: SignInDeps, input: { contact: string; pin: string; ip: string }): Promise<SignInResult> {
  const now = deps.clock()
  const contact = input.contact.replace(/[^\d+]/g, "")
  const contactKey = `contact:${contact}`
  const dayKey = `contact-day:${contact}`
  const ipKey = `ip:${input.ip}`

  // L'adresse d'abord : une adresse bloquée ne peut plus bloquer le numéro d'un autre.
  if (!(await deps.limiter.hit(ipKey, ATTEMPTS_PER_IP, ATTEMPT_WINDOW_MS, now))) return { state: "rate_limited" }
  if (!(await deps.limiter.hit(contactKey, ATTEMPTS_PER_CONTACT, ATTEMPT_WINDOW_MS, now))) return { state: "rate_limited" }
  if (!(await deps.limiter.hit(dayKey, DAILY_ATTEMPTS_PER_CONTACT, DAY_WINDOW_MS, now))) return { state: "rate_limited" }

  const account = await deps.findAccount(contact)
  const pinIsRight = await deps.checkPin(input.pin, account?.pin_digest ?? null)
  if (account === null || !pinIsRight) return { state: "invalid" }

  await deps.limiter.forget(contactKey)
  await deps.limiter.forget(dayKey)
  await deps.limiter.giveBack(ipKey)
  const student = { public_id: account.public_id, first_name: account.first_name }
  return { state: "signed_in", token: await deps.openSession(account.public_id, now), student }
}
