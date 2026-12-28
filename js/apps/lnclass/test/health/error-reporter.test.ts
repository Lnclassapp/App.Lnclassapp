import { expect, onTestFinished, test, vi } from "vitest"
import { type ErrorSubscriber, errorReporter } from "#server/infrastructure/health/error-reporter.ts"

const subscribe = (report: ErrorSubscriber["report"]) => {
  const subscriber = { report }
  errorReporter.subscribe(subscriber)
  onTestFinished(() => errorReporter.unsubscribe(subscriber))
}

test("les valeurs par défaut de Rails, et une erreur signalée une seule fois, sa cause avec elle", () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined)
  const report = vi.fn()
  subscribe(report)
  const cause = new Error("cause")
  const error = new Error("a", { cause })
  errorReporter.report(error)
  errorReporter.report(error)
  errorReporter.report(cause)
  errorReporter.report(new Error("b"), { handled: false })
  expect(report.mock.calls.map(([, options]) => options)).toEqual([
    { handled: true, severity: "warning", context: {}, source: "application" },
    { handled: false, severity: "error", context: {}, source: "application" },
  ])
})

test("une erreur traitée laisse une ligne au journal, une autre non ; un abonné qui lève n'arrête pas les suivants", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined)
  const report = vi.fn()
  subscribe(() => {
    throw new Error("abonné cassé")
  })
  subscribe(report)
  errorReporter.report(new TypeError("x"), { handled: false })
  expect(log).toHaveBeenCalledTimes(1)
  expect(String(log.mock.calls[0]?.[0])).toContain("subscriber raised")
  errorReporter.report(new TypeError("y"), { context: { id: 3 } })
  expect(String(log.mock.calls[1]?.[0])).toBe(
    '[Rails.error] TypeError: y (handled: true, severity: warning, source: application, context: {"id":3})',
  )
  expect(report).toHaveBeenCalledTimes(2)
})
