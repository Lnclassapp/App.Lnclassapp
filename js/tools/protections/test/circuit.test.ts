import { spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "vitest"
import { contexts, type Job, job, listed, present, step, type Workflow, workflow } from "../src/repository.ts"

const SUITE = "./.github/workflows/essai-js.yml"
const BEFORE_PRODUCTION = "${" + "{ inputs.preuve || github.base_ref == 'main' }}"
const pr = workflow("pr.yml")
const ci = workflow("ci.yml")
const suite = workflow("essai-js.yml")
const jobs = Object.entries({ pr, ci, suite }).flatMap(([file, one]) =>
  Object.entries(one.jobs).map(([key, value]) => [`${file} · ${key}`, value] as const),
)

/** Joue le verdict d'une tâche : son code de sortie, et la preuve publiée ou non. */
function verdict(run: string | undefined, env: Record<string, string>) {
  if (!run) throw new Error("pas de verdict à jouer")
  const folder = mkdtempSync(join(tmpdir(), "verdict-"))
  const output = join(folder, "output")
  writeFileSync(output, "")
  try {
    const { status } = spawnSync("/bin/bash", ["-e", "-o", "pipefail", "-c", run], {
      env: { PATH: process.env.PATH, GITHUB_OUTPUT: output, RUNNER_TEMP: folder, ...env },
      encoding: "utf8",
    })
    const proof = readFileSync(output, "utf8").split("\n").includes("proof=true")
    return { green: status === 0, proof: proof && existsSync(join(folder, "ci-tree")) }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

const needs = (one?: Job) => [one?.needs ?? []].flat()
const triggers = (one: Workflow) => one.on as Record<string, Record<string, unknown>>

// --- La PR vers Develop ---

const prVerdict = (env: Record<string, string>) =>
  verdict(job("pr.yml", "pr").steps?.[0]?.run, {
    NIVEAU: "pr",
    NIVEAU_RESULT: "success",
    RAILS_NEEDED: "false",
    JS_NEEDED: "true",
    CONTROLES: "skipped",
    SYSTEME: "skipped",
    COMPLET: "skipped",
    JS: "success",
    ...env,
  }).green

test("une PR de TypeScript seul passe avec ses tests, sans ceux de Rails", () => {
  expect(prVerdict({})).toBe(true)
})

test.each(["failure", "cancelled", "skipped", ""])("une PR est refusée quand ses tests TypeScript sont « %s »", (JS) => {
  expect(prVerdict({ JS })).toBe(false)
  expect(prVerdict({ JS, RAILS_NEEDED: "true", CONTROLES: "success", SYSTEME: "success" })).toBe(false)
})

test("une PR dont le contexte est inconnu est refusée", () => {
  expect(prVerdict({ NIVEAU_RESULT: "failure" })).toBe(false)
  expect(prVerdict({ JS_NEEDED: "", JS: "skipped" })).toBe(false)
  expect(prVerdict({ RAILS_NEEDED: "" })).toBe(false)
})

test("une PR qui touche Rails attend aussi les tests de Rails", () => {
  const rails = { RAILS_NEEDED: "true", CONTROLES: "success", SYSTEME: "success" }
  expect(prVerdict(rails)).toBe(true)
  expect(prVerdict({ ...rails, JS_NEEDED: "false", JS: "skipped" })).toBe(true)
  expect(prVerdict({ ...rails, CONTROLES: "failure" })).toBe(false)
  expect(prVerdict({ ...rails, SYSTEME: "failure" })).toBe(false)
  expect(prVerdict({ ...rails, NIVEAU: "complet" })).toBe(false)
})

test("le verdict de la PR lit le résultat de chaque suite", () => {
  const one = job("pr.yml", "pr")
  expect(needs(one)).toEqual(expect.arrayContaining(["niveau", "controles", "systeme", "complet", "js"]))
  expect(one.steps?.[0]?.env).toMatchObject({
    JS: "${" + "{ needs.js.result }}",
    JS_NEEDED: "${" + "{ needs.niveau.outputs.js }}",
    RAILS_NEEDED: "${" + "{ needs.niveau.outputs.rails }}",
    NIVEAU_RESULT: "${" + "{ needs.niveau.result }}",
  })
  expect(one.if).toContain("!cancelled()")
  expect(one.if).not.toContain("needs.js")
})

test("le contexte de la PR vient de script/ci/contexte, comparé à Develop", () => {
  const one = step(job("pr.yml", "niveau"), "contexte")
  expect(one.run?.trim()).toBe("script/ci/contexte")
  expect(one.env?.BASE).toBe("origin/Develop")
  expect(one.if).toBeUndefined()
  expect(job("pr.yml", "niveau").steps?.some((other) => "continue-on-error" in other)).toBe(false)
})

// --- Avant la production ---

const ciVerdict = (env: Record<string, string>) =>
  verdict(step(job("ci.yml", "ci"), "verdict").run, {
    PLAN: "success",
    CODE: "false",
    UNIT: "skipped",
    COVERAGE: "skipped",
    SYSTEM: "skipped",
    LESSONS: "false",
    SCREENS: "false",
    LECONS: "skipped",
    RAILS_PROVEN: "true",
    JS_NEEDED: "true",
    JS: "success",
    ...env,
  })

test("une livraison de TypeScript seul passe avec ses tests et la dernière preuve de Rails", () => {
  expect(ciVerdict({})).toEqual({ green: true, proof: true })
})

test.each(["failure", "cancelled", "skipped", ""])("sans tests TypeScript verts (« %s »), rien ne part en production", (JS) => {
  expect(ciVerdict({ JS })).toEqual({ green: false, proof: false })
  const rails = { CODE: "true", UNIT: "success", COVERAGE: "success", SYSTEM: "success", RAILS_PROVEN: "false" }
  expect(ciVerdict(rails)).toEqual({ green: true, proof: true })
  expect(ciVerdict({ ...rails, JS })).toEqual({ green: false, proof: false })
})

test("sans preuve de Rails ni tests de Rails, rien ne part en production", () => {
  expect(ciVerdict({ RAILS_PROVEN: "false" })).toEqual({ green: false, proof: false })
  expect(ciVerdict({ RAILS_PROVEN: "" })).toEqual({ green: false, proof: false })
  expect(ciVerdict({ CODE: "true", UNIT: "failure", SYSTEM: "success" }).green).toBe(false)
  expect(ciVerdict({ PLAN: "failure" }).green).toBe(false)
})

test("la suite TypeScript entière est appelée avant toute production, et son résultat est lu", () => {
  const one = job("ci.yml", "js")
  expect(one).toMatchObject({ uses: SUITE, if: BEFORE_PRODUCTION, with: { sha: "${" + "{ inputs.sha }}", complet: true } })
  expect(needs(job("ci.yml", "ci"))).toContain("js")
  expect(step(job("ci.yml", "ci"), "verdict").env).toMatchObject({
    JS: "${" + "{ needs.js.result }}",
    JS_NEEDED: BEFORE_PRODUCTION,
  })
  expect(job("ci.yml", "ci").if).not.toContain("needs.js")
})

test("la preuve de l'arbre n'est publiée que sur un verdict vert, avant la production", () => {
  const publish = step(job("ci.yml", "ci"), "Publish the proof of the tested tree")
  expect(publish.if).toBe("steps.verdict.outputs.proof == 'true' && (inputs.preuve || github.base_ref == 'main')")
  const everywhere = jobs.flatMap(([, one]) => one.steps ?? []).filter((one) => JSON.stringify(one.with ?? {}).includes("ci-tree"))
  expect(everywhere).toEqual([publish])
})

// --- La suite TypeScript ---

test("la suite TypeScript n'est jamais lancée seule : la PR et la livraison l'appellent", () => {
  expect(Object.keys(triggers(suite))).toEqual(["workflow_call"])
  expect(job("pr.yml", "js")).toMatchObject({ uses: SUITE, if: "needs.niveau.outputs.js == 'true'" })
})

test("chaque tâche de la suite teste le commit demandé", () => {
  for (const [key, one] of Object.entries(suite.jobs)) {
    const checkouts = (one.steps ?? []).filter((each) => each.uses?.startsWith("actions/checkout@"))
    expect(
      checkouts.map((each) => each.with?.ref),
      key,
    ).toEqual(["${" + "{ inputs.sha }}"])
    expect(one.if, key).toBeUndefined()
  }
})

test("les protections et la base sont jouées à chaque appel", () => {
  const one = job("essai-js.yml", "js")
  const parts = (one.strategy as { matrix: { part: string[] } }).matrix.part
  expect(parts).toEqual(expect.arrayContaining(["packages", "tools", "trial"]))
  const plays = (one.steps ?? []).filter((each) => /--if-present run (types|test)\b/.test(each.run ?? ""))
  // Mot pour mot : un « || true » ajouté rendrait la suite toujours verte.
  const all = 'pnpm --filter "./${' + '{ matrix.part }}/*" --if-present run'
  const shard = "${" + "{ matrix.shard && format('--shard={0}', matrix.shard) }}"
  expect(plays.map((each) => each.run)).toEqual([`${all} types`, `${all} test --testTimeout=20000 ${shard}`])
  for (const each of plays) expect(each.if).toBeUndefined()
  for (const folder of ["js/tools/protections", "js/packages/db"]) {
    const { scripts } = JSON.parse(readFileSync(join(import.meta.dirname, "../../../..", folder, "package.json"), "utf8"))
    expect(scripts.test, folder).toBe("vitest run")
    expect(scripts.types, folder).toMatch(/^tsc\b/)
  }
})

test("avant la production, les preuves entre Rails et Node sont toutes jouées", () => {
  const proofs = step(job("essai-js.yml", "rails"), "preuves")
  expect(proofs.env?.COMPLET).toBe("${" + "{ inputs.complet }}")
  const play = (COMPLET: string, changed = "js/apps/lnclass/src/une-page.ts") => {
    const folder = mkdtempSync(join(tmpdir(), "preuves-"))
    const output = join(folder, "output")
    writeFileSync(output, "")
    try {
      const git = `git() { echo ${changed}; }`
      spawnSync("/bin/bash", ["-ec", `${git}\n${proofs.run}`], {
        env: { PATH: process.env.PATH, GITHUB_OUTPUT: output, BASE: "origin/Develop", COMPLET },
      })
      return readFileSync(output, "utf8").trim().split("\n")
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  }
  expect(play("true")).toEqual(["schema=true", "cookies=true", "some=true"])
  expect(play("false")).toEqual(["schema=false", "cookies=false", "some=false"])
  // Ce que Node relit de Rails : ses signatures et ses empreintes. Le fichier rejoue la preuve, et la suite avec elle.
  const app = readFileSync(join(import.meta.dirname, "../../../packages/rails-compat/test/rails/app.rb"), "utf8")
  const shared = [...app.matchAll(/"(app\/[\w/]+\.rb)"/g)].map(([, path]) => path as string)
  expect(shared).toContain("app/infrastructure/repositories/assessment/offline_pack_signer.rb")
  for (const path of shared) {
    expect(play("false", path), path).toEqual(["schema=false", "cookies=true", "some=true"])
    expect(listed(contexts.typescript, path), path).toBe(true)
  }
})

// --- Droits et durée ---

test("aucun test ne reçoit de secret ni de droit d'écriture", () => {
  for (const [name, one] of [...jobs, ["pr", pr], ["ci", ci], ["suite", suite]] as const) {
    expect(JSON.stringify(one), name).not.toMatch(/\bsecrets\b/)
    const rights = Object.values(typeof one.permissions === "string" ? { all: one.permissions } : (one.permissions ?? {}))
    expect(
      rights.filter((right) => right !== "read" && right !== "none"),
      name,
    ).toEqual([])
  }
  for (const one of [pr, ci, suite]) expect(one.permissions).toBeDefined()
  for (const one of [pr, ci]) expect(Object.keys(triggers(one))).not.toContain("pull_request_target")
})

test("aucune tâche ne dépasse 5 minutes ni n'avale un échec", () => {
  for (const [name, one] of jobs) {
    expect(JSON.stringify(one), name).not.toContain("continue-on-error")
    if (one.uses) continue
    expect(one["timeout-minutes"], name).toBeGreaterThan(0)
    expect(one["timeout-minutes"], name).toBeLessThanOrEqual(5)
  }
})

// --- Les listes de fichiers ---

test("chaque entrée de contextes.yml existe encore", () => {
  const entries = Object.values(contexts).flat()
  expect(entries.filter((entry) => !present(entry))).toEqual([])
  expect(contexts.sauf.filter((entry) => !listed(contexts.hors_rails, entry))).toEqual([])
})

test("la base, les images, les déploiements et le circuit rejouent les tests TypeScript", () => {
  for (const path of [
    "db/schema.rb",
    "db/migrate/20260101000000_exemple.rb",
    "Dockerfile",
    "bin/docker-entrypoint",
    "deploy/hostinger/compose.yaml",
    ".github/workflows/deploiement.yml",
    "script/ci/contextes.yml",
    "script/hostinger/deployer.py",
    "js/apps/lnclass/package.json",
    // Ce que l'application Node lit de Rails, à la construction ou dans ses tests.
    "app/views/communication/messages/illustrations/_exam.html.erb",
    "config/schemas/lnclass.course-tree.v3.json",
    "leçons/edhc/lot-1/3eme__edhc__les-devoirs-des-parents.json",
    "vendor/lnclass-icons/24/outline/ruler.svg",
  ]) {
    expect(listed(contexts.typescript, path), path).toBe(true)
  }
})

test("rien du code de Rails ni de la base n'est déclaré hors de Rails", () => {
  for (const path of ["app/models/x.rb", "db/schema.rb", "config/routes.rb", "Gemfile.lock", "Dockerfile", "lib/x.rb", "test/x_test.rb"]) {
    expect(listed(contexts.hors_rails, path), path).toBe(false)
  }
  for (const path of ["ci.yml", "pr.yml"]) expect(listed(contexts.hors_rails, `.github/workflows/${path}`), path).toBe(false)
})
