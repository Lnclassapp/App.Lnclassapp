import { basename } from "node:path"
import type { Plugin } from "vite"

/**
 * Un écran ouvert par un lien découvre ses morceaux de proche en proche : jusqu'à six allers-retours sur un réseau lent.
 * Chaque morceau chargé à la demande nomme donc d'emblée tous ceux qui suivent. À la fin, l'ordre d'exécution reste le même.
 */
export const flattenImports = (): Plugin => ({
  name: "lnclass:flatten-imports",
  apply: "build",
  enforce: "post",
  applyToEnvironment: ({ name }) => name === "client",
  generateBundle(_, bundle) {
    const reach = (file: string, found = new Set<string>()) => {
      const chunk = bundle[file]
      if (chunk?.type !== "chunk" || found.has(file)) return found
      found.add(file)
      for (const next of chunk.imports) reach(next, found)
      return found
    }
    const chunks = Object.values(bundle).filter((output) => output.type === "chunk")
    const loaded = new Set(chunks.filter((chunk) => chunk.isEntry).flatMap((chunk) => [...reach(chunk.fileName)]))
    for (const chunk of chunks.filter((candidate) => candidate.isDynamicEntry && !loaded.has(candidate.fileName))) {
      const known = new Set([...loaded, chunk.fileName, ...chunk.imports])
      const late = [...reach(chunk.fileName)].filter((file) => !known.has(file))
      chunk.code += late.map((file) => `import"./${basename(file)}";`).join("")
    }
  },
})
