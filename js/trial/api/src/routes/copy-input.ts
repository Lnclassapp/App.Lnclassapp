import { z } from "zod"
import type { CopyInput } from "../domain/sync-offline-copy.ts"

const time = z
  .string()
  .max(40)
  .pipe(z.iso.datetime({ offset: true }))
  .transform((value) => new Date(value))

// Champ par champ : une clé de plus (score, provisional_percent, status…) est ignorée, jamais lue.
const Copy = z.object({
  client_copy_id: z.string().regex(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i),
  exercise_public_id: z.string().regex(/^[a-z0-9-]{1,64}$/),
  pack_token: z.string().min(1).max(2000),
  started_at: time,
  submitted_at: time,
  answers: z.record(z.string(), z.unknown()),
})

const Envelope = z.object({ student_public_id: z.string().max(100), copies: z.array(z.record(z.string(), z.unknown())) })

/** Le compte et une liste d'objets, ou null. Chaque copie est jugée seule ensuite : une copie illisible ne bloque pas le lot. */
export function readEnvelope(body: unknown, max: number): z.infer<typeof Envelope> | null {
  const parsed = Envelope.safeParse(body)
  return parsed.success && parsed.data.copies.length <= max ? parsed.data : null
}

export const readCopy = (raw: Record<string, unknown>): CopyInput | null => Copy.safeParse(raw).data ?? null

/** L'identifiant tel que le téléphone l'a envoyé, pour qu'il retrouve sa copie même refusée. */
export const echoId = (raw: Record<string, unknown>): string =>
  typeof raw.client_copy_id === "string" ? raw.client_copy_id.slice(0, 100) : ""
