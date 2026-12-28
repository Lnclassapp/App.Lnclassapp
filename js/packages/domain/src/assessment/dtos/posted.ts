// Ce qui est posté peut être n'importe quoi : on le lit comme Rails.
import { isEmptyText, strip } from "../entities/text.ts"

export type PostedRecord = Readonly<Record<string, unknown>>

export const isRecord = (value: unknown): value is PostedRecord => typeof value === "object" && value !== null && !Array.isArray(value)

/** Array(value) de Ruby : une valeur seule se lit comme une liste, une table comme ses paires. */
export function listOf(value: unknown): readonly unknown[] {
  if (value === null || value === undefined) return []
  if (Array.isArray(value)) return value
  return isRecord(value) ? Object.entries(value) : [value]
}

/** to_s : une liste ou une table donne un texte qui n'est jamais vide ni un nombre. */
export const textOf = (value: unknown): string => {
  if (value === null || value === undefined) return ""
  return typeof value === "object" ? JSON.stringify(value) : String(value)
}

/** Le navigateur poste \r\n (2 caractères) là où maxlength en compte 1. Un texte mal encodé reste tel quel, pour être refusé. */
export const clean = (text: string): string => (text.isWellFormed() ? strip(text.replace(/\r\n/g, "\n")) : text)

/** Un texte mal encodé n'est pas vide : il va jusqu'à AttemptInput, qui le refuse. */
export const isEmptyPost = (value: unknown): boolean => {
  const text = textOf(value)
  return text.isWellFormed() && isEmptyText(text)
}
