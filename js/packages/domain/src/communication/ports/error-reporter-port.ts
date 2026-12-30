/** Rails.error : signale une erreur traitée, sans interrompre le geste. */
export interface ErrorReporterPort {
  report(error: unknown, options: { handled: boolean; context: Readonly<Record<string, string | number>> }): void
}
