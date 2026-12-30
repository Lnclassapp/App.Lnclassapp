import { HqUnreachable } from "@lnclass/domain/analytics/ports/hq-gateway-port"
import { SendFactsToHq, type SendFactsToHqInput } from "@lnclass/domain/analytics/use-cases/send-facts-to-hq"
import { systemClock } from "@lnclass/domain/shared/clock"
import { config, keys } from "#server/config.ts"
import type { Hq } from "#server/hq-config.ts"
import { log } from "#server/http/log.ts"
import { HqGateway } from "#server/infrastructure/analytics/gateways/hq-gateway.ts"
import { HqFactsQuery } from "#server/infrastructure/analytics/queries/hq-facts-query.ts"
import { defineJob } from "#server/jobs/runner.ts"

/**
 * Gardé d'un passage à l'autre : il se souvient de l'état déjà envoyé, et de celui qu'il doit encore. Un processus neuf commence par
 * tout l'état. Limite acceptée : deux processus ne partagent pas cette mémoire ; ce que l'un doit attend son passage suivant à lui.
 */
let sender: SendFactsToHq | null = null

const senderTo = (hq: Hq): SendFactsToHq => {
  sender ??= new SendFactsToHq({
    facts: new HqFactsQuery({ idKey: keys().generateKey("lnclass-hq-facts") }),
    gateway: new HqGateway(hq),
    clock: systemClock,
    onDropped: ({ kind, id }) => log.error("hq_fact_dropped", { kind, fact: id }),
  })
  return sender
}

/**
 * Envoie les faits à l'application interne de l'équipe, un peu plus d'une minute après l'action (requestHqPass). L'horaire est un
 * contrôle, qui rattrape ce qui manque ; à la minute 2, il ferme les alertes de l'heure juste. Éteinte tant que HQ_URL est absent.
 */
export default defineJob<SendFactsToHqInput>({
  name: "analytics/send_facts_to_hq",
  cron: "2-52/10 * * * *",
  exclusive: true,
  expireInSeconds: 600,
  async perform({ only }) {
    const { hq, hqRefusal } = config()
    if (!hq) {
      if (hqRefusal) log.error("hq_off", { reason: hqRefusal })
      return {}
    }
    try {
      const sent = await senderTo(hq).call({ only })
      log.info("hq_facts", sent)
      return sent
    } catch (error) {
      // HQ en panne n'est pas une panne de Lnclass : le passage suivant reprend au même point. Un refus, lui, remonte.
      if (!(error instanceof HqUnreachable)) throw error
      log.warn("hq_unreachable", { reason: error.message })
      return {}
    }
  },
})
