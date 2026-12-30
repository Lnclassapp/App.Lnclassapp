import { spawnSync } from "node:child_process"
import { expect, test } from "vitest"
import { ROOT, read, tracked } from "../src/repository.ts"

const FOLDER = "test/script/hostinger/"
const MINUTE = 60_000
const files = tracked(FOLDER).filter((path) => path.endsWith("_test.py"))

test("les tests du déploiement et de la répétition sont là", () => {
  expect(files).toEqual(expect.arrayContaining([`${FOLDER}deployer_test.py`, `${FOLDER}repetition_test.py`]))
})

// -B : aucun __pycache__ laissé dans script/hostinger.
test.each(files)("%s : tout est joué et vert", { timeout: MINUTE + 5_000 }, (file) => {
  const { error, status, stderr } = spawnSync("python3", ["-I", "-B", file], { cwd: ROOT, encoding: "utf8", timeout: MINUTE })
  expect(error, "python3 manque ou ne répond pas").toBeUndefined()
  expect(status, stderr).toBe(0)

  const written = read(file).match(/^ +def test_/gm)?.length ?? 0
  const played = Number(stderr.match(/^Ran (\d+) tests? in /m)?.[1] ?? 0)
  expect(written).toBeGreaterThan(0)
  expect(played, "un test écrit n'est pas joué").toBeGreaterThanOrEqual(written)
  expect(stderr, "un test est sauté").toMatch(/^OK$/m)
})
