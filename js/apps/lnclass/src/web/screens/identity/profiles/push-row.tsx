import type { PushRowModel } from "#contracts/identity/profiles.ts"
import profiles from "#i18n/generated/identity/profiles.ts"
import { scope } from "#i18n/index.ts"
import { ButtonTo } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"
import { cx } from "#web/lib/cx.ts"
import { PUSH_PREFERENCE_PATH, usePushSubscription } from "../../push/push-subscription.ts"

const t = scope(profiles, "identity.profiles.push_row")
const SWITCH = "min-h-tap shrink-0 px-2 text-sm font-medium text-brand-strong"

/** « Notifications » : l'état du serveur, que le navigateur précise (« autre appareil », « bloquées »). */
export function PushRow({ vapidKey, state }: PushRowModel) {
  const push = usePushSubscription({ mode: "row", state, vapidKey })
  const value =
    push.outcome === "idle" || push.outcome === "unsupported" ? (state === "off" ? t(".cut") : t(".activated")) : t(`.${push.outcome}`)
  return (
    <li id="profile_notifications_row">
      <div className="flex min-h-tap items-center gap-3 py-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-ln bg-brand-soft text-brand-strong" aria-hidden="true">
          <Icon name="bell" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-mute">{t(".label")}</span>
          <span className="block font-medium break-words text-ink">{value}</span>
          <span className={cx("block text-xs text-mute empty:hidden", push.failed && "text-error")} role="status" aria-live="polite">
            {push.status && t(push.status === "blocked" ? ".blocked_detail" : ".error")}
          </span>
        </span>
        {state === "off" ? (
          <ButtonTo
            action={PUSH_PREFERENCE_PATH}
            method="patch"
            body={{ intent: "turn_on" }}
            form={{ onSubmit: push.reactivate }}
            className={SWITCH}
          >
            {t(".turn_on")}
          </ButtonTo>
        ) : (
          <>
            <Button
              variant="ghost"
              hidden={push.acceptHidden}
              disabled={push.busy}
              aria-busy={push.busy || undefined}
              onClick={push.accept}
              className="shrink-0"
            >
              {push.busy ? t(".loading") : t(".activate_here")}
            </Button>
            <ButtonTo action={PUSH_PREFERENCE_PATH} method="patch" body={{ intent: "turn_off" }} className={SWITCH}>
              {t(".turn_off")}
            </ButtonTo>
          </>
        )}
      </div>
    </li>
  )
}
