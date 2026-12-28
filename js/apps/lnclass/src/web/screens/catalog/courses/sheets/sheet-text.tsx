import type { ComponentProps } from "react"
import { RichHtml } from "#web/components/rich-html.tsx"
import { sheetText } from "#web/screens/catalog/sheet-text-helper.ts"

type SheetTextProps = Omit<ComponentProps<typeof RichHtml>, "html" | "math"> & { text: string | null }

/** `sheet_text` et ses formules : le même rendu que la fiche de révision. */
export const SheetText = ({ text, as = "span", ...props }: SheetTextProps) => <RichHtml {...props} as={as} html={sheetText(text)} math />
