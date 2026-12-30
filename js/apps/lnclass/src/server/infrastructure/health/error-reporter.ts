import pg from "pg"

export type ErrorSeverity = "error" | "warning" | "info"
export type ErrorReport = {
  handled: boolean
  severity: ErrorSeverity
  context: Readonly<Record<string, unknown>>
  source: string | null
}
export interface ErrorSubscriber {
  report(error: unknown, options: ErrorReport): void
}

/** ErrorReporting::LogSubscriber : une erreur traitée laisse toujours une ligne au journal ; une autre y est déjà. */
const logSubscriber: ErrorSubscriber = {
  report(error, { handled, severity, context, source }) {
    if (!handled) return
    // Un message de PostgreSQL peut citer un numéro de téléphone : on n'en garde que le code et la contrainte.
    const text =
      error instanceof pg.DatabaseError
        ? `${error.constructor.name}: ${error.code ?? "?"} ${error.constraint ?? error.table ?? ""}`.trim()
        : error instanceof Error
          ? `${error.constructor.name}: ${error.message}`
          : String(error)
    console.error(`[Rails.error] ${text} (handled: true, severity: ${severity}, source: ${source}, context: ${JSON.stringify(context)})`)
  },
}

const subscribers = new Set<ErrorSubscriber>([logSubscriber])
const reported = new WeakSet<Error>()

/** Rails.error : le signalement unique des erreurs. Une erreur n'est signalée qu'une fois ; un abonné qui lève n'arrête pas les autres. */
export const errorReporter = {
  subscribe(subscriber: ErrorSubscriber): void {
    subscribers.add(subscriber)
  },
  unsubscribe(subscriber: ErrorSubscriber): void {
    subscribers.delete(subscriber)
  },
  report(error: unknown, options: Partial<ErrorReport> = {}): void {
    if (error instanceof Error && reported.has(error)) return
    const { handled = true, severity = handled ? "warning" : "error", context = {}, source = "application" } = options
    for (const subscriber of subscribers) {
      try {
        subscriber.report(error, { handled, severity, context, source })
      } catch (failure) {
        console.error("Error subscriber raised an error:", failure)
      }
    }
    for (let cause = error; cause instanceof Error && !reported.has(cause); cause = cause.cause) reported.add(cause)
  },
}
