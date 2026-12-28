import { afterCommit } from "@lnclass/db"
import type { ErrorReporterPort } from "@lnclass/domain/communication/ports/error-reporter-port"
import type { PushPassPort } from "@lnclass/domain/communication/ports/push-pass-port"

/** Enfile un passage d'envoi (DeliverPushNotificationsJob) ; la file indisponible est signalée, jamais levée (ADR-0147). */
export class PushPass implements PushPassPort {
  readonly #enqueue: () => Promise<unknown>
  readonly #errorReporter: ErrorReporterPort

  constructor({ enqueue, errorReporter }: { enqueue: () => Promise<unknown>; errorReporter: ErrorReporterPort }) {
    this.#enqueue = enqueue
    this.#errorReporter = errorReporter
  }

  /** Après le commit : le passage lit l'événement enregistré ; une transaction annulée n'enfile rien. */
  request(): Promise<void> {
    return afterCommit(async () => {
      try {
        await this.#enqueue()
      } catch (error) {
        this.#errorReporter.report(error, { handled: true, context: { port: "PushPassPort" } })
      }
    })
  }
}
