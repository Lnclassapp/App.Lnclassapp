import { base58 } from "../../shared/public-id.ts"

const COUNT = 10
const LENGTH = 10

export const BackupCodes = {
  COUNT,
  LENGTH,
  generate: (): string[] => Array.from({ length: COUNT }, () => base58(LENGTH)),
}
