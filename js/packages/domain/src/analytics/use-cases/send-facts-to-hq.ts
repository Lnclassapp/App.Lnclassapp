import { randomUUID } from "node:crypto"
import type { Clock } from "../../shared/clock.ts"
import type { HqFact } from "../entities/hq-fact.ts"
import type { HqFactsReadPort } from "../ports/hq-facts-read-port.ts"
import { type HqGatewayPort, HqRefused } from "../ports/hq-gateway-port.ts"

const MINUTE = 60_000
const DAY = 86_400_000
/** Une écriture datée d'avant peut n'être validée qu'après : on ne promet que ce qui a une minute. */
const SETTLED = MINUTE
const FIRST_SEND = 30 * DAY
const WINDOW = 6 * 3_600_000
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
/** content null : une classe disparue, à fermer. */
type Change = { key: string; content: string | null; fact: HqFact }
const UNKNOWN = ""
const MAX_DROPPED = 20

/**
 * Envoie à HQ ce qu'il n'a pas encore. HQ tient seul le curseur : rien n'est écrit dans la base de Lnclass, et renvoyer ne change rien.
 * Ce qui a changé dans les classes part d'abord, comparé au dernier envoi gardé en mémoire (après un redémarrage, tout l'état repart
 * une fois), puis les événements. À garder d'un passage à l'autre, une instance par processus.
 */
export class SendFactsToHq {
  readonly #deps: Dependencies
  #sent = new Map<string, { content: string; fact: HqFact }>()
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
    const changes = this.#isStateOwed ? await this.#sendState(reached, upTo) : 0
    this.#isStateOwed = false
    let events = 0
    let after = new Date(Math.max(reached.getTime(), upTo.getTime() - FIRST_SEND))
    while (after < upTo) {
      if (clock.now().getTime() - started > BUDGET) return this.#result(events, changes, false)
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

  async #sendState(reached: Date, at: Date): Promise<number> {
    const state = await this.#deps.facts.state({ at })
    const changes = [...state].flatMap(([key, fact]): Change[] => {
      const content = JSON.stringify({ ...fact, id: null, at: null })
      return this.#sent.get(key)?.content === content ? [] : [{ key, content, fact }]
    })
    // Une classe effacée de la base ne se voit que par son absence.
    for (const [key, { fact }] of this.#sent) {
      if (state.has(key)) continue
      if (fact.kind === "classroom_saved" && fact.active)
        changes.push({ key, content: null, fact: { ...fact, id: randomUUID(), at, active: false, students: 0, teachers: [] } })
      else this.#sent.delete(key)
    }
    const byFact = new Map(changes.map((change) => [change.fact, change]))
    for (const packet of split(changes.map(({ fact }) => fact))) {
      if (packet.length === 0) continue
      const sending = packet.flatMap((fact) => byFact.get(fact) ?? [])
      // Une réponse perdue laisse le doute sur ce que HQ a gardé : inconnu jusqu'à la réponse, donc renvoyé après un échec.
      for (const { key, content, fact } of sending)
        this.#sent.set(key, { content: UNKNOWN, fact: content ? fact : (this.#sent.get(key)?.fact ?? fact) })
      await this.#deliver(packet, reached, reached)
      for (const { key, content, fact } of sending) {
        if (content) this.#sent.set(key, { content, fact })
        else this.#sent.delete(key)
      }
    }
    return changes.length
  }

  /** Un fait refusé ne bloque pas les autres : on coupe en deux jusqu'à le trouver, on l'écarte et on le dit. `end` n'est promis qu'à la fin. */
  async #deliver(facts: readonly HqFact[], before: Date, end: Date): Promise<void> {
    try {
      this.#reached = await this.#deps.gateway.send({ complete_until: end, facts })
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
