import type { Context } from "hono"
import { Hono } from "hono"
import type { Asset, Encoding, Site } from "../infrastructure/site.ts"
import { type Env, failure } from "./context.ts"

const SERVER_PATHS = /^\/(api|assets|trial|up)(\/|$)/
const ENCODINGS: readonly Encoding[] = ["br", "gzip"]

export function siteRoutes({ assets }: Pick<Site, "assets">) {
  return new Hono<Env>().get("*", (c) => {
    const { path } = c.req
    const asset = assets.get(path === "/" ? "/index.html" : path) ?? (isScreen(c) ? assets.get("/index.html") : undefined)
    return asset === undefined ? failure(c, 404, "not_found") : serveAsset(c, asset)
  })
}

/** Une adresse de l'app ouverte dans le navigateur. Un fichier absent reste un 404 : servir du HTML à sa place casserait l'app en silence. */
function isScreen(c: Context): boolean {
  const { path } = c.req
  if (SERVER_PATHS.test(path) || path.slice(path.lastIndexOf("/")).includes(".")) return false
  const mode = c.req.header("sec-fetch-mode")
  return mode === undefined ? (c.req.header("accept") ?? "").includes("text/html") : mode === "navigate"
}

function serveAsset(c: Context, asset: Asset) {
  c.header("Cache-Control", asset.immutable ? "public, max-age=31536000, immutable" : "no-cache")
  c.header("ETag", asset.etag)
  c.header("Vary", "Accept-Encoding")
  if (c.req.header("if-none-match")?.includes(asset.etag)) return c.body(null, 304)
  c.header("Content-Type", asset.type)
  const accepted = c.req.header("accept-encoding") ?? ""
  const encoding = ENCODINGS.find((name) => asset.packed[name] !== undefined && accepts(accepted, name))
  if (encoding !== undefined) c.header("Content-Encoding", encoding)
  return c.body((encoding && asset.packed[encoding]) ?? asset.plain)
}

const accepts = (header: string, encoding: Encoding): boolean =>
  header.split(",").some((entry) => {
    const [name, quality] = entry.trim().split(/\s*;\s*q=/i)
    return name === encoding && Number(quality ?? "1") > 0
  })
