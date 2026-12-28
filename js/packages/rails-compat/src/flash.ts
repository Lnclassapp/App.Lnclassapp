import { isObject, type Json, own } from "./json.ts"
import { type RailsSession, without } from "./session.ts"

/** Une Map, et non un objet : une clé « constructor » ne rend jamais autre chose qu'un message. */
export type Flash = ReadonlyMap<string, Json>

/** Les messages laissés par la réponse précédente. Vide si le flash est absent ou mal formé. */
export const readFlash = (session: RailsSession): Flash => {
  const stored = own(session, "flash")
  const flashes = isObject(stored) ? own(stored, "flashes") : undefined
  if (!isObject(stored) || !isObject(flashes)) return new Map()
  const discard = own(stored, "discard")
  const dropped = new Set(Array.isArray(discard) ? discard : [])
  return new Map(Object.entries(flashes).filter(([key]) => !dropped.has(key)))
}

/** Un flash ne sert qu'une fois : lu, il quitte la session. Une page qui ne le lit pas le laisse, comme Rails. */
export const takeFlash = (session: RailsSession): { flash: Flash; session: RailsSession } => ({
  flash: readFlash(session),
  session: without(session, "flash"),
})

/** Remplace le flash, pour la prochaine page affichée par Rails ou par Node. */
export const putFlash = (session: RailsSession, messages: Record<string, Json>): RailsSession =>
  Object.keys(messages).length === 0 ? without(session, "flash") : { ...session, flash: { discard: [], flashes: { ...messages } } }
