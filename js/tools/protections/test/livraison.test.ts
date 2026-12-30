import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "vitest"
import { type Job, job, step, workflow } from "../src/repository.ts"

const FILE = "promotion.yml"
const SECRET = /\$\{\{[^}]*\bsecrets\b/
/** Une expression de GitHub Actions. */
const expression = (text: string) => ["${{", text, "}}"].join(" ")
const HEAD = "a".repeat(40)
const DEPLOYED = "b".repeat(40)

const promotion = workflow(FILE)
const triggers = promotion.on as {
  workflow_run: { workflows: string[]; types: string[]; branches: string[] }
  workflow_dispatch: { inputs: { essai: { default: boolean } } }
}
const jobs = Object.entries(promotion.jobs)
const commands = (of: Job) => (of.steps ?? []).flatMap((one) => (one.run ?? "").split("\n")).filter((line) => !/^\s*#/.test(line))

type Case = { compare: string; suspended?: boolean; rehearsal?: boolean; deployed?: string }

/** Joue le choix du candidat avec un faux gh : rend le statut et ce que les tâches suivantes liront. */
function candidate({ compare, suspended = false, rehearsal = false, deployed = "" }: Case) {
  const folder = mkdtempSync(join(tmpdir(), "candidat-"))
  const output = join(folder, "output")
  writeFileSync(output, "")
  const gh = `gh() { case "$2" in */compare/main...*) echo "$COMPARE" ;; */commits/Develop) echo ${HEAD} ;; *) exit 9 ;; esac; }`
  try {
    const { status } = spawnSync("/bin/bash", ["-ec", `${gh}\n${step(job(FILE, "candidat"), "candidat").run}`], {
      env: {
        PATH: process.env.PATH,
        GITHUB_OUTPUT: output,
        GITHUB_REPOSITORY: "o/r",
        COMPARE: compare,
        SUSPENDUE: String(suspended),
        ESSAI: String(rehearsal),
        DEPLOYED_SHA: deployed,
      },
    })
    return { status, output: readFileSync(output, "utf8").trim() }
  } finally {
    rmSync(folder, { recursive: true })
  }
}

test("la promotion suit le déploiement de Develop, une à la fois", () => {
  expect(Object.keys(triggers).sort()).toEqual(["workflow_dispatch", "workflow_run"])
  expect(triggers.workflow_run).toEqual({ workflows: ["Déploiement"], types: ["completed"], branches: ["Develop"] })
  expect(workflow("deploiement.yml").name).toBe("Déploiement")
  expect(promotion.concurrency).toEqual({ group: "promotion", "cancel-in-progress": false })
  expect(promotion.permissions).toEqual({})
})

test("seul un déploiement réussi de ce dépôt désigne un candidat", () => {
  expect(job(FILE, "candidat").if).toBe(
    "github.repository == 'Lnclassapp/App.Lnclassapp' && (github.event_name == 'workflow_dispatch' || " +
      "(github.event.workflow_run.conclusion == 'success' && github.event.workflow_run.event == 'push'))",
  )
  expect(step(job(FILE, "candidat"), "candidat").env).toMatchObject({
    DEPLOYED_SHA: expression("github.event.workflow_run.head_sha"),
    SUSPENDUE: expression("vars.PROMOTION_SUSPENDUE"),
    ESSAI: expression("inputs.essai"),
  })
})

test("le candidat est le commit déployé, sinon la tête de Develop", () => {
  expect(candidate({ compare: "3 0", deployed: DEPLOYED })).toEqual({ status: 0, output: `sha=${DEPLOYED}` })
  expect(candidate({ compare: "3 0" })).toEqual({ status: 0, output: `sha=${HEAD}` })
})

test("suspendue, seule la répétition part", () => {
  expect(candidate({ compare: "3 0", suspended: true })).toEqual({ status: 0, output: "" })
  expect(candidate({ compare: "3 0", suspended: true, rehearsal: true })).toEqual({ status: 0, output: `sha=${HEAD}` })
})

test("main en avance sur Develop arrête tout ; main à jour ne promeut rien", () => {
  expect(candidate({ compare: "3 1" })).toEqual({ status: 1, output: "" })
  expect(candidate({ compare: "0 0" })).toEqual({ status: 0, output: "" })
})

test("la suite complète puis la fumée passent avant main", () => {
  expect(Object.keys(promotion.jobs)).toEqual(["candidat", "ci", "fumee", "production", "arret"])
  expect(job(FILE, "ci")).toMatchObject({
    needs: "candidat",
    if: "needs.candidat.outputs.sha != ''",
    uses: "./.github/workflows/ci.yml",
    with: { sha: expression("needs.candidat.outputs.sha"), complet: true, preuve: true },
  })
  expect(job(FILE, "candidat").outputs).toEqual({ sha: expression("steps.candidat.outputs.sha") })
  const fumee = job(FILE, "fumee")
  expect(fumee.needs).toEqual(["candidat", "ci"])
  // Un « if » avec always() jouerait la suite malgré une ci rouge.
  expect(fumee.if).toBeUndefined()
  expect(commands(fumee)).toContain("ruby script/fumee/verifier https://develop.lnclass.com")
  expect(job(FILE, "production").needs).toEqual(["candidat", "ci", "fumee"])
  for (const [name, one] of jobs) {
    for (const part of [one, ...(one.steps ?? [])]) expect(part, name).not.toHaveProperty("continue-on-error")
  }
})

test("une répétition ne touche pas main", () => {
  expect(job(FILE, "production").if).toBe(expression("!inputs.essai"))
  expect(triggers.workflow_dispatch.inputs.essai.default).toBe(false)
})

test("main avance sur le candidat sans jamais réécrire l'historique", () => {
  const moving = step(job(FILE, "production"), "main avance sur le candidat")
  expect(moving.env?.SHA).toBe(expression("needs.candidat.outputs.sha"))
  const moves = commands(job(FILE, "production")).filter((line) => /git\/refs|git push/.test(line))
  expect(moves).toEqual(['gh api -X PATCH "repos/$GITHUB_REPOSITORY/git/refs/heads/main" -f sha="$SHA" -F force=false --jq .object.sha'])
})

test("un rouge, où qu'il soit, est signalé", () => {
  const arret = job(FILE, "arret")
  expect(arret.if).toBe(expression("failure()"))
  expect(arret.needs).toEqual(["candidat", "ci", "fumee", "production"])
  expect(arret.permissions).toEqual({ issues: "write" })
})

test("la clé de livraison reste dans la tâche production, sous l'Environment promotion", () => {
  const production = job(FILE, "production")
  expect(production.environment).toBe("promotion")
  expect(production.permissions).toEqual({})
  const { jobs: _, ...top } = promotion
  expect(JSON.stringify(top)).not.toMatch(SECRET)
  expect(jobs.filter(([, one]) => SECRET.test(JSON.stringify(one))).map(([name]) => name)).toEqual(["production"])
  expect(jobs.filter(([, one]) => one.secrets || (one.environment && one !== promotion.jobs.production))).toEqual([])
})

test("les autres tâches de la promotion ne font que lire", () => {
  expect(job(FILE, "candidat").permissions).toEqual({ contents: "read" })
  expect(job(FILE, "fumee").permissions).toEqual({ contents: "read" })
  expect(new Set(Object.values(job(FILE, "ci").permissions ?? {}))).toEqual(new Set(["read"]))
})

test("aucun script de la promotion n'interpole une expression", () => {
  const steps = jobs.flatMap(([, one]) => one.steps ?? [])
  expect(steps).not.toHaveLength(0)
  for (const one of steps) expect(one.run ?? "", one.name ?? one.id).not.toContain("${{")
})

test("le suivi des livraisons ne fait que lire, à heure fixe ou à la main", () => {
  const follow = workflow("suivi-livraison.yml")
  expect(Object.keys(follow.on).sort()).toEqual(["schedule", "workflow_dispatch"])
  expect(new Set(Object.values(follow.permissions ?? {}))).toEqual(new Set(["read"]))
  expect(Object.keys(follow.jobs)).toEqual(["releve"])
  const releve = job("suivi-livraison.yml", "releve")
  expect(releve.permissions).toBeUndefined()
  const checkouts = (releve.steps ?? []).filter((one) => one.uses?.startsWith("actions/checkout@"))
  expect(checkouts.map((one) => one.with?.["persist-credentials"])).toEqual([false])
})
