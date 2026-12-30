import { afterEach, expect, it } from "vitest"
import assetLinks from "#server/api/identity/asset-links.routes.ts"
import { config, configure } from "#server/config.ts"
import { testApp, visitor, withDatabase } from "../../../support/index.ts"

withDatabase()
testApp(assetLinks)
afterEach(() => configure(null))
const FINGERPRINTS = [Array(32).fill("AB").join(":"), Array(32).fill("10").join(":")]

function withAndroid(certFingerprints: string[], suffix = ""): void {
  const app = (role: string) => ({ packageName: `com.lnclass.${role}${suffix}`, storeUrl: null })
  configure({ ...config(), android: { apps: { student: app("student"), teacher: app("teacher") }, certFingerprints } })
}
const statement = (package_name: string, sha256_cert_fingerprints: string[]) => ({
  relation: ["delegate_permission/common.handle_all_urls"],
  target: { namespace: "android_app", package_name, sha256_cert_fingerprints },
})

it("CA-9, CA-T7 : sans connexion, les deux applications et leurs empreintes, selon la configuration", async () => {
  withAndroid(FINGERPRINTS, ".recette")
  const { status, json, headers } = await visitor().get("/.well-known/assetlinks.json")
  expect([status, headers.get("Content-Type")]).toEqual([200, "application/json; charset=utf-8"])
  expect(json).toEqual([statement("com.lnclass.student.recette", FINGERPRINTS), statement("com.lnclass.teacher.recette", FINGERPRINTS)])
})

it("CA-9 : sans empreinte, aucune déclaration", async () => {
  withAndroid([])
  expect(await visitor().get("/.well-known/assetlinks.json")).toMatchObject({ status: 200, json: [] })
})
