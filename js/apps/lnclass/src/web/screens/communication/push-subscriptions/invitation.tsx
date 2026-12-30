import { useState } from "react"
import type { PushIntent } from "#contracts/communication/push-preferences.ts"
import type { PushInvitationModel } from "#contracts/communication/push-subscriptions.ts"
import messages from "#i18n/generated/communication/push_subscriptions.ts"
import { scope } from "#i18n/index.ts"
import { ButtonTo } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"
import { cx } from "#web/lib/cx.ts"
import { PUSH_PREFERENCE_PATH, usePushSubscription } from "#web/screens/push/push-subscription.ts"

const t = scope(messages, "communication.push_subscriptions.invitation")
const LATER: { intent: PushIntent } = { intent: "postpone" }

/** `push_subscriptions/_invitation` : la carte sous un résultat réussi ; `null` quand le serveur ne la propose pas. */
export function PushInvitation({ invitation }: { invitation: PushInvitationModel | null }) {
  const [postponed, setPostponed] = useState(false)
  return invitation && !postponed ? <Card vapidKey={invitation.vapidKey} onLater={() => setPostponed(true)} /> : null
}

function Card({ vapidKey, onLater }: PushInvitationModel & { onLater: () => void }) {
  const push = usePushSubscription({ mode: "card", vapidKey })
  const done = push.outcome === "activated"
  const postpone = () => {
    onLater()
    return false
  }
  return (
    <section
      id="push_invitation"
      hidden={!push.visible}
      aria-labelledby="push_invitation_title"
      className="rounded-card border border-line bg-white p-5 shadow-card"
    >
      <div hidden={done}>
        <h2 id="push_invitation_title" className="text-lg font-medium text-ink">
          {t(".title")}
        </h2>
        <p className="mt-1 text-sm text-mute">{t(".body")}</p>
        <ul className="mt-3 space-y-1 text-sm text-ink">
          {t.raw(".bullets").map((bullet) => (
            <li key={bullet} className="flex items-start gap-2">
              <Icon name="check" size="sm" className="mt-0.5 text-brand-strong" />
              <span>{bullet}</span>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <Button onClick={push.accept} disabled={push.busy} aria-busy={push.busy || undefined} hidden={push.acceptHidden}>
            {t(push.busy ? ".loading" : ".accept")}
          </Button>
          <ButtonTo
            action={PUSH_PREFERENCE_PATH}
            method="patch"
            body={LATER}
            onSuccess={postpone}
            className="min-h-tap px-3 text-sm font-medium text-brand-strong"
          >
            {t(".later")}
          </ButtonTo>
        </div>
      </div>
      <p className="flex items-center gap-2 text-sm text-ink" hidden={!done}>
        <Icon name="check-circle" variant="solid" size="sm" className="text-success" />
        <span>{t(".success")}</span>
      </p>
      <p className={cx("mt-3 text-xs text-mute empty:hidden", push.failed && "text-error")} role="status" aria-live="polite">
        {push.status && t(`.${push.status}`)}
      </p>
    </section>
  )
}
