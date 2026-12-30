import { SecretDigest } from "../entities/secret-digest.ts"
import type { SessionRepositoryPort } from "../ports/session-repository-port.ts"

export type SessionOrigin = { readonly ip: string | null; readonly userAgent: string | null }

/** Ouvre une session serveur : la base ne garde que l'empreinte ; token, en clair, part dans le cookie. */
export async function openSession(
  { sessions, digestKey }: { sessions: SessionRepositoryPort; digestKey: string | Uint8Array },
  { userId, origin, now }: { userId: number; origin: SessionOrigin; now: Date },
): Promise<{ id: number; token: string }> {
  const token = SecretDigest.generateToken()
  const tokenDigest = SecretDigest.hmac(token, { key: digestKey })
  const id = await sessions.create({ userId, tokenDigest, ip: origin.ip, userAgent: origin.userAgent, at: now })
  return { id, token }
}
