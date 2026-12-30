import { activeRecordEncryption } from "@lnclass/rails-compat"
import { config } from "#server/config.ts"
import { SecondFactorRepository } from "#server/infrastructure/identity/repositories/second-factor-repository.ts"

/** Le second facteur, avec les clés de chiffrement et le nom de l'environnement que Rails emploie. */
export function secondFactorRepository(): SecondFactorRepository {
  const { encryption, deployment, environment } = config()
  return new SecondFactorRepository({ cipher: activeRecordEncryption(encryption).randomized, environment: deployment || environment })
}
