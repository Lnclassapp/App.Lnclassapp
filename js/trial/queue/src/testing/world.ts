// Un téléphone et un serveur qui n'avancent que d'un point d'attente à la fois. Qui avance, et quelle panne arrive : on le choisit,
// donc on peut tout essayer, et rejouer un échec.
import { type CopyStore, type SendCopies, SendError } from "../port.ts"
import { createDiskStore, Disk, type Gate } from "./disk.ts"
import type { FakeServer } from "./server.ts"

/** Rend un nombre de 0 à count - 1. 0 : la suite normale. `faultsFrom` : les choix à partir de ce rang sont des pannes. */
export type Choose = (count: number, faultsFrom: number) => number
/** delays : combien de fois l'ordre normal peut être bousculé ; faults : combien de pannes. */
export type Budget = { delays: number; faults: number }

type Step = { actor: string; label: string; run: () => void; faults: { label: string; run: () => void }[] }
export type Context = {
  name: string
  alive: boolean
  store: CopyStore
  send: SendCopies
  exclusive: <T>(run: () => Promise<T>) => Promise<T>
}
type Boot = (context: Context, first: boolean) => void

export class World {
  readonly disk = new Disk()
  readonly log: string[] = []
  faults = 0
  readonly #server: FakeServer
  readonly #atomic: boolean
  readonly #boots = new Map<string, Boot>()
  readonly #contexts = new Map<string, Context>()
  #steps: Step[] = []
  #lock: { holder: Context | null; waiting: { context: Context; grant: () => void }[] } = { holder: null, waiting: [] }

  constructor(server: FakeServer, { atomic = true } = {}) {
    this.#server = server
    this.#atomic = atomic
  }

  /** Démarre un contexte (page, service worker). Après une panne qui le tue, `boot` est rejoué avec first = false. */
  start(name: string, boot: Boot): void {
    this.#boots.set(name, boot)
    this.#spawn(name, true)
  }

  /** Ce que fait l'élève hors de la file, un pas après l'autre : se déconnecter, se connecter. */
  async script(actor: string, actions: Record<string, () => void>): Promise<void> {
    for (const [label, run] of Object.entries(actions)) await this.#gate(actor)(label, run)
  }

  /** Avance jusqu'à ce que plus rien n'attende. `check` est appelé après chaque pas. */
  async run(choose: Choose, budget: Budget, check: () => void = () => undefined): Promise<void> {
    let { delays, faults } = budget
    let last = ""
    for (;;) {
      // setImmediate laisse passer toutes les promesses prêtes : chaque contexte est alors arrêté à un point d'attente.
      await new Promise((resolve) => setImmediate(resolve))
      if (this.#steps.length === 0) return

      const ordered = [...this.#steps.filter((step) => step.actor === last), ...this.#steps.filter((step) => step.actor !== last)]
      const moves = delays > 0 ? ordered : ordered.slice(0, 1)
      const failures =
        faults > 0 ? [...ordered.flatMap((step) => step.faults.map((fault) => ({ step, ...fault }))), ...this.#crashes()] : []
      const picked = moves.length + failures.length > 1 ? choose(moves.length + failures.length, moves.length) : 0
      const move = moves[picked]
      const failure = failures[picked - moves.length]
      if (move) {
        if (picked > 0) delays -= 1
        last = move.actor
        this.#pass(move, move.label, move.run)
      } else if (failure) {
        faults -= 1
        this.faults += 1
        if (failure.step) this.#pass(failure.step, `${failure.step.label} ! ${failure.label}`, failure.run)
        else {
          this.log.push(`! ${failure.label}`)
          failure.run()
        }
      } else throw new RangeError(`Choix hors bornes : ${picked}`)
      check()
    }
  }

  #pass(step: Step, label: string, run: () => void): void {
    this.#steps = this.#steps.filter((other) => other !== step)
    this.log.push(`${step.actor} ${label}`)
    run()
  }

  #crashes(): { step?: undefined; label: string; run: () => void }[] {
    const crashes = [...this.#contexts.values()].map((context) => ({
      label: `kill ${context.name}`,
      run: () => this.#restart([context.name]),
    }))
    const unsynced = this.disk.unsynced()
    const cut = (survivors: string[]) => () => {
      this.disk.powerCut(survivors)
      this.#restart([...this.#contexts.keys()])
    }
    crashes.push({ label: "coupure de courant", run: cut([]) })
    if (unsynced.length > 0) crashes.push({ label: "coupure de courant, écritures sauvées", run: cut(unsynced) })
    if (unsynced.length > 1) crashes.push({ label: "coupure de courant, une écriture sauvée", run: cut(unsynced.slice(-1)) })
    return crashes
  }

  #restart(names: string[]): void {
    for (const name of names) {
      const context = this.#contexts.get(name)
      if (!context) continue
      context.alive = false
      this.#steps = this.#steps.filter((step) => step.actor !== name)
      this.#lock.waiting = this.#lock.waiting.filter((waiter) => waiter.context !== context)
      if (this.#lock.holder === context) this.#release()
    }
    for (const name of names) this.#spawn(name, false)
  }

  #spawn(name: string, first: boolean): void {
    const gate = this.#gate(name)
    const context: Context = {
      name,
      alive: true,
      store: createDiskStore(this.disk, gate, { atomic: this.#atomic }),
      // La requête partie, le serveur continue même si le téléphone s'éteint ; un contexte mort ne lit pas la réponse.
      send: async (student, copies) => {
        await gate("send", () => undefined, {
          offline: () => {
            throw new SendError("network")
          },
        })
        const reply = this.#server.send(this.#gate("server"))(student, copies)
        return new Promise((resolve, reject) => {
          reply.then(
            (results) => context.alive && resolve(results),
            (failure: unknown) => context.alive && reject(failure),
          )
        })
      },
      exclusive: async (run) => {
        await new Promise<void>((grant) => {
          this.#lock.waiting.push({ context, grant })
          if (!this.#lock.holder) this.#release()
        })
        try {
          return await run()
        } finally {
          this.#release()
        }
      },
    }
    this.#contexts.set(name, context)
    this.#boots.get(name)?.(context, first)
  }

  /** Rend le verrou, comme le navigateur quand un contexte finit ou meurt, et le donne au suivant. */
  #release(): void {
    const next = this.#lock.waiting.shift()
    this.#lock.holder = next?.context ?? null
    next?.grant()
  }

  #gate(actor: string): Gate {
    return (label, run, faults = {}) =>
      new Promise((resolve, reject) => {
        const settle = (work: typeof run) => () => {
          try {
            resolve(work())
          } catch (failure) {
            reject(failure)
          }
        }
        const failures = Object.entries(faults).map(([name, fault]) => ({ label: name, run: settle(fault) }))
        this.#steps.push({ actor, label, run: settle(run), faults: failures })
      })
  }
}
