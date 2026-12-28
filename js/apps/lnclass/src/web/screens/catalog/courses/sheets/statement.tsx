import type { SheetFigure } from "#contracts/catalog/sheets.ts"
import { Figure } from "#web/components/figure.tsx"
import { SimpleFormat } from "#web/components/rich-html.tsx"
import { cx } from "#web/lib/cx.ts"
import { Blocks } from "#web/screens/assessment/statement-blocks/blocks.tsx"

/** Le sujet d'un exercice : son texte, puis ses blocs. */
export const Statement = ({ statement, blocks }: { statement: string | null; blocks: unknown }) => (
  <>
    {statement?.trim() && <SimpleFormat className="ps-statement" text={statement} />}
    {Array.isArray(blocks) && blocks.length > 0 && (
      <div className="space-y-3">
        <Blocks blocks={blocks} />
      </div>
    )}
  </>
)

/** La figure d'un exercice, sans son cadre d'application. */
export const ExerciseFigure = ({ figure, className }: { figure: SheetFigure | null; className: string }) =>
  figure && (
    <div className={cx("ps-figure", className, "[&_figure]:rounded-none [&_figure]:border-0 [&_figure]:bg-transparent [&_figure]:p-0")}>
      <Figure {...figure} frame="app" />
    </div>
  )
