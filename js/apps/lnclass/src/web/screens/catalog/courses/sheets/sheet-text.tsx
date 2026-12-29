import type { ComponentProps } from "react"
import { RichHtml } from "#web/components/rich-html.tsx"
import { hasBlocks } from "#web/lib/editor-markup.ts"
import { sheetText } from "#web/screens/catalog/sheet-text-helper.ts"

type SheetTextProps = Omit<ComponentProps<typeof RichHtml>, "html" | "math"> & { text: string | null }

const BLOCKS: ReadonlySet<string> = new Set(["div", "section", "article", "li"])

/** `sheet_text` et ses formules : le même rendu que la fiche de révision. Sans `as`, des paragraphes ou des listes prennent un bloc. */
export function SheetText({ text, as, ...props }: SheetTextProps) {
  const tag = as ?? (hasBlocks(text ?? "") ? "div" : "span")
  return <RichHtml {...props} as={tag} html={sheetText(text, { inline: !BLOCKS.has(tag) })} math />
}
