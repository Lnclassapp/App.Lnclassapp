// Pour les tests : un site préparé, et de « vraies » leçons au format du dépôt, tirées de celle que Rails et le domaine utilisent déjà.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { closeDatabase, configureDatabase } from "@lnclass/db"
import { config, configure } from "#server/config.ts"
import { prepare } from "./prepare.ts"
import { emptyDatabase, freshServer } from "./support.ts"

const MODEL = join(import.meta.dirname, "../../../../../test/fixtures/files/lecons_v3/barycentre-et-lignes-de-niveaux.json")

type Question = { content: string }
type Course = { notions: { exercise: { questions: Question[] } }[] }
type Lesson = { file: string; name: string; level: string; material: string; series?: string }

export const REAL_LESSONS: readonly Lesson[] = [
  { file: "tle-c/mathematiques/barycentre", name: "Barycentre et lignes de niveaux", level: "Tle", material: "Mathématiques", series: "C" },
  { file: "tle-d/mathematiques/limites", name: "Limites et continuité", level: "Tle", material: "Mathématiques", series: "D" },
  { file: "tle-d/svt/cellule", name: "La reproduction de la cellule", level: "Tle", material: "SVT", series: "D" },
  { file: "3eme/mathematiques/calcul", name: "Calcul littéral", level: "3ème", material: "Mathématiques" },
  { file: "3eme/mathematiques/thales", name: "Propriétés de Thalès dans un triangle", level: "3ème", material: "Mathématiques" },
  { file: "3eme/physique-chimie/masse", name: "Masse et poids d'un corps", level: "3ème", material: "Physique-Chimie" },
  { file: "3eme/physique-chimie/forces", name: "Les forces", level: "3ème", material: "Physique-Chimie" },
  { file: "3eme/svt/digestion", name: "La digestion des aliments", level: "3ème", material: "SVT" },
  { file: "3eme/histoire-geographie/afrique", name: "L'Afrique au XIXe siècle", level: "3ème", material: "Histoire-Géographie" },
]

/** Un dossier de leçons comme celui du dépôt : <niveau>/<matière>/<fichier>.json. */
export function lessonsFolder(lessons: readonly Lesson[]): { root: string; remove: () => void } {
  const root = mkdtempSync(join(tmpdir(), "lecons-"))
  const model = JSON.parse(readFileSync(MODEL, "utf8")) as { courses: [Course] }
  // Sept questions par exercice de notion, comme beaucoup de vraies leçons : avec cinq, aucune note ne donne l'argent.
  for (const { exercise } of model.courses[0].notions) {
    const more = exercise.questions.slice(0, 2).map((question) => ({ ...question, content: `${question.content} (suite)` }))
    exercise.questions.push(...more)
  }
  for (const { file, name, level, material, series } of lessons) {
    const place = { name, level_name: level, material_name: material, series_name: series ?? null }
    const path = join(root, `${file}.json`)
    mkdirSync(join(path, ".."), { recursive: true })
    writeFileSync(path, JSON.stringify({ ...model, courses: [{ ...model.courses[0], ...place }] }))
  }
  return { root, remove: () => rmSync(root, { recursive: true, force: true }) }
}

/** Un site tel que « preparation » le laisse ; la fonction rendue ferme et efface tout. */
export async function readySite(): Promise<{ url: string; close: () => Promise<void> }> {
  const forgetServer = freshServer()
  const { url, drop } = await emptyDatabase()
  await prepare(url)
  configure({ ...config(), deployment: "Staging", logLevel: "error", database: { ...config().database, url } })
  configureDatabase(url, { max: 5 })
  const close = async (): Promise<void> => {
    await closeDatabase()
    await drop()
    forgetServer()
  }
  return { url, close }
}
