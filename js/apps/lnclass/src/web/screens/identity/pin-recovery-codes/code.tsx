import type { IssuedPinRecoveryCode } from "#contracts/identity/pin-recovery-codes.ts"
import texts from "#i18n/generated/identity/pin_recovery_codes.ts"
import { l, scope } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"

const t = scope(texts, "identity.pin_recovery_codes.code")

/**
 * `identity/pin_recovery_codes/_code` : le code à dicter, affiché une seule fois. L'écran qui l'a demandé le garde dans son
 * état, jamais ailleurs, et l'oublie dans `onClose`.
 */
export const Code = ({ issued, onClose }: { issued: IssuedPinRecoveryCode; onClose: () => void }) => (
  <Modal
    id="pin-recovery-code-modal"
    open
    title={t(".title")}
    documentTitle={t(".title")}
    footer={<ModalClose variant="secondary">{t(".close")}</ModalClose>}
    onClose={onClose}
  >
    <div className="space-y-4">
      <p className="text-sm text-ink">{t(".for", { name: issued.name })}</p>
      <div className="rounded-card bg-mist px-4 py-6 text-center">
        <p id="pin-recovery-code-label" className="text-sm text-mute">
          {t(".code_label")}
        </p>
        {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: le balisage de Rails, que la recette compare */}
        <p
          id="pin-recovery-code"
          aria-labelledby="pin-recovery-code-label"
          className="mt-2 font-mono text-4xl font-medium tracking-widest text-ink tabular-nums select-all"
        >
          {issued.code}
        </p>
        <p id="pin-recovery-code-expiry" className="mt-2 text-sm font-medium text-ink">
          {t(".valid_until", { time: l(issued.expiresAt, "hour_minute") })}
        </p>
      </div>
      <p className="text-sm text-mute">{t(".instructions")}</p>
      <p className="flex items-start gap-2 rounded-ln bg-warning-soft px-4 py-3 text-sm text-ink">
        <Icon name="exclamation-triangle" variant="mini" size="sm" className="mt-0.5 shrink-0" />
        {t(".once")}
      </p>
    </div>
  </Modal>
)
