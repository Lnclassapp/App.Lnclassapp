// Les parcours de l'essai dans un vrai Chromium. `node e2e/run.ts [mot]` : seulement les parcours dont le nom contient ce mot.
import { strict as assert } from "node:assert"
import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { type Stage as Server, startStage } from "../../api/test/stage.ts"
import { createPhone, type Phone } from "./phone.ts"
import { scenarios } from "./scenarios.ts"

const APP = join(dirname(fileURLToPath(import.meta.url)), "..")
export const FIRST = join(APP, "dist-app/client")
export const SECOND = join(APP, "dist-next/client")

export type Stage = { phone: Phone; server: Server; second: string }

const wanted = process.argv[2] ?? ""
if (!existsSync(FIRST)) throw new Error("construis d'abord l'app : pnpm build")
if (!existsSync(SECOND)) {
  const env = { ...process.env, OUT_DIR: "dist-next", APP_VERSION: "suivante" }
  execFileSync("pnpm", ["build"], { cwd: APP, env, stdio: "ignore" })
}

let failed = 0
for (const [name, play] of Object.entries(scenarios).filter(([title]) => title.includes(wanted))) {
  const server = await startStage(FIRST)
  const phone = createPhone()
  const started = Date.now()
  try {
    await play({ phone, server, second: SECOND })
    assert.deepEqual(phone.problems, [], "erreurs vues dans la console")
    assert.deepEqual(server.problems, [], "erreurs au journal du serveur")
    console.log(`ok    ${name} (${((Date.now() - started) / 1000).toFixed(1)} s)`)
  } catch (error) {
    failed += 1
    console.log(`RATÉ  ${name}\n`, error)
  } finally {
    await phone.throwAway()
    await server.throwAway()
  }
}
process.exit(failed === 0 ? 0 : 1)
