import { spawnSync } from "node:child_process"
import { basename } from "node:path"
import { expect, test } from "vitest"
import { job, read, type Step, step, tracked, workflow } from "../src/repository.ts"

const FILE = "deploiement.yml"
const REPOSITORY = "Lnclassapp/App.Lnclassapp"
const SHA_PIN = /^[\w.-]+\/[\w.-]+(\/[\w./-]+)?@[0-9a-f]{40}$/
const SECRET = /\$\{\{[^}]*\bsecrets\b/
/** Une expression de GitHub Actions. */
const expression = (text: string) => ["${{", text, "}}"].join(" ")
const NOT_DEVELOP = "github.ref != 'refs/heads/Develop'"

const deployment = workflow(FILE)
const deploiement = job(FILE, "deploiement")
const steps = deploiement.steps ?? []
const deploys = (one: Step) => (one.run ?? "").includes("deployer.py")
const deployers = steps.filter(deploys)
const label = (one: Step) => one.name ?? one.id ?? one.uses
const workflows = tracked(".github/workflows/").filter((path) => /\.ya?ml$/.test(path))

type Inputs = Record<string, { required?: boolean; type?: string; options?: string[]; default?: string }>
const triggers = deployment.on as { push: { branches: string[] }; workflow_dispatch: { inputs: Inputs } }

/** Joue le script de l'étape sans rien envoyer : python3 est remplacé, et PATH est vide pour qu'aucun autre programme ne parte. */
function calls(one: Step, environnement: string): string[] {
  const { status, stdout, stderr } = spawnSync("/bin/bash", ["-ec", `python3() { echo "$*"; }\n${one.run}`], {
    encoding: "utf8",
    env: { PATH: "", ENVIRONNEMENT: environnement, REVISION: "SHA", HOSTINGER_API_TOKEN: "faux", GH_DEPLOY_TOKEN: "faux" },
  })
  expect(status, stderr).toBe(0)
  return stdout.trimEnd().split("\n")
}

test("aucun workflow ne part sur pull_request_target", () => {
  expect(workflows).toContain(`.github/workflows/${FILE}`)
  for (const path of workflows) {
    const on: unknown = workflow(basename(path)).on
    const events = typeof on === "string" ? [on] : Array.isArray(on) ? on : Object.keys(on as object)
    expect(events, path).not.toHaveLength(0)
    expect(events, path).not.toContain("pull_request_target")
  }
})

test("seuls un push sur Develop ou main et un lancement à la main déploient", () => {
  expect(Object.keys(triggers).sort()).toEqual(["push", "workflow_dispatch"])
  expect([...triggers.push.branches].sort()).toEqual(["Develop", "main"])
  expect(triggers.workflow_dispatch.inputs.sha).toMatchObject({ required: true, type: "string" })
})

test("une fusion ne bascule pas la production, n'arrête pas Rails et n'ouvre pas HQ", () => {
  const { sert, rails, hq } = triggers.workflow_dispatch.inputs
  expect(sert).toMatchObject({ options: ["inchangé", "rails", "node"], default: "inchangé" })
  expect(rails).toMatchObject({ options: ["inchangé", "allumé", "arrêté"], default: "inchangé" })
  expect(hq).toMatchObject({ options: ["inchangé", "ouvert", "coupé"], default: "inchangé" })
})

test("le dry-run et le déploiement reçoivent les mêmes choix", () => {
  const { env } = step(deploiement, "Déploiement")
  expect(step(deploiement, "Dry-run").env).toEqual(env)
  expect(env).toMatchObject({
    SERVED_BY: expression("inputs.sert != 'inchangé' && inputs.sert || ''"),
    RAILS_REPLICAS: expression("inputs.rails == 'arrêté' && '0' || inputs.rails == 'allumé' && '1' || ''"),
    HQ: expression("inputs.hq == 'coupé' && '0' || inputs.hq == 'ouvert' && '1' || ''"),
  })
})

test("aucun droit pour le workflow, lecture seule pour la tâche", () => {
  expect(deployment.permissions).toEqual({})
  expect(deploiement.permissions).toEqual({ contents: "read", actions: "read" })
})

test("un déploiement à la fois par branche, jamais annulé", () => {
  expect(deployment.concurrency).toEqual({ group: `deploiement-${expression("github.ref_name")}`, "cancel-in-progress": false })
})

// github.ref, jamais ref_name : un tag nommé « main » n'atteint pas la production.
test("l'Environment suit la branche, et la tâche reste dans ce dépôt", () => {
  expect(deploiement.environment).toBe(expression("github.ref == 'refs/heads/main' && 'production' || 'develop'"))
  expect(deploiement.if).toBe(
    `github.repository == '${REPOSITORY}' && contains(fromJSON('["refs/heads/Develop","refs/heads/main"]'), github.ref)`,
  )
})

// Le dépôt a changé de nom fin décembre 2026 : une garde restée sur l'ancien nom saute sa tâche sans erreur.
test("chaque garde de workflow et la source des images nomment ce dépôt", () => {
  const guards = workflows.flatMap((path) => [...read(path).matchAll(/github\.repository == '([^']+)'/g)].map((found) => found[1]))
  const source = read("deploy/hostinger/construction.yaml")
  const sources = [...source.matchAll(/api\.github\.com\/repos\/([^/]+\/[^/]+)\/tarball/g)].map((found) => found[1])
  expect(guards.length).toBeGreaterThanOrEqual(5)
  expect(new Set(guards)).toEqual(new Set([REPOSITORY]))
  expect(sources.length).toBeGreaterThanOrEqual(1)
  expect(new Set(sources)).toEqual(new Set([REPOSITORY]))
})

test("chaque action est épinglée par un commit complet", () => {
  const uses = steps.flatMap((one) => one.uses ?? [])
  expect(uses).not.toHaveLength(0)
  for (const use of uses) expect(use).toMatch(SHA_PIN)
})

test("la production exige la preuve de l'arbre avant tout appel au VPS", () => {
  const proof = step(deploiement, "Preuve de l'arbre")
  const refusal = step(deploiement, "Refus sans preuve")
  expect(proof).toMatchObject({ id: "preuve", if: NOT_DEVELOP, run: 'ruby script/ci/tested_tree "$REVISION"' })
  expect(refusal.if).toBe(`${NOT_DEVELOP} && steps.preuve.outputs.tested != 'true'`)
  expect(refusal.run?.trimEnd().split("\n").at(-1)).toBe("exit 1")
  expect(steps.indexOf(proof)).toBeLessThan(steps.indexOf(refusal))
  expect(steps.indexOf(refusal)).toBeLessThan(steps.findIndex(deploys))
})

// Un « if: always() » ou un « continue-on-error » enverrait au VPS malgré le refus.
test("aucune étape ne passe outre un refus", () => {
  expect(deployers).not.toHaveLength(0)
  for (const one of deployers) expect(one, label(one)).not.toHaveProperty("if")
  for (const one of steps) expect(one, label(one)).not.toHaveProperty("continue-on-error")
})

test("production : deux images puis le site ; develop : Rails seul puis son site ; le dry-run joue d'abord les mêmes appels", () => {
  expect(deployers.map(label)).toEqual(["Dry-run", "Construction", "Déploiement"])
  const [dryRun, ...real] = deployers as [Step, ...Step[]]
  const script = "-I script/hostinger/deployer.py"
  const build = `${script} construction deploy/hostinger/construction.yaml SHA lnclass-app`
  const expected = {
    production: [`${build} lnclass-node`, `${script} deploy/hostinger/compose.yaml SHA`],
    develop: [build, `${script} test deploy/hostinger/test.yaml develop SHA`],
  }
  for (const [environnement, sent] of Object.entries(expected)) {
    expect(calls(dryRun, environnement)).toEqual(sent.map((call) => `${call} --dry-run`))
    expect(real.flatMap((one) => calls(one, environnement))).toEqual(sent)
  }
})

test("aucun script n'interpole une expression", () => {
  expect(steps).not.toHaveLength(0)
  for (const one of steps) expect(one.run ?? "", label(one)).not.toContain("${{")
})

test("les secrets n'atteignent que les étapes qui appellent deployer.py", () => {
  const { jobs, ...top } = deployment
  const { steps: _, ...outside } = deploiement
  expect(JSON.stringify(top)).not.toMatch(SECRET)
  expect(JSON.stringify(outside)).not.toMatch(SECRET)
  expect(deploiement.secrets).toBeUndefined()
  for (const { env = {}, ...rest } of steps) {
    expect(SECRET.test(JSON.stringify(env)), label(rest)).toBe(deploys(rest))
    expect(JSON.stringify(rest), label(rest)).not.toMatch(SECRET)
  }
})

test("la tâche s'arrête au bout de 100 minutes au plus", () => {
  expect(deploiement["timeout-minutes"]).toBeGreaterThanOrEqual(1)
  expect(deploiement["timeout-minutes"]).toBeLessThanOrEqual(100)
})

// GitHub refuse la publication des images : elles sont construites sur le VPS, là où elles servent.
test("GitHub ne construit et ne publie aucune image", () => {
  expect(Object.keys(deployment.jobs)).toEqual(["deploiement"])
  expect(JSON.stringify(deployment)).not.toMatch(/ghcr|packages|docker[ /]/)
})
