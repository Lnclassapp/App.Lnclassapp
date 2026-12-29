import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, describe, expect, it, vi } from "vitest"

const reference = mkdtempSync(join(tmpdir(), "lnclass-files-"))
mkdirSync(join(reference, "storage"))
writeFileSync(join(reference, "storage/photo"), "graine")
execFileSync("tar", ["-czf", join(reference, "lnclass_ref.storage.tgz"), "-C", reference, "storage"])
vi.stubEnv("LNCLASS_REF", reference)
const { dropFiles, fillFiles, storageOf, sweepFiles } = await import("../lib/files.ts")

afterAll(() => {
  vi.unstubAllEnvs()
  rmSync(reference, { recursive: true })
})

describe("fichiers d'une copie", () => {
  it("rend une photo effacée, sans toucher ni aux autres fichiers ni à la graine", () => {
    fillFiles("lnclass_cmp_p1_a")
    const storage = storageOf("lnclass_cmp_p1_a")
    rmSync(join(storage, "photo"))
    writeFileSync(join(storage, "envoi"), "nouveau")
    expect(existsSync(join(reference, "storage/photo"))).toBe(true)
    fillFiles("lnclass_cmp_p1_a")
    expect(readFileSync(join(storage, "photo"), "utf8")).toBe("graine")
    expect(readFileSync(join(storage, "envoi"), "utf8")).toBe("nouveau")
  })

  it("efface les dossiers des exécutions mortes, et eux seuls", () => {
    for (const name of ["lnclass_cmp_p2_a", "lnclass_cmp_p3_b", "lnclass_cmp_idle"]) fillFiles(name)
    sweepFiles((pid) => pid === 3)
    expect(["lnclass_cmp_p2_a", "lnclass_cmp_p3_b", "lnclass_cmp_idle"].map((name) => existsSync(storageOf(name)))).toEqual([
      false,
      true,
      true,
    ])
    dropFiles("lnclass_cmp_p3_b")
    expect(existsSync(storageOf("lnclass_cmp_p3_b"))).toBe(false)
  })
})
