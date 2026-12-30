import { strip } from "../../shared/natural-key.ts"

export { charLength as lengthOf, isBlank, squish, strip } from "../../shared/natural-key.ts"

/** Les espaces des bords, insécables compris ([[:space:]] de Ruby). (?<!…) : une longue suite se lit une fois (voir strip). */
export const stripEdgeSpaces = (text: string): string => text.replace(/^\p{White_Space}+|(?<!\p{White_Space})\p{White_Space}+$/gu, "")
export const reduceSpaces = (text: string): string => text.replace(/\p{White_Space}+/gu, " ")
/** strip.empty? de Ruby, plus étroit que blank? ; null compte comme un texte vide. */
export const isEmptyText = (text: string | null): boolean => strip(text ?? "") === ""
