import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { numberEntryLimits } from "#server/http/rate-limit.ts"
import { redirectTo } from "#server/http/responses.ts"
import { signInEntry } from "./sign-in-entry.ts"

/** Un numéro sans compte continue vers l'inscription des enseignants, le numéro déjà rempli. */
const entry = signInEntry({ path: "/teacher", newNumber: (c) => redirectTo(c, "/teacher-signup?confirmed=1") })

export default (router: Router): void => {
  router.get("/api/teacher", open(), entry.show)
  router.post("/api/teacher", open(), ...numberEntryLimits(entry.refuseTooMany), entry.submit)
}
