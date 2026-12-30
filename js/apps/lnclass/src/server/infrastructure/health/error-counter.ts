import { Collector } from "./collector.ts"
import type { ErrorReport, ErrorSubscriber } from "./error-reporter.ts"

/** Abonné au signalement des erreurs : compte « classe@source », jamais le message, le contexte ni la trace (données de l'élève). */
export class ErrorCounter implements ErrorSubscriber {
  readonly #collector: Pick<Collector, "recordError">

  constructor({ collector = Collector.instance }: { collector?: Pick<Collector, "recordError"> } = {}) {
    this.#collector = collector
  }

  report(error: unknown, { handled, source = null }: Pick<ErrorReport, "handled"> & Partial<ErrorReport>): void {
    const name = error instanceof Error ? error.constructor.name : typeof error
    this.#collector.recordError({ key: `${name || "anonymous"}@${source ?? ""}`, unhandled: !handled })
  }
}
