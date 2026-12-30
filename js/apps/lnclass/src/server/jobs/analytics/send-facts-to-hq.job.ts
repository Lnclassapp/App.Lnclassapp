import { HqUnreachable } from "@lnclass/domain/analytics/ports/hq-gateway-port"
import { SendFactsToHq } from "@lnclass/domain/analytics/use-cases/send-facts-to-hq"
import { systemClock } from "@lnclass/domain/shared/clock"
import { config, keys } from "#server/config.ts"
import { log } from "#server/http/log.ts"
import { HqGateway } from "#server/infrastructure/analytics/gateways/hq-gateway.ts"
import { HqFactsQuery } from "#server/infrastructure/analytics/queries/hq-facts-query.ts"
import { defineJob } from "#server/jobs/runner.ts"

/** Gardé d'un passage à l'autre : il se souvient de l'état déjà envoyé. */
let sender: SendFactsToHq | null = null

const senderTo = (hq: { url: string; secret: string }): SendFactsToHq => {
  sender ??= new SendFactsToHq({
    facts: new HqFactsQuery({ idKey: keys().generateKey("lnclass-hq-facts") }),
    gateway: new HqGateway(hq),
    clock: systemClock,
    onDropped: ({ kind, id }) => log.error("hq_fact_dropped", { kind, fact: id }),
  })
  return sender
}

/** Envoie chaque minute les faits à l'application interne de l'équipe. Éteinte tant que HQ_URL et HQ_FACTS_SECRET sont absents. */
export default defineJob({
  name: "analytics/send_facts_to_hq",
  cron: "* * * * *",
  exclusive: true,
  expireInSeconds: 600,
  async perform() {
    const { hq } = config()
    if (!hq) return {}
    try {
      const sent = await senderTo(hq).call()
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
