import { activeRecordEncryption } from "@lnclass/rails-compat"
import { config } from "#server/config.ts"
import { CardRepository } from "#server/infrastructure/billing/repositories/card-repository.ts"

/** Les codes des cartes sont chiffrés en base avec les clés de Rails. */
export const cardRepository = (): CardRepository => new CardRepository({ codes: activeRecordEncryption(config().encryption).deterministic })
