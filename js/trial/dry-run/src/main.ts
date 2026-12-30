import { errorCode, type Report } from "./report.ts"
import { run } from "./run.ts"

// Une seule ligne sort de ce programme. Un avertissement de Node ou une erreur de PostgreSQL peut citer une donnée : rien d'autre ne passe.
process.removeAllListeners("warning")
process.on("warning", () => undefined)
const print = (report: Report): void => {
  process.stdout.write(`${JSON.stringify(report)}\n`)
  process.exitCode = report.status === "ok" ? 0 : 1
}
const crash = (error: unknown): never => {
  print({ status: "error", step: "unexpected", code: errorCode(error) })
  process.exit(1)
}
process.on("uncaughtException", crash)
process.on("unhandledRejection", crash)

print(await run(process.env))
