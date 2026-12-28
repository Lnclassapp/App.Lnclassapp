import type { Answer, Side } from "./compare.ts"

/** Preuve de l'outil : le même Rails, volontairement faussé. Chaque sorte d'écart doit se voir. */
export const alteredSide = (side: Side): Side => ({
  ...side,
  name: "Faussé",
  alter,
  ask: async (call) => {
    const answer = await side.ask(call)
    if (call.route.kind === "write")
      return { ...answer, status: answer.status === "403" ? "ok" : "403", effects: { ...answer.effects, schools: RENAMED } }
    if (answer.html === null || answer.status !== "ok") return { ...answer, status: answer.status === "ok" ? "404" : "ok" }
    return { ...answer, html: alter(answer.html) }
  },
})

const RENAMED: Answer["effects"][string] = { added: [], removed: [], updated: [{ id: "1", before: { name: "A" }, after: { name: "B" } }] }
const alter = (html: string): string =>
  html
    .replace(/<\/title>/, " (faussé)</title>")
    .replace(/<\/h1>/, " faussé</h1>")
    .replace(/(<a [^>]*href=")[^"#]+"/, '$1/adresse-faussee"')
    .replace(/(<(?:input|select|textarea) (?![^>]*type="hidden")[^>]*name=")[^"]+"/, '$1champ_fausse"')
