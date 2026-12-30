import { execFileSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { parse } from "yaml"

export const ROOT = join(import.meta.dirname, "../../../..")

type Contexts = { hors_rails: string[]; sauf: string[]; typescript: string[] }

export const contexts = parse(readFileSync(join(ROOT, "script/ci/contextes.yml"), "utf8")) as Contexts

/** Même lecture que script/ci/contexte : « dossier/ » ou fichier exact. */
export const listed = (list: string[], path: string) =>
  list.some((entry) => (entry.endsWith("/") ? path.startsWith(entry) : path === entry))

/**
 * Lit un fichier du dépôt. Un fichier hors de la liste « typescript » est refusé : le changer ne rejouerait pas la garde
 * qui le lit.
 */
export function read(path: string): string {
  if (!listed(contexts.typescript, path)) {
    throw new Error(`${path} n'est pas dans la liste « typescript » de script/ci/contextes.yml`)
  }
  return readFileSync(join(ROOT, path), "utf8")
}

export const present = (path: string) => existsSync(join(ROOT, path))

/** Les fichiers suivis par git sous ces chemins. */
export const tracked = (...paths: string[]) =>
  execFileSync("git", ["ls-files", "-z", "--", ...paths], { cwd: ROOT, encoding: "utf8", maxBuffer: 64 << 20 })
    .split("\0")
    .filter(Boolean)

export type Step = {
  name?: string
  id?: string
  if?: string
  uses?: string
  run?: string
  env?: Record<string, string>
  with?: Record<string, unknown>
}

export type Job = {
  name?: string
  needs?: string | string[]
  if?: string
  uses?: string
  with?: Record<string, unknown>
  secrets?: unknown
  permissions?: Record<string, string> | string
  "timeout-minutes"?: number
  strategy?: { matrix?: Record<string, unknown> }
  environment?: unknown
  env?: Record<string, string>
  outputs?: Record<string, string>
  steps?: Step[]
}

export type Workflow = {
  name: string
  on: Record<string, unknown>
  permissions?: Record<string, string>
  concurrency?: unknown
  env?: Record<string, string>
  jobs: Record<string, Job>
}

export const yaml = <T>(path: string): T => parse(read(path), { merge: true }) as T

export const workflow = (file: string): Workflow => yaml(`.github/workflows/${file}`)

export function job(file: string, key: string): Job {
  const found = workflow(file).jobs[key]
  if (!found) throw new Error(`${file} : pas de tâche ${key}`)
  return found
}

export function step(of: Job, name: string): Step {
  const found = of.steps?.find((one) => one.name === name || one.id === name)
  if (!found) throw new Error(`pas d'étape ${name}`)
  return found
}
