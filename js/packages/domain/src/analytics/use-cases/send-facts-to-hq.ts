import { createHash, randomUUID } from "node:crypto"
import type { Clock } from "../../shared/clock.ts"
import type { HqClassroom, HqFact } from "../entities/hq-fact.ts"
import type { HqFactsReadPort } from "../ports/hq-facts-read-port.ts"
import { type HqGatewayPort, HqRefused, HqUnreachable } from "../ports/hq-gateway-port.ts"

const MINUTE = 60_000
const DAY = 86_400_000
/** Une écriture datée d'avant peut n'être validée qu'après : on ne promet que ce qui a une minute. */
const SETTLED = MINUTE
const FIRST_SEND = 30 * DAY
/** Une heure de faits à la fois en mémoire : une journée de pointe entière ferait tomber le processus. */
const WINDOW = 3_600_000
/** Un long rattrapage rend la main ; le passage suivant continue. */
const BUDGET = 4 * MINUTE
/** Le contrat : 500 faits et 1 Mo par envoi. Un caractère pèse 3 octets au plus en JSON. */
const MAX_FACTS = 500
const MAX_CHARACTERS = 300_000
/** Un envoi qui ne promet rien : HQ répond où il en est. */
const PROMISES_NOTHING = new Date(0)

/** only « events » : aucune classe n'a changé, l'état n'est pas relu si HQ l'a déjà en entier. */
export type SendFactsToHqInput = { readonly only?: "events" | undefined }
export type SendFactsToHqResult = {
  readonly events: number
  readonly changes: number
  readonly dropped: number
  readonly caughtUp: boolean
}
type Dependencies = {
  facts: HqFactsReadPort
  gateway: HqGatewayPort
  clock: Clock
  onDropped: (fact: HqFact) => void
}
/** Ce que HQ sait d'un objet, au plus court : l'empreinte de son contenu ; pour une classe active, son nom et son lieu, pour la fermer. */
type Known = { print: string; classroom: string | null; pass: number }
/** print null : une classe disparue, à fermer. */
type Change = { key: string; print: string | null; fact: HqFact }
const UNKNOWN = ""
const MAX_DROPPED = 20

/**
 * Envoie à HQ ce qu'il n'a pas encore. HQ tient seul le curseur : rien n'est écrit dans la base de Lnclass, et renvoyer ne change rien.
 * Ce qui a changé dans les classes part d'abord, comparé au dernier envoi gardé en mémoire (après un redémarrage, tout l'état repart
 * une fois), puis les événements. À garder d'un passage à l'autre, une instance par processus.
 * L'état entier ne tient pas en mémoire : il se lit et s'envoie par tranches, et il n'en reste que des empreintes.
 */
export class SendFactsToHq {
  readonly #deps: Dependencies
  #sent = new Map<string, Known>()
  #pass = 0
  /**
   * L'état est dû : au démarrage, puis de la demande d'un passage complet jusqu'à son envoi réussi. Sans cela, après une panne de HQ,
   * un passage « événements » promettrait une période dont HQ n'a pas reçu les classes.
   */
  #isStateOwed = true
  #reached = PROMISES_NOTHING
  #dropped = 0

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  async call({ only }: SendFactsToHqInput = {}): Promise<SendFactsToHqResult> {
    const { gateway, clock } = this.#deps
    // Avant de joindre HQ : s'il est en panne, le passage suivant doit encore l'état, quel qu'il soit.
    if (only !== "events") this.#isStateOwed = true
    const started = clock.now().getTime()
    const upTo = new Date(started - SETTLED)
    const reached = await gateway.send({ complete_until: PROMISES_NOTHING, facts: [] })
    // HQ a reculé : sa base a été restaurée ou vidée, il a aussi perdu l'état.
    if (reached < this.#reached) {
      this.#sent.clear()
      this.#isStateOwed = true
    }
    this.#reached = reached
    this.#dropped = 0
    if (reached >= upTo) return this.#result(0, 0, true)

    // L'état d'abord, sans rien promettre de plus : HQ juge ensuite une journée finie pendant une panne avec les bons jours de cours.
    const isLate = () => clock.now().getTime() - started > BUDGET
    const changes = this.#isStateOwed ? await this.#sendState(reached, upTo, isLate) : 0
    if (this.#isStateOwed) return this.#result(0, changes, false)
    let events = 0
    let after = new Date(Math.max(reached.getTime(), upTo.getTime() - FIRST_SEND))
    while (after < upTo) {
      if (isLate()) return this.#result(events, changes, false)
      const end = new Date(Math.min(after.getTime() + WINDOW, upTo.getTime()))
      const found = await this.#deps.facts.events({ after, upTo: end })
      if (found.length > 0 || end.getTime() === upTo.getTime()) await this.#sendEvents(found, after, end)
      events += found.length
      after = end
    }
    return this.#result(events, changes, true)
  }

  #result(events: number, changes: number, caughtUp: boolean): SendFactsToHqResult {
    return { events, changes, dropped: this.#dropped, caughtUp }
  }

  /** Seul le dernier paquet promet la fenêtre : coupé avant, tout repart du même point. */
  async #sendEvents(facts: readonly HqFact[], before: Date, end: Date): Promise<void> {
    const packets = split(facts)
    for (const [index, packet] of packets.entries()) await this.#deliver(packet, before, index === packets.length - 1 ? end : before)
  }

