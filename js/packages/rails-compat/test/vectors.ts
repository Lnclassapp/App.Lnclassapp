import { readFileSync } from "node:fs"
import type { Json, JsonObject } from "../src/index.ts"

type Stored = { clear: string; stored: string }
type Vectors = {
  secret_key_base: string
  encryption: { primary_key: string; deterministic_key: string; key_derivation_salt: string }
  now: string
  cookies: { values: Record<string, Json>; raw: Record<string, string>; expired: Record<string, string> }
  digest: { token: string; hex: string; user_id: number; offline_key: string }
  verifier: { value: Json; odd: string } & Record<"token" | "url_safe" | "forever" | "expired" | "no_purpose" | "signed_global_id", string>
  offline_pack: string
  active_record: Record<"card" | "accent" | "edge" | "totp" | "binary" | "ascii" | "long" | "just_above", Stored> & {
    rotated: { passwords: string[]; old: string; new: string; referenced: string }
  }
  csrf: Record<"session" | "meta" | "post_form" | "patch_form" | "session_with_flash" | "notice", string>
  json: { value: JsonObject[]; text: string; digest: string }
  shuffles: { seed: string; size: number; out: number[] }[]
  big_shuffle: number[]
  answers: { session: string; question: number; ids: number[]; avoid: number[]; out: number[] }[]
}

/** Produits par le vrai Rails, avec des clés factices : voir rails/README.md. */
export const vectors = JSON.parse(readFileSync(new URL("rails/vectors.json", import.meta.url), "utf8")) as Vectors
