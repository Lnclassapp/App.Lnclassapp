import type { EncryptionSecrets } from "@lnclass/rails-compat"
import { DryRunError } from "./report.ts"

export type Settings = { databaseUrl: string; secrets: EncryptionSecrets }

/**
 * DATABASE_URL, et LNCLASS_ENCRYPTION : {"primary_key": [...], "deterministic_key": "...", "key_derivation_salt": "..."}.
 * Les trois secrets de chiffrement suffisent : secret_key_base n'est pas demandé, rien en base ne permet de le vérifier.
 */
export const readSettings = (env: NodeJS.ProcessEnv): Settings => {
  if (!env.DATABASE_URL) throw new DryRunError("DATABASE_URL_MISSING")
  if (!env.LNCLASS_ENCRYPTION) throw new DryRunError("LNCLASS_ENCRYPTION_MISSING")
  return { databaseUrl: env.DATABASE_URL, secrets: readSecrets(env.LNCLASS_ENCRYPTION) }
}

const readSecrets = (json: string): EncryptionSecrets => {
  const { primary_key, deterministic_key, key_derivation_salt } = parse(json)
  if (!Array.isArray(primary_key) || primary_key.length === 0 || !primary_key.every(filled) || !filled(deterministic_key))
    throw new DryRunError("LNCLASS_ENCRYPTION_INVALID")
  if (!filled(key_derivation_salt)) throw new DryRunError("LNCLASS_ENCRYPTION_INVALID")
  return { primaryKey: primary_key, deterministicKey: deterministic_key, keyDerivationSalt: key_derivation_salt }
}

const filled = (value: unknown): value is string => typeof value === "string" && value !== ""

const parse = (json: string): Record<string, unknown> => {
  try {
    return Object(JSON.parse(json))
  } catch {
    throw new DryRunError("LNCLASS_ENCRYPTION_INVALID") // l'erreur d'origine cite le début du secret
  }
}
