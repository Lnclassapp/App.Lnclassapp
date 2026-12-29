// Tire des textes de Rails un module TypeScript par fichier (un écran n'emporte que les siens) et l'arbre complet du serveur.
import { execFileSync } from "node:child_process"
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

type Tree = { [key: string]: unknown }

const APP = join(import.meta.dirname, "..")
const OUT = join(APP, "src/i18n/generated")
const HEADER = "// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.\n"

const { files, tree } = JSON.parse(
  execFileSync("ruby", [join(APP, "scripts/i18n.rb")], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }),
) as { files: Record<string, Tree>; tree: Tree }

const write = (path: string, content: string) => {
  mkdirSync(dirname(join(OUT, path)), { recursive: true })
  writeFileSync(join(OUT, path), content)
}
const constants = (values: Tree) =>
  HEADER +
  Object.entries(values)
    .map(([name, value]) => `export const ${name} = ${JSON.stringify(value)}\n`)
    .join("")

rmSync(OUT, { recursive: true, force: true })
write("fr.json", `${JSON.stringify(tree)}\n`)
for (const [path, messages] of Object.entries(files)) write(`${path}.ts`, `${HEADER}export default ${JSON.stringify(messages)}\n`)

const { date, time, number, support, datetime, assessment } = tree as Record<
  "date" | "time" | "number" | "support" | "datetime" | "assessment",
  Tree
>
const { badge } = assessment.session_results as { badge: Tree }
write("_dates.ts", constants({ date, timeFormats: time.formats }))
write("_formats.ts", constants({ number: number.format, sentence: support.array }))
write("_distances.ts", constants({ distances: datetime.distance_in_words }))
// Le nom d'une médaille se lit sur presque tous les écrans : ils n'emportent pas les textes du résultat d'une copie pour lui.
write("_medals.ts", constants({ medals: { badge: { label: badge.label } } }))

execFileSync(join(APP, "../../node_modules/.bin/biome"), ["check", "--write", OUT], { stdio: "inherit" })
