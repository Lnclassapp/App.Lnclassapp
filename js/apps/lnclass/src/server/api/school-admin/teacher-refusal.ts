import type { ErrorCode } from "@lnclass/domain/shared/result"
import { t } from "#i18n/server.ts"
import type { AppContext } from "#server/http/env.ts"
import { flashOf } from "#server/http/responses.ts"

/** Retirer, réintégrer un enseignant : un refus se dit au motif de la direction, en 403 ou 404 ; la page ne bouge pas. */
export function refuseTeacher(c: AppContext, code: ErrorCode): Response {
  const isForbidden = code === "forbidden"
  const alert = t(`school_admin.shared.errors.${isForbidden ? "forbidden" : "not_found"}`)
  return c.json({ flash: flashOf({ alert }) }, isForbidden ? 403 : 404)
}
