import type { SheetKind } from "#contracts/catalog/sheets.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"

const t = scope(courses, "catalog.courses.sheets")

export type HeaderProps = { kind: SheetKind; material: string | null; headerLeft: string; headerRight: string }

/** Le cartouche d'une feuille. */
export const Header = ({ kind, material, headerLeft, headerRight }: HeaderProps) => (
  <div className="ps-header">
    <b className="ps-header-title">{t(`.${kind}_title`)}</b>
    <b className="ps-header-title ps-header-title--right">{material?.toUpperCase()}</b>
    <span>{headerLeft}</span>
    <span className="ps-header-right">{headerRight}</span>
  </div>
)
