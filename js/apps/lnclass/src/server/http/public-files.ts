import { existsSync } from "node:fs"
import { serveStatic } from "@hono/node-server/serve-static"
import type { MiddlewareHandler } from "hono"
import type { AppEnv } from "./env.ts"
import { REVALIDATE } from "./protection.ts"

const YEAR = "public, max-age=31536000"
/** Relus à chaque visite : un téléphone installé doit voir leur nouvelle version. En Rails, un contrôleur les rendait. */
const REREAD = /\/(?:service-worker\.js|manifest\.json)$/
const RAILS_PREFIX = "/assets/"
/** Les adresses de Rails sans extension, que des téléphones installés demandent déjà. */
const ALIASES: Readonly<Record<string, string>> = { "/service-worker": "/service-worker.js", "/manifest": "/manifest.json" }

/**
 * Les fichiers construits par Vite (dist/client) ; null s'ils manquent. `railsAssets` : le dossier public/assets laissé par Rails, lu
 * seulement pour ce que Vite n'a pas construit (une page restée ouverte, l'image d'aperçu d'un article déjà partagé).
 */
export function publicFiles(root: string, railsAssets: string | null = null): MiddlewareHandler<AppEnv> | null {
  if (!existsSync(root)) return null
  const own = serveStatic<AppEnv>({
    root,
    rewriteRequestPath: (path) => ALIASES[path] ?? path,
    onFound: (path, c) => c.header("Cache-Control", REREAD.test(path) ? REVALIDATE : YEAR),
  })
  if (railsAssets === null || !existsSync(railsAssets)) return own
  const old = serveStatic<AppEnv>({
    root: railsAssets,
    rewriteRequestPath: (path) => path.slice(RAILS_PREFIX.length - 1),
    onFound: (_path, c) => c.header("Cache-Control", YEAR),
  })
  return async (c, next) => {
    let found: Response | undefined
    const answer = await own(c, async () => {
      found = (c.req.path.startsWith(RAILS_PREFIX) ? await old(c, next) : await next()) ?? undefined
    })
    return answer ?? found
  }
}
