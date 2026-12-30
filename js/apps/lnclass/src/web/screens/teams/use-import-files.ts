import { type ChangeEvent, useState } from "react"
import imports from "#i18n/generated/teams/imports.ts"
import { scope } from "#i18n/index.ts"

const t = scope(imports, "teams.imports.new.files_summary")
const KILOBYTE = 1024
const MEGABYTE = 1024 * 1024

export type FileLimits = { maxFiles: number; maxTotalBytes: number; maxFileBytes: number }
type Chosen = { readonly name: string; readonly size: number }

/** Ko arrondis sous 1 Mo ; au-delà, Mo à une décimale. */
export const fileSize = (bytes: number): string =>
  bytes < MEGABYTE
    ? t(".kilobytes", { size: Math.max(1, Math.round(bytes / KILOBYTE)) })
    : t(".megabytes", { size: (bytes / MEGABYTE).toFixed(1).replace(".", ",") })

const totalOf = (files: readonly Chosen[]): number => files.reduce((sum, file) => sum + file.size, 0)

/** « 2 fichiers · 340 Ko » ; vide sans fichier. */
export const filesCount = (files: readonly Chosen[]): string =>
  files.length === 0 ? "" : t(files.length === 1 ? ".one" : ".other", { count: files.length, size: fileSize(totalOf(files)) })

/** Un seul refus à la fois, dans l'ordre de la règle du serveur, qui recontrôle. */
export function filesRefusal(files: readonly Chosen[], { maxFiles, maxTotalBytes, maxFileBytes }: FileLimits): string | null {
  if (files.length > maxFiles) return t(".too_many_files", { count: files.length, max: maxFiles })
  const notJson = files.find(({ name }) => !/\.json$/i.test(name))
  if (notJson) return t(".not_json", { name: notJson.name })
  const tooLarge = files.find(({ size }) => size > maxFileBytes)
  if (tooLarge) return t(".file_too_large", { name: tooLarge.name, max: maxFileBytes / MEGABYTE })
  const total = totalOf(files)
  return total > maxTotalBytes ? t(".total_too_large", { size: fileSize(total), max: maxTotalBytes / MEGABYTE }) : null
}

/** Le résumé de la sélection de fichiers, avant l'envoi. `attempt` change quand le champ repart vide, après un refus du serveur. */
export function useImportFiles(limits: FileLimits) {
  const [{ files, attempt }, setState] = useState<{ files: readonly File[]; attempt: number }>({ files: [], attempt: 0 })
  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = [...(event.currentTarget.files ?? [])]
    setState((before) => ({ ...before, files: chosen }))
  }
  const forget = () => setState((before) => ({ files: [], attempt: before.attempt + 1 }))
  return { files, attempt, choose, forget, count: filesCount(files), refusal: filesRefusal(files, limits) }
}
