import { spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

const SCRIPT = join(import.meta.dirname, "../../deploy/role.ts")

describe("deploy/role.ts : le mot de passe du rôle", () => {
  let folder = ""
  let password = ""

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "lnclass-role-"))
    password = join(folder, "password")
    writeFileSync(join(folder, "db_password"), "fictif")
  })
  afterEach(() => rmSync(folder, { recursive: true, force: true }))

  // Aucune base au port 1 : le programme échoue après avoir écrit le mot de passe, seul sujet de ce test.
  const run = () =>
    spawnSync(process.execPath, [SCRIPT], {
      env: { PGHOST: "127.0.0.1", PGPORT: "1", DB_PASSWORD_FILE: join(folder, "db_password"), ROLE_PASSWORD_FILE: password },
      encoding: "utf8",
    })

  it("remplace le fichier laissé par un démarrage interrompu", () => {
    writeFileSync(`${password}.partiel`, "", { mode: 0o400 })
    expect(run().stderr).toContain("ECONNREFUSED")
    expect(readFileSync(password, "utf8")).toMatch(/^[0-9a-f]{64}$/)
    expect(existsSync(`${password}.partiel`)).toBe(false)
  })

  it("garde le mot de passe déjà écrit", () => {
    run()
    const first = readFileSync(password, "utf8")
    run()
    expect(readFileSync(password, "utf8")).toBe(first)
  })
})
