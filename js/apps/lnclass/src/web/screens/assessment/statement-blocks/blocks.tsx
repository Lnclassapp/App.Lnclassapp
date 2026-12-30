import { StatementBlocks } from "@lnclass/domain/catalog/entities/statement-blocks"
import type { ReactNode } from "react"
import messages from "#i18n/generated/assessment/exercise_sessions.ts"
import { scope } from "#i18n/index.ts"
import { RichHtml } from "#web/components/rich-html.tsx"
import { plainMarkup } from "#web/lib/editor-markup.ts"
import { sheetText } from "../../catalog/sheet-text-helper.ts"

const t = scope(messages, "assessment.exercise_sessions.show")
const TONES: Readonly<Record<string, string>> = { property: "border-brand", remember: "border-success", method: "border-team" }

type Block = Readonly<Record<string, unknown>>
const isBlock = (block: unknown): block is Block => typeof block === "object" && block !== null && !Array.isArray(block)
const textOf = (value: unknown): string => (value === null || value === undefined ? "" : String(value))
const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : [])
const SheetText = ({ text, ...props }: { text: unknown; as?: "p" | "span"; className?: string }) => (
  <RichHtml {...props} html={sheetText(textOf(text))} math />
)

/**
 * Le sujet en blocs d'un exercice (paragraphe, document encadré, tableau), tel que la base le garde : dix au plus. Un bloc d'un type
 * inconnu est ignoré et laisse une trace, jamais son texte.
 */
export const Blocks = ({ blocks }: { blocks: unknown }) =>
  listOf(blocks)
    .slice(0, StatementBlocks.MAX)
    .map((block, at) => {
      const type = isBlock(block) ? textOf(block.type) : typeof block
      const content = isBlock(block) ? contentOf(type, block) : null
      if (content === null) console.warn(`statement_blocks : bloc ignoré (type ${JSON.stringify(type.slice(0, 40))})`)
      // biome-ignore lint/suspicious/noArrayIndexKey: les blocs d'un sujet ne bougent pas
      return content && <Slot key={at}>{content}</Slot>
    })
const Slot = ({ children }: { children: ReactNode }) => children

function contentOf(type: string, block: Block): ReactNode | null {
  switch (type) {
    case "paragraph":
      return <SheetText as="p" className="max-w-prose text-ink" text={block.text} />
    case "box":
      return <Box block={block} />
    case "table":
      return <Table block={block} />
    default:
      return null
  }
}

const Box = ({ block }: { block: Block }) => {
  const tone = textOf(block.tone)
  return (
    <div
      className={`rounded-card border-2 bg-white p-4 ${(Object.hasOwn(TONES, tone) && TONES[tone]) || TONES.property}`}
      data-statement-block="box"
    >
      <SheetText as="p" className="mb-2 font-display text-base font-medium text-ink" text={block.label} />
      <div className="max-w-prose space-y-2 text-ink">
        {listOf(block.paragraphs).map((paragraph, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: les blocs d'un sujet ne bougent pas
          <SheetText key={at} as="p" text={paragraph} />
        ))}
      </div>
    </div>
  )
}

/* biome-ignore-start lint/suspicious/noArrayIndexKey: les cases d'un tableau ne bougent pas */
function Table({ block }: { block: Block }) {
  const caption = textOf(block.caption).trim() ? textOf(block.caption) : null
  return (
    // Le tableau défile dans son conteneur, jamais la page ; focalisable pour défiler au clavier.
    <section
      className="overflow-x-auto rounded-card border border-line"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: défile au clavier
      tabIndex={0}
      aria-label={caption ? plainMarkup(caption).replaceAll("**", "") : t(".statement")}
      data-statement-block="table"
    >
      <table className="min-w-full border-collapse bg-white text-left text-sm">
        {caption && (
          <caption className="px-3 py-2 text-left font-medium text-ink">
            <SheetText text={caption} />
          </caption>
        )}
        <thead className="bg-mist">
          <tr>
            {listOf(block.headers).map((header, at) => (
              <th key={at} scope="col" className="border-b border-line px-3 py-2 font-medium text-ink">
                <SheetText text={header} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {listOf(block.rows).map((row, at) => (
            <tr key={at} className="border-t border-line">
              {listOf(row).map((cell, column) => (
                <td key={column} className="px-3 py-2 text-ink">
                  <SheetText as="span" text={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
/* biome-ignore-end lint/suspicious/noArrayIndexKey: les cases d'un tableau ne bougent pas */
