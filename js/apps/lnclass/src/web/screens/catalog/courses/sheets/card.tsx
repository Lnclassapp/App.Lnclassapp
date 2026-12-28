import type { SheetKind } from "#contracts/catalog/sheets.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Icon } from "#web/components/icon.tsx"

const t = scope(courses, "catalog.courses.sheets")

type CardProps = {
  /** L'ancre de la feuille. */
  id: string
  kind: SheetKind
  number: number
  title: string | null
  total: number
  href: string
  /** Le nombre d'exercices réussis ; élève seulement. */
  passed?: number | null | undefined
  /** Une ligne de plus : « À rendre le … ». */
  note?: string | null | undefined
}

/** `catalog/courses/sheets/_card` : la case d'une feuille, vers la page de lecture du sujet. */
export const Card = ({ id, kind, number, title, total, href, passed = null, note }: CardProps) => (
  // Ouvrir la page enregistre la lecture des notions (ADR-0113 §4.3) : pas de préchargement au survol.
  <A href={href} id={id} className="ps-card" preload={false}>
    <span className="ps-card-body">
      <b className="ps-card-kind">{t(`.numbered_title.${kind}`, { number })}</b>
      <span className="ps-card-title">{title}</span>
      <span className="ps-card-meta">{t(".card_exercises", { count: total })}</span>
      {passed !== null && <i className="ps-card-meta">{t(".progress", { count: passed, total })}</i>}
      {note && <span className="ps-card-meta">{note}</span>}
    </span>
    <Icon name="chevron-right" variant="mini" className="ps-card-arrow" />
  </A>
)
