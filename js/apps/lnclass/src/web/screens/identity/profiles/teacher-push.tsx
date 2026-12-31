import type { TeacherPushModel } from "#contracts/identity/profiles.ts"
import profiles from "#i18n/generated/identity/profiles.ts"
import { scope } from "#i18n/index.ts"
import { ButtonTo } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Group, Row } from "#web/components/screens.tsx"
import { cx } from "#web/lib/cx.ts"
import { PUSH_PREFERENCE_PATH, usePushSubscription } from "../../push/push-subscription.ts"

const t = scope(profiles, "identity.profiles.teacher_push")
const SWITCH = "min-h-tap shrink-0 px-2 text-sm font-medium text-brand-strong"

/** « Rappels d'exercice » : comme la ligne « Notifications » de l'élève, et visible avant un premier « Oui », faute de carte d'invitation. */
export function TeacherPush({ vapidKey, state }: TeacherPushModel) {
  const push = usePushSubscription({ mode: "row", state, vapidKey })
  const message = push.status ?? (push.outcome === "unsupported" ? "unsupported" : null)
  return (
    <Group id="teacher_profile_push" title={t(".title")} total={1}>
      <Row
        title={t(".label")}
        detail={
          <>
            <span className="block">{t(".help")}</span>
            <span className="block font-medium text-ink">{t(`.${push.outcome === "idle" ? state : push.outcome}`)}</span>
            <span className={cx("block empty:hidden", push.failed && "text-error")} role="status" aria-live="polite">
              {message && t(message === "error" ? ".error" : `.${message}_detail`)}
            </span>
          </>
        }
        trailing={
          state === "off" ? (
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
            <div className="flex flex-col items-end">
              <Button
                variant="ghost"
                hidden={push.acceptHidden}
                disabled={push.busy}
                aria-busy={push.busy || undefined}
                onClick={push.accept}
              >
                {push.busy ? t(".loading") : t(state === "none" ? ".turn_on" : ".activate_here")}
              </Button>
              {state === "on" && (
                <ButtonTo action={PUSH_PREFERENCE_PATH} method="patch" body={{ intent: "turn_off" }} className={SWITCH}>
                  {t(".turn_off")}
                </ButtonTo>
              )}
            </div>
          )
        }
      />
    </Group>
  )
}
