import { expect, test } from "vitest"
import { job, read, type Step, step, workflow } from "../src/repository.ts"

const FILE = "repetition.yml"
const SHA_PIN = /^[\w.-]+\/[\w.-]+(\/[\w./-]+)?@[0-9a-f]{40}$/
const SCRIPT = "python3 -I script/hostinger/repetition.py"

type Timed = Step & { "timeout-minutes"?: number }

const rehearsing = workflow(FILE)
const repetition = job(FILE, "repetition")
const steps: Timed[] = repetition.steps ?? []
const building = step(repetition, "Construction")
const checking = step(repetition, "Contrôles avant de construire")
const sending = step(repetition, "Répétition")
const checkouts = steps.filter((one) => one.uses?.startsWith("actions/checkout@"))

test("la répétition ne part qu'à la main, et n'envoie rien par défaut", () => {
  const on = rehearsing.on as { workflow_dispatch: { inputs: { mode: { options: string[]; default: string } } } }
  expect(Object.keys(on)).toEqual(["workflow_dispatch"])
  expect(on.workflow_dispatch.inputs.mode).toMatchObject({ options: ["essai", "repeter", "nettoyer"], default: "essai" })
})

test("une seule tâche, depuis main de ce dépôt, sous l'Environment production", () => {
  expect(Object.keys(rehearsing.jobs)).toEqual(["repetition"])
  expect(repetition.if).toBe("github.repository == 'Lnclassapp/App.Lnclassapp' && github.ref == 'refs/heads/main'")
  expect(repetition.environment).toBe("production")
})

test("les droits sont les plus petits possibles", () => {
  expect(rehearsing.permissions).toEqual({})
  expect(repetition.permissions).toEqual({ contents: "read" })
})

// Le code de Develop est construit sur le VPS : cette tâche ne fait que le demander.
test("les images sont demandées sans aucune clé de la production", () => {
  expect(Object.keys(building.env ?? {}).sort()).toEqual(["GH_DEPLOY_TOKEN", "REVISION"])
  expect(Object.keys(repetition.env ?? {})).toEqual(["HOSTINGER_API_TOKEN"])
  expect(rehearsing.env).toBeUndefined()
})

test("un essai ne construit rien", () => {
  expect(building.if).toBe("inputs.mode == 'repeter'")
})

test("les contrôles passent avant une heure de construction", () => {
  expect(checking.run).toBe(`${SCRIPT} essai "$REVISION"`)
  expect(checking.if).toBe(building.if)
  expect(steps.indexOf(checking)).toBeLessThan(steps.indexOf(building))
  for (const one of steps) expect(one, one.name).not.toHaveProperty("continue-on-error")
})

test("aucun jeton ne reste sur le disque, et seul le code de main est joué", () => {
  expect(checkouts).toHaveLength(1)
  expect(steps[0]).toBe(checkouts[0])
  expect(checkouts[0]?.with).toEqual({ "fetch-depth": 0, "persist-credentials": false })
  for (const one of steps) expect(one.run ?? "", one.name).not.toMatch(/git (checkout|switch|reset|pull)|docker /)
})

test("l'image essayée porte un nom que la production ne sert jamais", () => {
  expect(building.run?.trimEnd().split("\n").at(-1)).toBe(
    'python3 -I script/hostinger/deployer.py construction deploy/hostinger/construction.yaml "$REVISION" lnclass-node lnclass-node-repetition',
  )
  expect(read("script/hostinger/deployer.py")).not.toContain("lnclass-node-repetition")
  expect(read("deploy/hostinger/compose.yaml")).not.toContain("lnclass-node-repetition")
})

test("aucun script n'interpole une expression, chaque action est épinglée", () => {
  const uses = steps.flatMap((one) => one.uses ?? [])
  expect(uses).not.toHaveLength(0)
  for (const use of uses) expect(use).toMatch(SHA_PIN)
  for (const one of steps) expect(one.run ?? "", one.name).not.toContain("${{")
})

test("une répétition n'est jamais annulée par la suivante", () => {
  expect(rehearsing.concurrency).toEqual({ group: "repetition", "cancel-in-progress": false })
})

test("même tuée en route, elle efface sa propre copie juste après", () => {
  const cleaning = steps[steps.indexOf(sending) + 1]
  expect(sending.run).toBe(`${SCRIPT} "$MODE" "$REVISION"`)
  expect(cleaning?.if).toBe("always() && inputs.mode == 'repeter' && env.HOSTINGER_API_TOKEN != ''")
  expect(cleaning?.run).toBe(`${SCRIPT} nettoyer`)
  // Un relancement garde le même run_id : seul run_attempt le distingue.
  expect(sending.env?.REPETITION_RUN).toMatch(/^\$\{\{ github\.run_id \}\}-\$\{\{ github\.run_attempt \}\}$/)
  expect(cleaning?.env?.REPETITION_RUN).toBe(sending.env?.REPETITION_RUN)
})

// La fin du temps d'une tâche l'arrête net ; la fin du temps d'une étape laisse jouer la suivante.
test("le nettoyage garde du temps, quoi qu'aient pris les étapes d'avant", () => {
  const long = steps.filter((one) => one.run?.includes("script/hostinger/"))
  expect(long).toHaveLength(5)
  for (const one of long) expect(one["timeout-minutes"], one.name).toBeGreaterThan(0)
  const together = long.filter((one) => one.if !== "inputs.mode == 'nettoyer'")
  expect(together).toHaveLength(4)
  const minutes = together.reduce((sum, one) => sum + (one["timeout-minutes"] ?? 0), 0)
  expect(repetition["timeout-minutes"]).toBeGreaterThanOrEqual(minutes + 5)
})
