import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { SecondFactorCodeInput } from "../dtos/second-factor-code-input.ts"
import { BackupCodes } from "../entities/backup-codes.ts"
import { SecretDigest } from "../entities/secret-digest.ts"
import type { SessionState } from "../entities/session-state.ts"
import type { SecondFactorPolicy } from "../policies/second-factor-policy.ts"
import type { AuditLogPort } from "../ports/audit-log-port.ts"
import type { SecondFactorRepositoryPort } from "../ports/second-factor-repository-port.ts"
import type { SessionRepositoryPort } from "../ports/session-repository-port.ts"
import { present } from "./present.ts"

type Dependencies = {
  secondFactors: SecondFactorRepositoryPort
  sessions: SessionRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  policy: SecondFactorPolicy
  digestKey: string | Uint8Array
  clock: Clock
}

/** Confirme le TOTP, émet les codes de secours (montrés une seule fois) et vérifie la session (ADR-0031). */
export class ConfirmSecondFactorEnrollment {
  static readonly INVALID = { code: ["invalid"] }

  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → les codes de secours en clair | forbidden | invalid */
  async call({ session, dto }: { session: SessionState; dto: SecondFactorCodeInput }): Promise<Result<string[]>> {
    const { policy, secondFactors, clock } = this.#deps
    const allowed = policy.call({ actor: null, session, step: "enroll" })
    if (!allowed.ok) return allowed
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())
    if (!dto.isTotp) return failure("invalid", ConfirmSecondFactorEnrollment.INVALID)

    const now = clock.now()
    const step = await secondFactors.verifyCode({ userId: session.userId, code: present(dto.code), now })
    if (step === null) return failure("invalid", ConfirmSecondFactorEnrollment.INVALID)

    return success(await this.#confirm(session, now))
  }

  async #confirm({ id, userId }: SessionState, now: Date): Promise<string[]> {
    const { secondFactors, sessions, auditLog, transaction, digestKey } = this.#deps
    const codes = BackupCodes.generate()
    const backupCodeDigests = codes.map((code) => SecretDigest.hmac(code, { key: digestKey }))
    await transaction.call(async () => {
      await secondFactors.confirm({ userId, backupCodeDigests, at: now })
      await sessions.markSecondFactorVerified({ id, at: now })
      await auditLog.record({ action: "totp.enrolled", actorId: userId, subjectType: "User", subjectId: userId, at: now })
    })
    return codes
  }
}
