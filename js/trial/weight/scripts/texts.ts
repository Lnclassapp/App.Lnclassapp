// Tire de config/locales un module de textes par page, comme le fera l'app.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { parse } from "yaml"
import { FILES, forPupil, merge, type Share } from "./pupil-texts.ts"

const LOCALES = join(import.meta.dirname, "../../../../config/locales")
const OUT = join(import.meta.dirname, "../.generated/texts")

const read = (file: string): Record<string, unknown> => {
  const { fr } = parse(readFileSync(join(LOCALES, `${file}.fr.yml`), "utf8")) as { fr: Record<string, unknown> }
  return fr
}

export function textsOf(share: Share) {
  return FILES[share].map((file) => forPupil(read(file))).reduce(merge, {})
}

export function writeTexts(): void {
  mkdirSync(OUT, { recursive: true })
  for (const share of Object.keys(FILES) as Share[])
    writeFileSync(join(OUT, `${share}.ts`), `export default ${JSON.stringify(textsOf(share))}\n`)
}

if (process.argv[1] === import.meta.filename) writeTexts()
