const MAX_NESTING = 100
const CLOSER = /[\t\n\r ]*[}\]]/y
const SURROGATE = /\p{Surrogate}/u

/**
 * JSON.parse de Ruby (json 3) : lève SyntaxError aussi pour une clé répétée dans un objet, une moitié de caractère (« \ud800 » seul) et
 * plus de 100 niveaux, que JavaScript accepte.
 */
export function parseJson(raw: string): unknown {
  const value: unknown = JSON.parse(raw)
  // La syntaxe est bonne : il reste à parcourir les textes et les conteneurs. null : une liste ; un Set : les clés d'un objet.
  const containers: (Set<string> | null)[] = []
  let previous = ""
  for (let index = 0; index < raw.length; index++) {
    const char = raw.charAt(index)
    if (char === '"') {
      const end = closingQuote(raw, index)
      const keys = containers.at(-1)
      const key = keys && (previous === "{" || previous === ",")
      if (key || raw.slice(index, end).includes("\\u")) {
        const text = String(JSON.parse(raw.slice(index, end + 1)))
        if (SURROGATE.test(text)) throw new SyntaxError("moitié de caractère")
        if (key && keys.has(text)) throw new SyntaxError("clé répétée")
        if (key) keys.add(text)
      }
      index = end
    } else if (char === "{" || char === "[") {
      containers.push(char === "{" ? new Set() : null)
      CLOSER.lastIndex = index + 1
      if (containers.length > MAX_NESTING && !CLOSER.test(raw)) throw new SyntaxError("trop de niveaux")
    } else if (char === "}" || char === "]") containers.pop()
    else if (char !== "," && char !== ":") continue
    previous = char
  }
  return value
}

function closingQuote(raw: string, start: number): number {
  let end = start + 1
  while (raw.charAt(end) !== '"') end += raw.charAt(end) === "\\" ? 2 : 1
  return end
}