  /** L'état reste dû s'il manque du temps : le passage suivant relit tout, mais ne renvoie que la suite. */
  async #sendState(reached: Date, at: Date, isLate: () => boolean): Promise<number> {
    this.#pass += 1
    let sent = 0
    for await (const slice of this.#deps.facts.state({ at })) {
      sent += await this.#sendChanges(this.#changesIn(slice), reached)
      if (isLate()) return sent
    }
    sent += await this.#sendChanges(this.#vanished(at), reached)
    this.#isStateOwed = false
    return sent
  }

  #changesIn(slice: ReadonlyMap<string, HqFact>): Change[] {
    return [...slice].flatMap(([key, fact]) => {
      const print = createHash("sha256")
        .update(JSON.stringify({ ...fact, id: null, at: null }))
        .digest("base64")
      const known = this.#sent.get(key)
      if (known) known.pass = this.#pass
      return known?.print === print ? [] : [{ key, print, fact }]
    })
  }

  /** Une classe effacée de la base ne se voit que par son absence, une fois tout l'état relu. */
  #vanished(at: Date): Change[] {
    const changes: Change[] = []
    for (const [key, { classroom, pass }] of this.#sent) {
      if (pass === this.#pass) continue
      if (classroom === null) this.#sent.delete(key)
      else {
        const place: HqClassroom = JSON.parse(classroom)
        const fact: HqFact = { id: randomUUID(), at, kind: "classroom_saved", classroom: place, active: false, students: 0, teachers: [] }
        changes.push({ key, print: null, fact })
      }
    }
    return changes
  }

  async #sendChanges(changes: readonly Change[], reached: Date): Promise<number> {
    const byFact = new Map(changes.map((change) => [change.fact, change]))
    for (const packet of split(changes.map(({ fact }) => fact))) {
      if (packet.length === 0) continue
      const sending = packet.flatMap((fact) => byFact.get(fact) ?? [])
      // Une réponse perdue laisse le doute sur ce que HQ a gardé : inconnu jusqu'à la réponse, donc renvoyé après un échec.
      for (const { key, print, fact } of sending) {
        const classroom = print ? placeToClose(fact) : (this.#sent.get(key)?.classroom ?? null)
        this.#sent.set(key, { print: UNKNOWN, classroom, pass: this.#pass })
      }
      await this.#deliver(packet, reached, reached)
      for (const { key, print } of sending) {
        const known = this.#sent.get(key)
        if (print && known) known.print = print
        else this.#sent.delete(key)
      }
    }
    return changes.length
  }

  /** Un fait refusé ne bloque pas les autres : on coupe en deux jusqu'à le trouver, on l'écarte et on le dit. `end` n'est promis qu'à la fin. */
  async #deliver(facts: readonly HqFact[], before: Date, end: Date): Promise<void> {
    try {
      const reached = await this.#deps.gateway.send({ complete_until: end, facts })
      // Restauré pendant le passage : on s'arrête sans retenir son recul, pour que le passage suivant le voie et renvoie tout.
      if (reached < this.#reached) throw new HqUnreachable("HQ a reculé pendant l'envoi")
      this.#reached = reached
    } catch (error) {
      if (!(error instanceof HqRefused) || facts.length === 0) throw error
      const [only] = facts
      if (facts.length === 1 && only) {
        // Tout est refusé : c'est le contrat qui a changé, pas une ligne. On s'arrête sans rien perdre.
        if (this.#dropped === MAX_DROPPED) throw error
        this.#dropped += 1
        this.#deps.onDropped(only)
        if (end > before) await this.#deliver([], before, end)
        return
      }
      const middle = Math.ceil(facts.length / 2)
      await this.#deliver(facts.slice(0, middle), before, before)
      await this.#deliver(facts.slice(middle), before, end)
    }
  }
}

const placeToClose = (fact: HqFact): string | null =>
  fact.kind === "classroom_saved" && fact.active ? JSON.stringify(fact.classroom) : null

/** Toujours un paquet au moins, même vide : c'est le signe de vie. */
function split(facts: readonly HqFact[]): HqFact[][] {
  let packet: HqFact[] = []
  let size = 0
  const packets = [packet]
  for (const fact of facts) {
    const length = JSON.stringify(fact).length
    if (packet.length === MAX_FACTS || (packet.length > 0 && size + length > MAX_CHARACTERS)) {
      packet = []
      size = 0
      packets.push(packet)
    }
    packet.push(fact)
    size += length
  }
  return packets
}
