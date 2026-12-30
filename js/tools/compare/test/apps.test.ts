import { afterEach, expect, it, vi } from "vitest"
import { readConfig } from "../../../apps/lnclass/src/server/config.ts"
import { nodeEnvironment } from "../lib/apps.ts"

afterEach(() => vi.unstubAllEnvs())

it("n'emporte aucun service du dehors, même réglé dans le terminal", () => {
  for (const [name, value] of Object.entries({
    HQ_URL: "https://hq.example",
    HQ_FACTS_SECRET: "x".repeat(32),
    OPENROUTER_API_KEY: "cle",
    VAPID_PUBLIC_KEY: "publique",
    VAPID_PRIVATE_KEY: "privee",
    PUSH_DELIVERY_ENABLED: "true",
    BUCKET_NAME: "photos",
  }))
    vi.stubEnv(name, value)
  const environment = nodeEnvironment("lnclass_cmp_essai")
  const { hq, languageModels, push, storage } = readConfig(environment)
  expect(hq).toBeNull()
  expect(languageModels.apiKey).toBeNull()
  expect(push).toMatchObject({ publicKey: null, privateKey: null, deliveryEnabled: false })
  expect(storage.bucket).toBeNull()
  expect(environment.BUCKET_NAME).toBeUndefined()
  expect(environment.PATH).toBe(process.env.PATH)
})
