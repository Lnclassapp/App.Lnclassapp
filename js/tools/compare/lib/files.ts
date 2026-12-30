import { execFileSync } from "node:child_process"
import { mkdirSync, readdirSync, rmSync } from "node:fs"
import { join } from "node:path"
import { REFERENCE, TEMPLATE } from "./settings.ts"

// Les fichiers envoyés (photos, sons), une copie par base : Rails et Node effacent tout de suite une photo retirée.
// Rails trouve la sienne par le nom de la base (rails/zz_reference.rb).
const folderOf = (name: string): string => join(REFERENCE, `${name}.files`)

export const storageOf = (name: string): string => join(folderOf(name), "storage")

/** Pose les fichiers de la graine qui manquent, sans toucher aux autres. */
export function fillFiles(name: string): void {
  mkdirSync(folderOf(name), { recursive: true })
  execFileSync("tar", ["-xzf", join(REFERENCE, `${TEMPLATE}.storage.tgz`), "--skip-old-files", "-C", folderOf(name)])
}

export const dropFiles = (name: string): void => rmSync(folderOf(name), { recursive: true, force: true })

/** Les copies d'exécutions tuées avant d'avoir rangé. */
export function sweepFiles(isAlive: (pid: number) => boolean): void {
  for (const entry of readdirSync(REFERENCE)) {
    const [, name, pid] = /^(lnclass_cmp_p(\d+)_\w+)\.files$/.exec(entry) ?? []
    if (name && !isAlive(Number(pid))) dropFiles(name)
  }
}
