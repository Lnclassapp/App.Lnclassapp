import type { Event } from "../../src/analytics/entities/event.ts"
import type { EventLogPort } from "../../src/analytics/ports/event-log-port.ts"
import { Actor } from "../../src/identity/entities/actor.ts"
import { AuditAction } from "../../src/identity/entities/audit-action.ts"
import type { AuditEntry, AuditLogPort } from "../../src/identity/ports/audit-log-port.ts"
import type { Failure, Result } from "../../src/shared/result.ts"
import { immediateTransaction, type TransactionPort } from "../../src/shared/transaction-port.ts"

export const TEAM = new Actor({ userId: 7, role: "team", teamRole: "admin" })
export const STUDENT = new Actor({ userId: 9, role: "student" })
export const TEACHER = new Actor({ userId: 8, role: "teacher" })
export const DIRECTION = new Actor({ userId: 3, role: "school_admin" })

/** Un port dont le test n'écrit que les méthodes qu'il attend ; toute autre lève. */
export const stub = <Port extends object>(methods: Partial<Port>): Port =>
  new Proxy(methods, {
    get(target, name) {
      const method: unknown = Reflect.get(target, name)
      if (method === undefined) throw new Error(`méthode inattendue : ${String(name)}`)
      return method
    },
  }) as Port

export function granted<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`refus inattendu : ${result.code} ${JSON.stringify(result.errors)}`)
  return result.value
}

/** Le refus attendu : [code, erreurs]. */
export function refusal(result: Result<unknown>): [Failure["code"], Failure["errors"]] {
  if (result.ok) throw new Error("un refus était attendu")
  return [result.code, result.errors]
}

export class FakeAuditLog implements AuditLogPort {
  readonly events: AuditEntry[] = []

  async record(entry: AuditEntry): Promise<boolean> {
    if (!AuditAction.isValid(entry.action)) throw new Error(`action inconnue : ${entry.action}`)
    this.events.push(entry)
    return true
  }

  async recordMany(): Promise<number> {
    throw new Error("inattendu")
  }

  async eraseIpsBefore(): Promise<number> {
    throw new Error("inattendu")
  }
}

/** Garde les événements, ignore un doublon (name, dedupKey) ; failNext simule un échec d'écriture. */
export class FakeEventLog implements EventLogPort {
  readonly events: Event[] = []
  failNext = false

  async record({ event }: { event: Event }): Promise<boolean> {
    const failing = this.failNext
    this.failNext = false
    if (failing) return false
    const known = event.dedupKey !== null && this.events.some(({ name, dedupKey }) => name === event.name && dedupKey === event.dedupKey)
    if (!known) this.events.push(event)
    return true
  }

  async recordMany(): Promise<number> {
    throw new Error("inattendu")
  }
}

/** Exécute le bloc et compte les transactions ouvertes. */
export class FakeTransaction implements TransactionPort {
  calls = 0

  call<T>(block: () => Promise<T>): Promise<T> {
    this.calls += 1
    return immediateTransaction.call(block)
  }

  attempt<T>(block: () => Promise<T>): Promise<Result<T>> {
    this.calls += 1
    return immediateTransaction.attempt(block)
  }

  attemptWithCause<T>(block: () => Promise<T>): Promise<Result<T>> {
    return this.attempt(block)
  }
}
