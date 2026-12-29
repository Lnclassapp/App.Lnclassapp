import { safeHtml } from "#web/lib/editor-markup.ts"

const WORD = /\[\[[a-z0-9_]{1,40}\|([^[\]|]{1,60})\]\]/gu
// Les blancs de Ruby : l'espace insécable n'en est pas un.
const BOLD = /\*\*(?=[^\t-\r ])([^\n]+?)(?<=[^\t-\r ])\*\*/gu
const ITALIC = /(?<![*\w])\*(?=[^\t-\r *])([^*]+?)(?<=[^\t-\r *])\*(?![*\w])/gu

const format = (html: string): string => html.replace(WORD, "$1").replace(BOLD, "<b>$1</b>").replace(ITALIC, "<i>$1</i>")

/**
 * Le balisage d'un texte de fiche ou de sujet : `**gras**`, `*italique*`, et `[[clé|mot]]` qui ne laisse que son mot. Tout est échappé
 * d'abord ; le HTML de l'éditeur ne garde que ses balises de texte (`safeHtml`). Les formules `$…$` restent à KaTeX :
 * `<RichHtml html={sheetText(…)} math />`. `inline: false` seulement dans un bloc : paragraphes et listes y gardent leurs balises.
 */
export const sheetText = (text: string | null | undefined, { inline = true } = {}): string => safeHtml(text ?? "", { inline, format })
