import type { ReactNode } from "react"
import type { RevisionBlock, RevisionLessonModel, RevisionNotionModel } from "#contracts/catalog/revision-sheets.ts"
import revisionSheets from "#i18n/generated/catalog/revision_sheets.ts"
import { escapeHtml, scope } from "#i18n/index.ts"
import { Figure } from "#web/components/figure.tsx"
import { MathText, RichHtml } from "#web/components/rich-html.tsx"
import { NotionGaps } from "#web/screens/classroom/classroom-courses/notion-gaps.tsx"
import courseSheet from "#web/styles/generated/course_sheet.css?url"
import type { GuestPractice } from "../practice-checks/result.tsx"
import { sheetText } from "../sheet-text-helper.ts"
import { Practice } from "./practice.tsx"
import { Todo } from "./todo.tsx"

const t = scope(revisionSheets, "catalog.revision_sheets.sheet")

/** `stylesheet_link_tag "course_sheet"` : posée une seule fois dans l'en-tête, la page attend qu'elle soit là. */
export const CourseSheetStyles = () => <link rel="stylesheet" href={courseSheet} precedence="default" />

type SheetProps = {
  sheet: RevisionLessonModel
  /** Vrai : la suite, après 50 mots, est masquée (« Voir plus »). */
  folded?: boolean
  /** Le parcours sans compte d'une campagne. */
  guest?: GuestPractice | undefined
  /** L'équipe : le statut d'une notion et son menu ⋮. */
  statusMenu?: (notion: RevisionNotionModel) => ReactNode
}

/** `catalog/revision_sheets/_sheet` : une page de cahier, une section par notion, quatre blocs, et « Je m'entraîne » avant le piège. */
export const Sheet = ({ sheet, folded = false, guest, statusMenu }: SheetProps) => (
  <div className="sheet-screen" data-sheet-theme={sheet.theme || "blue"} data-seyes="true" data-embedded="true">
    <CourseSheetStyles />
    <article className="sheet-page">
      <div className="sheet-page-body">
        <header className="sheet-header">
          <div className="sheet-eyebrow">
            <span>{t(".eyebrow_left", { material: sheet.material, level: sheet.level })}</span>
            <span>{t(".eyebrow")}</span>
          </div>
          <MathText as="h3" className="sheet-h1" text={sheet.name} />
          <div className="sheet-rule" />
          <div className="sheet-rule-thin" />
          {sheet.subtitle?.trim() && <MathText as="p" className="sheet-intro" text={sheet.subtitle} />}
        </header>
        {sheet.notions.map((notion, index) => (
          <Notion
            key={notion.slug}
            notion={notion}
            number={index + 1}
            courseSlug={sheet.courseSlug}
            folded={folded}
            guest={guest}
            menu={notion.status !== null && statusMenu?.(notion)}
          />
        ))}
        <footer className="sheet-page-footer">
          <MathText text={sheet.name} />
        </footer>
      </div>
    </article>
    {sheet.cut && <div className="revision-fade" hidden={!folded} />}
  </div>
)

type NotionProps = {
  notion: RevisionNotionModel
  number: number
  courseSlug: string
  folded: boolean
  guest: GuestPractice | undefined
  menu: ReactNode
}

function Notion({ notion, number, courseSlug, folded, guest, menu }: NotionProps) {
  const { figure, practice, rest } = notion
  const anchor = `notion-${notion.slug}`
  const hiding = { "data-rest": "", hidden: folded } as const
  // Un bloc après la coupe porte la marque ; une notion entièrement après elle la porte sur sa section.
  const restOf = (block: RevisionBlock) => (rest !== "all" && rest.includes(block) ? hiding : {})
  return (
    <section id={anchor} className="sheet-section" aria-labelledby={`${anchor}-title`} {...(rest === "all" && hiding)}>
      <h4 className="sheet-h2" id={`${anchor}-title`}>
        <span className="sheet-h2-number">{number}.</span> <MathText text={notion.name} />
      </h4>
      {menu}
      {notion.proposal && <Todo proposal={notion.proposal} />}
      <div className="sheet-box" data-tone="remember" {...restOf("remember")}>
        <span className="sheet-box-label">{t(".remember")}</span>
        <RichHtml className="sheet-text" html={sheetText(notion.remember)} math />
      </div>
      <div className="sheet-box" data-tone="method" {...restOf("method")}>
        <span className="sheet-box-label">{t(".method")}</span>
        <Steps steps={notion.methodSteps} />
      </div>
      {figure &&
        (rest !== "all" && rest.includes("figure") ? (
          <div {...hiding}>
            <Figure {...figure} />
          </div>
        ) : (
          <Figure {...figure} />
        ))}
      <div className="sheet-card" {...restOf("example")}>
        <p className="sheet-card-title">{t(".example")}</p>
        <RichHtml as="p" className="sheet-text" html={sheetText(notion.exampleStatement)} math />
        <Steps steps={notion.exampleSteps} applies="method" />
      </div>
      {practice && <Practice notion={{ slug: notion.slug, practice }} courseSlug={courseSlug} rest={restOf("practice")} guest={guest} />}
      <div className="sheet-box" data-tone="pitfall" {...restOf("pitfall")}>
        <span className="sheet-box-label">{t(".pitfall")}</span>
        <RichHtml className="sheet-text" html={sheetText(notion.pitfall)} math />
      </div>
      {notion.classGaps && <NotionGaps detail={notion.classGaps} essentialSlug={notion.slug} />}
    </section>
  )
}

const Steps = ({ steps, applies }: { steps: readonly string[]; applies?: string }) => (
  <ol className="sheet-steps" data-applies={applies}>
    {steps.map((step, index) => (
      <RichHtml
        // biome-ignore lint/suspicious/noArrayIndexKey: une étape est désignée par son rang
        key={index}
        as="li"
        html={`<span class="sr-only">${escapeHtml(t(".step", { number: index + 1 }))}</span> ${sheetText(step)}`}
        math
      />
    ))}
  </ol>
)
