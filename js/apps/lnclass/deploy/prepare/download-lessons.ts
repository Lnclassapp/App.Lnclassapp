// Les leçons relues, à la version nommée par docs/contenus/VERSION (comme `synchroniser.rb --telecharger`, sans Ruby ni git) :
// node deploy/prepare/download-lessons.ts. Rien à faire si le dossier lui correspond déjà.
// Un échec (réseau, version introuvable, empreinte différente) laisse le dossier tel quel et rend 1.
// GH_DEPLOY_TOKEN, facultatif : le dépôt est public. Il ne sert qu'à l'en-tête, il n'est jamais affiché.
import { spawn } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync } from "node:fs"
import { mkdir, mkdtemp, readdir, readFile, rename, rm } from "node:fs/promises"
import { basename, dirname, join, relative, sep } from "node:path"
import { pipeline } from "node:stream/promises"

const CONTENTS = join(import.meta.dirname, "../../../../../docs/contenus")
/** <niveau-série>/<matière>/<leçon>.json, comme le chargement ; un nom caché est refusé. */
const WELL_PLACED = /^[^/.][^/]*\/[^/.][^/]*\/[^/.][^/]*\.json$/
const TIMEOUT_MS = 10 * 60_000

type Options = {
  target?: string
  versionFile?: string
  /** Un test y met son propre serveur. */
  host?: string
  token?: string
}

/** Rend la phrase à afficher ; lève avec la raison d'un refus. */
export async function downloadLessons({
  target = join(CONTENTS, "lecons-traitees"),
  versionFile = join(CONTENTS, "VERSION"),
  host = "https://codeload.github.com",
  token = process.env.GH_DEPLOY_TOKEN,
}: Options = {}): Promise<string> {
  const version = await readVersion(versionFile)
  const short = version.sha.slice(0, 12)
  if ((await fingerprint(target, await allFiles(target))) === version.fingerprint) return `leçons déjà à la version ${short}`

  await mkdir(dirname(target), { recursive: true })
  // À côté du dossier : l'échange final est un simple changement de nom. Le reste d'un passage coupé part ici.
  const prefix = `.${basename(target)}.`
  for (const name of await readdir(dirname(target)))
    if (name.startsWith(prefix)) await rm(join(dirname(target), name), { recursive: true, force: true })
  const work = await mkdtemp(join(dirname(target), prefix))
  try {
    await extract(`${host}/${version.repository}/tar.gz/${version.sha}`, token?.trim(), work)
    const lessons = join(work, "lecons")
    const files = await allFiles(lessons)
    const misplaced = files.filter((name) => !WELL_PLACED.test(name))
    if (misplaced.length > 0) throw new Error(`${misplaced.length} fichier(s) mal rangé(s) dans lecons/ : rien n'est copié`)
    if ((await fingerprint(lessons, files)) !== version.fingerprint)
      throw new Error("les leçons téléchargées ne correspondent pas à l'empreinte de VERSION : rien n'est copié")
    await swap(lessons, target, join(work, "ancienne"))
    return `${files.length} leçon(s) téléchargée(s) depuis ${version.repository} à ${short}`
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

async function readVersion(file: string) {
  if (!existsSync(file)) throw new Error(`${file} absent : aucune version de leçons à télécharger`)
  const text = await readFile(file, "utf8")
  const field = (name: string, shape: string): string | undefined => new RegExp(`^${name}: ["']?(${shape})["']?\\s*$`, "m").exec(text)?.[1]
  const sha = field("sha", "[0-9a-f]{40}")
  if (!sha) throw new Error("VERSION ne nomme pas un commit complet (sha de 40 caractères)")
  return {
    sha,
    repository: field("depot", "[\\w.-]+/[\\w.-]+") ?? "Lnclassapp/App.Lnclassapp-contenus",
    fingerprint: field("empreinte", "[0-9a-f]{64}"),
  }
}

/** Au fil de l'eau, du réseau à tar : l'archive fait une centaine de Mo et n'est jamais tenue en mémoire. */
async function extract(url: string, token: string | undefined, into: string): Promise<void> {
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  const response = await fetch(url, { signal, headers: token ? { Authorization: `Bearer ${token}` } : {} })
  if (!response.ok || !response.body) throw new Error(`téléchargement impossible : réponse ${response.status}`)
  const tar = spawn("tar", ["xzf", "-", "-C", into, "--strip-components=1"], { stdio: ["pipe", "ignore", "ignore"] })
  const closed = new Promise<void>((resolve, reject) => {
    tar.once("error", reject)
    tar.once("close", (code) => (code === 0 ? resolve() : reject(new Error("archive illisible"))))
  })
  await Promise.all([closed, pipeline(response.body, tar.stdin, { signal })])
}

/** Tout ce que contient le dossier, par nom relatif, dans l'ordre des octets comme Ruby. */
async function allFiles(root: string): Promise<string[]> {
  if (!existsSync(root)) return []
  const entries = await readdir(root, { recursive: true, withFileTypes: true })
  return entries
    .filter((entry) => !entry.isDirectory())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join("/"))
    .sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))
}

async function fingerprint(root: string, names: readonly string[]): Promise<string> {
  const all = createHash("sha256")
  for (const name of names) {
    const content = await readFile(join(root, name))
    all.update(`${name}\0${createHash("sha256").update(content).digest("hex")}\n`)
  }
  return all.digest("hex")
}

/** Si le second changement de nom échoue, l'ancien dossier reprend sa place. */
async function swap(next: string, target: string, old: string): Promise<void> {
  const hadOne = existsSync(target)
  if (hadOne) await rename(target, old)
  try {
    await rename(next, target)
  } catch (error) {
    if (hadOne) await rename(old, target)
    throw error
  }
}

if (import.meta.main)
  await downloadLessons().then(
    (done) => console.log(`LECONS : ${done}`),
    (error: unknown) => {
      const cause = error instanceof Error && error.cause instanceof Error ? ` (${error.cause.message})` : ""
      console.error(`LECONS ECHEC : ${error instanceof Error ? error.message : "erreur inconnue"}${cause}`)
      process.exitCode = 1
    },
  )
