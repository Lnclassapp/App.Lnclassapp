import type { ErrorEntry, ErrorRecord } from "./errors.ts"

export const ERROR_CODES = ["forbidden", "not_found", "invalid", "conflict", "locked", "expired", "unavailable"] as const
export type ErrorCode = (typeof ERROR_CODES)[number]

export type Success<T> = { readonly ok: true; readonly value: T }
export type Failure = { readonly ok: false; readonly code: ErrorCode; readonly errors: ErrorRecord }

/** Contrat de retour unique de tout use case (ADR-0026) : jamais d'exception pour un refus. */
export type Result<T = null> = Success<T> | Failure

export function success(): Success<null>
export function success<T>(value: T): Success<T>
export function success<T>(value?: T): Success<T | null> {
  return { ok: true, value: value ?? null }
}

export const failure = (code: ErrorCode, errors: Record<string, readonly ErrorEntry[]> = {}): Failure => ({ ok: false, code, errors })
