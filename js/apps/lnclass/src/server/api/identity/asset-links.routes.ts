import { config } from "#server/config.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { alsoAtRailsPath } from "#server/http/protection.ts"

const RELATION = ["delegate_permission/common.handle_all_urls"]

export default (router: Router): void => {
  router.get("/api/.well-known/:file{assetlinks\\.[^/.]+}", open(), alsoAtRailsPath(), (c) => {
    const { apps, certFingerprints } = config().android
    // Sans empreinte, aucune déclaration : Android ne vérifie rien et les liens s'ouvrent dans le navigateur.
    const declared = certFingerprints.length === 0 ? [] : [apps.student, apps.teacher]
    const statements = declared.map(({ packageName }) => ({
      relation: RELATION,
      target: { namespace: "android_app", package_name: packageName, sha256_cert_fingerprints: certFingerprints },
    }))
    return c.json(statements, 200, { "Content-Type": "application/json; charset=utf-8" })
  })
}
