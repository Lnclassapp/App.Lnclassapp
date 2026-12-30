import type { NotionSheet } from "./notion-sheet.ts"
import { type Hash, isHash, toArray, toText } from "./ruby-text.ts"

/** La clé d'un bloc, sa position de 0 à n − 1, et ses mots. */
type Unit = readonly [key: readonly number[], words: number]

const LIMIT = 50
const MATH = /\$[^$]+\$/g
const GLOSSARY_MARK = /\[\[[a-z0-9_]{1,40}\|([^[\]|]{1,60})\]\]/gu
const WORD = /[\p{Alphabetic}\p{Nd}]/u

/** La coupe de la « Fiche de révision » d'une leçon : 50 mots de texte, puis la fin du bloc qui atteint le seuil. */
export class RevisionPreview {
  static readonly LIMIT = LIMIT
  // Les blocs d'une notion, dans l'ordre de lecture.
  static readonly REMEMBER = 0
  static readonly METHOD = 1
  static readonly FIGURE = 2
  static readonly EXAMPLE = 3
  static readonly PRACTICE = 4
  static readonly PITFALL = 5

  readonly total: number
  readonly limit: number
  readonly #units: readonly Unit[]
  readonly #cutIndex: number | null

  /** units : dans l'ordre de lecture. */
  constructor(units: readonly Unit[], { limit = LIMIT }: { limit?: number } = {}) {
    this.#units = units
    this.limit = limit
    this.total = units.reduce((sum, [, words]) => sum + words, 0)
    this.#cutIndex = this.#findCutIndex()
  }

  /** Les mots du texte seul : une formule `$…$` vaut un mot, une marque du lexique son mot, le balisage gras ou italique rien. */
  static countWords(text: unknown): number {
    const plain = toText(text).replaceAll("\\$", "").replace(MATH, " x ").replace(GLOSSARY_MARK, "$1")
    return plain.split(/[\t-\r ]+/).filter((word) => WORD.test(word)).length
  }

  /** pages : celles du document d'une fiche de cours. Clés des blocs : [page, section, bloc]. */
  static forSheet(pages: readonly Hash[], options?: { limit?: number }): RevisionPreview {
    const units: Unit[] = []
    pages.forEach((page, pageIndex) => {
      let carry = isHash(page.header) ? sumWords([page.header.title, page.header.intro]) : 0
      hashesOf(page.sections).forEach((section, sectionIndex) => {
        carry += RevisionPreview.countWords(section.title)
        hashesOf(section.blocks).forEach((block, blockIndex) => {
          units.push([[pageIndex, sectionIndex, blockIndex], carry + blockWords(block)])
          carry = 0
        })
      })
    })
    return new RevisionPreview(units, options)
  }

  /** sections : le texte de la leçon d'abord, puis une notion par entrée. Clés des blocs : [section, bloc]. */
  static forTexts(
    sections: readonly { readonly title: string | null; readonly blocks: readonly (string | null)[] }[],
    options?: { limit?: number },
  ): RevisionPreview {
    const units = sections.flatMap(({ title, blocks }, section) =>
      blocks.map((text, block): Unit => [[section, block], sumWords(block === 0 ? [title, text] : [text])]),
    )
    // Le titre d'une section sans bloc ne compte pas.
    return new RevisionPreview(units, options)
  }

  /**
   * sheets : dans l'ordre de la leçon. Clés des blocs : [notion, REMEMBER | METHOD | FIGURE | EXAMPLE | PRACTICE | PITFALL] ; la figure et
   * l'entraînement, présents quand la notion en a un, ne portent aucun mot.
   */
  static forNotions(sheets: readonly NotionSheet[], options?: { limit?: number }): RevisionPreview {
    const units = sheets.flatMap((sheet, notion): Unit[] => [
      [[notion, RevisionPreview.REMEMBER], sumWords([sheet.remember])],
      [[notion, RevisionPreview.METHOD], sumWords(sheet.methodSteps)],
      ...(sheet.figureKey === null ? [] : [[[notion, RevisionPreview.FIGURE], 0] as const]),
      [[notion, RevisionPreview.EXAMPLE], sumWords([sheet.exampleStatement, ...sheet.exampleSteps])],
      ...(sheet.practice === null ? [] : [[[notion, RevisionPreview.PRACTICE], 0] as const]),
      [[notion, RevisionPreview.PITFALL], sumWords([sheet.pitfall])],
    ])
    return new RevisionPreview(units, options)
  }

  get isCut(): boolean {
    return this.#cutIndex !== null
  }

  /**
   * Vrai pour un bloc, une section ou une page qui vient entièrement après la coupe : isRest(page, section, bloc), isRest(page, section),
   * isRest(page). Une clé inconnue reste visible.
   */
  isRest(...key: readonly number[]): boolean {
    if (this.#cutIndex === null) return false
    return this.#units.findIndex(([unitKey]) => key.every((part, rank) => unitKey[rank] === part)) > this.#cutIndex
  }

  /** Le premier bloc qui porte le total à limit, à condition qu'il reste quelque chose après lui. */
  #findCutIndex(): number | null {
    if (this.total <= this.limit) return null

    let running = 0
    const index = this.#units.findIndex(([, words]) => {
      running += words
      return running >= this.limit
    })
    return index < this.#units.length - 1 ? index : null
  }
}

const sumWords = (texts: readonly unknown[]): number => texts.reduce<number>((sum, text) => sum + RevisionPreview.countWords(text), 0)
const hashesOf = (value: unknown): readonly Hash[] => toArray(value).filter(isHash)

/** Figure, média, exercice corrigé, « Je m'entraîne » et rédaction ne portent aucun mot. */
const blockWords = (block: Hash): number => {
  switch (block.type) {
    case "paragraph":
    case "simple":
      return sumWords([block.text])
    case "box":
      return sumWords([block.label, ...toArray(block.paragraphs)])
    case "steps":
      return sumWords([block.label, ...toArray(block.items)])
    case "table":
      return sumWords([block.caption, ...toArray(block.headers), ...toArray(block.rows).flat(Number.POSITIVE_INFINITY)])
    case "figure":
    case "media":
    case "exercise":
    case "practice":
    case "writing":
      return 0
    default:
      throw new RangeError(`type de bloc inconnu : ${JSON.stringify(block.type)}`)
  }
}
