import { TRIAL_ACCOUNT } from "@lnclass/trial-contract"
import type { SeedLesson } from "./build.ts"
import { thales } from "./thales.ts"
import { vectors } from "./vectors.ts"
import { weight } from "./weight.ts"

/** Deux élèves fictifs : le second sert à l'essai du téléphone partagé. */
export const SECOND_ACCOUNT = { contact: "0700000002", pin: "1470" } as const
export const ACCOUNTS = [
  { public_id: "eleve-1", first_name: "Awa", ...TRIAL_ACCOUNT },
  { public_id: "eleve-2", first_name: "Koffi", ...SECOND_ACCOUNT },
]

export const LESSONS: readonly SeedLesson[] = [vectors, thales, weight]
