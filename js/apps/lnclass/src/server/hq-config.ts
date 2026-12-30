import { readFileSync } from "node:fs"

export type Hq = { url: string; secret: string }
/** `refusal` : l'envoi est demandé, mais le fichier du secret ne se lit pas. L'application démarre, et le job le dit. */
export type HqSetting = { hq: Hq | null; refusal: string | null }

const LENGTH = 32
const OFF: HqSetting = { hq: null, refusal: null }

/**
 * L'adresse et le secret, ou aucun des deux. Des noms et des numéros passent : https, sauf en local.
 *
 * En production, HQ écrit le secret sur le serveur et Lnclass le lit dans un fichier : il n'est recopié nulle part. Ce fichier est à
 * HQ, et Lnclass démarre sans lui : seul l'envoi reste éteint. Un réglage écrit de travers, lui, arrête le démarrage.
 */
export function hqOf(
  { url, secret, secretFile }: { url: string | null; secret: string | null; secretFile: string | null },
  local: boolean,
): HqSetting {
  if (url === null && secret === null) return OFF
  if (url === null || (secret === null && secretFile === null)) throw new Error("HQ_URL et HQ_FACTS_SECRET vont ensemble")
  if (!URL.canParse(url) || (new URL(url).protocol !== "https:" && !local)) throw new Error("HQ_URL : adresse https attendue")
  if (secret !== null) {
    if (secret.length < LENGTH) throw new Error(`HQ_FACTS_SECRET : ${LENGTH} caractères au moins`)
    return { hq: { url, secret }, refusal: null }
  }
  const read = contentOf(secretFile ?? "")
  if (read === null) return { hq: null, refusal: "fichier du secret illisible" }
  if (read.length < LENGTH) return { hq: null, refusal: "secret trop court" }
  return { hq: { url, secret: read }, refusal: null }
}

/** null : absent, ou interdit de lecture. */
function contentOf(path: string): string | null {
  try {
    return readFileSync(path, "utf8").trim()
  } catch {
    return null
  }
}
