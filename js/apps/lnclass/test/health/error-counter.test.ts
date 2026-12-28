import { expect, test } from "vitest"
import { Collector } from "#server/infrastructure/health/collector.ts"
import { ErrorCounter } from "#server/infrastructure/health/error-counter.ts"

const count = (error: unknown, options: Parameters<ErrorCounter["report"]>[1]) => {
  const collector = new Collector()
  new ErrorCounter({ collector }).report(error, options)
  return collector.drain()
}

test("un signalement compte la classe et la source de l'erreur, rien de son message ni de son contexte", () => {
  const rows = count(new RangeError("élève 0612345678 introuvable (id 4242)"), {
    handled: true,
    severity: "warning",
    context: { user_id: 4242, path: "/eleve/fiches/abc?q=1" },
    source: "application.action_dispatch",
  })
  expect(rows).toMatchObject([{ kind: "error", key: "RangeError@application.action_dispatch", count: 1, failures: 0 }])
})

test("une erreur non traitée est un échec", () => {
  expect(count(new TypeError("x"), { handled: false, source: "application.active_job" })).toMatchObject([
    { key: "TypeError@application.active_job", failures: 1 },
  ])
})

test("une classe anonyme et une source absente donnent encore une clé", () => {
  const Anonymous = (() => class extends Error {})()
  expect(count(new Anonymous("x"), { handled: true })).toMatchObject([{ key: "anonymous@" }])
})

test("le cumul du processus est celui par défaut", () => {
  const collector = Collector.configure({})
  new ErrorCounter().report(new Error("x"), { handled: true })
  expect(collector.drain()).toHaveLength(1)
  Collector.configure({ enabled: () => false })
})
