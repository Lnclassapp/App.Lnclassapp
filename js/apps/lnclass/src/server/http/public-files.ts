import { existsSync } from "node:fs"
import { serveStatic } from "@hono/node-server/serve-static"
import type { MiddlewareHandler } from "hono"
import type { AppEnv } from "./env.ts"
import { REVALIDATE } from "./protection.ts"

const YEAR = "public, max-age=31536000"
/** Relus à chaque visite : un téléphone installé doit voir leur nouvelle version. En Rails, un contrôleur les rendait. */
const REREAD = /\/(?:service-worker\.js|manifest\.json)$/
/** Les adresses de Rails sans extension, que des téléphones installés demandent déjà. */
const ALIASES: Readonly<Record<string, string>> = { "/service-worker": "/service-worker.js", "/manifest": "/manifest.json" }

/** Les fichiers construits par Vite (dist/client) ; null s'ils manquent. */
export const publicFiles = (root: string): MiddlewareHandler<AppEnv> | null =>
  existsSync(root)
    ? serveStatic({
        root,
        rewriteRequestPath: (path) => ALIASES[path] ?? path,
        onFound: (path, c) => c.header("Cache-Control", REREAD.test(path) ? REVALIDATE : YEAR),
      })
    : null
