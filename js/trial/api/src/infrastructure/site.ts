// L'app statique, lue et compressée une fois au démarrage : aucune demande n'ouvre de fichier, donc aucun chemin à piéger.
import { createHash } from "node:crypto"
import { readdirSync, readFileSync } from "node:fs"
import { join, relative, sep } from "node:path"
import { brotliCompressSync, constants, gzipSync } from "node:zlib"
import { getMimeType } from "hono/utils/mime"

export type Encoding = "br" | "gzip"
export type Asset = { type: string; etag: string; immutable: boolean; plain: Bytes; packed: Partial<Record<Encoding, Bytes>> }
/** assets : par adresse, « /index.html ». */
export type Site = { assets: ReadonlyMap<string, Asset>; inline: { scripts: string[]; styles: string[] } }
type Bytes = Uint8Array<ArrayBuffer>

const COMPRESSIBLE = /^(text\/|image\/svg|application\/(json|manifest\+json|javascript|xml|wasm))/
const MIN_COMPRESSED = 1024

export function loadSite(dir: string): Site {
  const assets = new Map<string, Asset>()
  const inline = { scripts: new Set<string>(), styles: new Set<string>() }
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name)
    const url = `/${relative(dir, path).split(sep).join("/")}`
    if (!entry.isFile() || url.includes("/.")) continue
    const body = readFileSync(path)
    assets.set(url, toAsset(url, body))
    if (!url.endsWith(".html")) continue
    for (const hash of inlineHashes(body.toString("utf8"), "script")) inline.scripts.add(hash)
    for (const hash of inlineHashes(body.toString("utf8"), "style")) inline.styles.add(hash)
  }
  if (!assets.has("/index.html")) throw new Error("STATIC_DIR ne contient pas index.html : construis d'abord l'app.")
  return { assets, inline: { scripts: [...inline.scripts], styles: [...inline.styles] } }
}

function toAsset(url: string, body: Buffer): Asset {
  const type = getMimeType(url) ?? "application/octet-stream"
  const packed: Asset["packed"] = {}
  if (COMPRESSIBLE.test(type) && body.length >= MIN_COMPRESSED) {
    packed.br = Uint8Array.from(brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_SIZE_HINT]: body.length } }))
    packed.gzip = Uint8Array.from(gzipSync(body, { level: 9 }))
  }
  const etag = `W/"${createHash("sha256").update(body).digest("base64url").slice(0, 22)}"`
  // Vite met l'empreinte du contenu dans le nom des fichiers de /assets ; les autres gardent leur nom d'un build à l'autre.
  return { type, etag, immutable: url.startsWith("/assets/"), plain: Uint8Array.from(body), packed }
}

function inlineHashes(html: string, tag: "script" | "style"): string[] {
  const elements = html.matchAll(new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)</${tag}\\s*>`, "gi"))
  return [...elements]
    .filter(([, attributes = "", body]) => body && !/\ssrc\s*=/i.test(attributes))
    .map(([, , body = ""]) => createHash("sha256").update(body, "utf8").digest("base64"))
}
