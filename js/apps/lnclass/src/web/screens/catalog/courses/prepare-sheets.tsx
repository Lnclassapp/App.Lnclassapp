import type { PrepareModel, SheetCard, SheetKind } from "#contracts/catalog/sheets.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { EmptyState } from "#web/components/states.tsx"
import { Card } from "./sheets/card.tsx"
import { SheetStyles } from "./sheets/styles.tsx"

const t = scope(courses, "catalog.courses")

type PrepareSheetsProps = {
  prepare: PrepareModel
  /** L'ancre de la feuille → son adresse, dans le catalogue ou dans une classe. */
  href: (domId: string) => string
}

/** `catalog/courses/_prepare_sheets` : une case par feuille, vers la page de lecture du sujet ; plus aucune feuille à remplir ici. */
export const PrepareSheets = ({ prepare: { interros, devoirs, bare }, href }: PrepareSheetsProps) => (
  <>
    <SheetStyles />
    <section id="prepare-interros" aria-labelledby="prepare_title">
      <h2 id="prepare_title" className="mb-4 font-display text-xl font-medium">
        {t(".sheets.interros_section")}
      </h2>
      {interros.length === 0 && devoirs.length === 0 && <EmptyState title={t(".show.exercises_empty")} icon="pencil-square" />}
      {/* Les liens visent « notion-<slug> » pour toute notion : celle qui n'a pas d'exercice a son repère. */}
      {bare.map(({ essentialSlug, title }) => (
        <div key={essentialSlug} id={`notion-${essentialSlug}`} className="mt-6 scroll-mt-24" tabIndex={-1}>
          <h3 className="mb-1 font-display text-lg font-medium">{title}</h3>
          <p className="text-sm text-mute">{t(".show.notion_without_exercise")}</p>
        </div>
      ))}
      {interros.length > 0 && <Cards kind="interros" sheets={interros} href={href} />}
    </section>
    {devoirs.length > 0 && (
      <section id="prepare-devoirs" aria-labelledby="devoirs_title">
        <h2 id="devoirs_title" className="mb-4 font-display text-xl font-medium">
          {t(".sheets.devoirs_section")}
        </h2>
        <Cards kind="devoirs" sheets={devoirs} href={href} />
      </section>
    )}
  </>
)

type CardsProps = { kind: SheetKind; sheets: SheetCard[]; href: PrepareSheetsProps["href"] }

const Cards = ({ kind, sheets, href }: CardsProps) => (
  <div className="ps-cards">
    {sheets.map(({ domId, number, total, passed, title, ...sheet }) => (
      <Card
        key={domId}
        id={domId}
        kind={kind}
        number={number}
        total={total}
        title={sheet.kind === "lesson_wide" ? t(".show.lesson_wide_title") : title}
        href={href(domId)}
        passed={passed}
      />
    ))}
  </div>
)
