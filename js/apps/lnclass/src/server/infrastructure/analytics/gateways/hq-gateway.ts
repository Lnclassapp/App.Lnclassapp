import { createHmac } from "node:crypto"
import type { HqBatch } from "@lnclass/domain/analytics/entities/hq-fact"
import { type HqGatewayPort, HqRefused, HqUnreachable } from "@lnclass/domain/analytics/ports/hq-gateway-port"
import { z } from "zod"

const TIMEOUT_MS = 20_000
const Reply = z.object({ complete_until: z.iso.datetime().transform((text) => new Date(text)) })

/** Envoie les faits signés à l'application interne de l'équipe. Ni le secret, ni l'envoi, ni la réponse au journal. */
export class HqGateway implements HqGatewayPort {
  readonly #url: string
  readonly #secret: string
  readonly #fetch: typeof fetch

  constructor(options: { url: string; secret: string; fetch?: typeof fetch }) {
    this.#url = new URL("/api/faits", options.url).href
    this.#secret = options.secret
    this.#fetch = options.fetch ?? fetch
  }

  async send(batch: HqBatch): Promise<Date> {
    const body = JSON.stringify(batch)
    const time = Math.floor(Date.now() / 1000)
    const signature = createHmac("sha256", this.#secret).update(`${time}.${body}`).digest("hex")
    let status: number
    let text: string
    try {
      const response = await this.#fetch(this.#url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-lnclass-signature": `t=${time},v1=${signature}` },
        body,
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      status = response.status
      text = await response.text()
    } catch (error) {
      throw new HqUnreachable(`réseau : ${error instanceof Error ? error.name : "inconnu"}`)
    }
    if (status === 422) throw new HqRefused("statut 422")
    // 400, 401, 413 : un réglage ou un code faux, que le temps ne corrige pas.
    if ([400, 401, 413].includes(status)) throw new Error(`HQ refuse l'envoi : statut ${status}`)
    // Le reste vient d'un proxy ou d'un HQ qui redémarre, une page à la place du JSON comprise.
    const until = status === 200 ? completeUntil(text) : null
    if (until === null) throw new HqUnreachable(`statut ${status}`)
    return until
  }
}

function completeUntil(text: string): Date | null {
  try {
    return Reply.parse(JSON.parse(text)).complete_until
  } catch {
    return null // illisible : l'appelant le dit
  }
}
