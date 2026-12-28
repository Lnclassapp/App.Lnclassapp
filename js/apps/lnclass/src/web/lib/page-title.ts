import layouts from "#i18n/generated/shared/layouts.ts"
import { scope } from "#i18n/index.ts"
import type { Role } from "./shell.ts"

const PRODUCT = "Lnclass"
const t = scope(layouts, "shared.page_title.spaces")

/** « Page · Espace · Lnclass » ; un visiteur n'a pas d'espace (UDR-0054). */
export function composeTitle(page: string | null, role: Role | null): string {
  return [page, role ? t(`.${role}`) : null, PRODUCT].filter(Boolean).join(" · ")
}
