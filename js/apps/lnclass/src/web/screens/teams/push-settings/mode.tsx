import { PushMotive } from "@lnclass/domain/communication/entities/push-motive"
import { type ChangeEvent, useState } from "react"
import type { PushMotiveSettingReply } from "#contracts/teams/push-motive-settings.ts"
import type { PushModeModel } from "#contracts/teams/push-settings.ts"
import texts from "#i18n/generated/teams/push_settings.ts"
import { l, scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { usePushSwitch } from "#web/screens/push/use-push-switch.ts"

const t = scope(texts, "teams.push_settings.modes")
const TRACK =
  "relative block h-7 w-12 rounded-full bg-line-strong transition-colors peer-checked:bg-brand peer-disabled:cursor-not-allowed " +
  "peer-disabled:opacity-60 peer-focus-visible:ring-2 peer-focus-visible:ring-brand peer-focus-visible:ring-offset-2 after:absolute " +
  "after:top-0.5 after:left-0.5 after:size-6 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-5"

type ModeProps = { mode: PushModeModel; canManage: boolean; onReply: (reply: Partial<PushMotiveSettingReply>) => void }

const hintOf = (motive: PushModeModel["motive"]) => {
  if (PushMotive.audienceOf(motive) === "teacher") return "teacher"
  return PushMotive.isEvent(motive) ? "event" : "reminder"
}

/** `teams/push_settings/_mode` : un motif, son exemple et sa case, envoyée dès qu'elle change ; fermée hors admin. */
export function PushMode({ mode, canManage, onReply }: ModeProps) {
  const { motive, automatic } = mode
  // Le choix en cours d'envoi ; la réponse le remplace par l'état du serveur. Réseau coupé : il reste à l'écran.
  const [chosen, setChosen] = useState<boolean | null>(null)
  const { onChange } = usePushSwitch()
  const id = `push_motive_${motive}`
  const label = t(`teams.push_settings.motives.${motive}`)
  const answered = (reply: Partial<PushMotiveSettingReply>): false => {
    setChosen(null)
    onReply(reply)
    return false
  }
  const change = (event: ChangeEvent<HTMLInputElement>) => {
    setChosen(event.currentTarget.checked)
    onChange(event)
  }
  return (
    <li id={id} className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="font-medium text-ink">{label}</p>
        <p className="text-sm text-mute">{mode.example}</p>
        <p id={`${id}_state`} className="text-xs text-mute">
          {[
            t(`.hints.${hintOf(motive)}`),
            automatic && mode.at !== null ? t(".state_on", { date: l(mode.at, "%-d %b"), name: mode.byName }) : t(".state_off"),
            !canManage && t(".admin_only"),
          ]
            .filter(Boolean)
            .join(" ")}
        </p>
      </div>
      <ActionForm<PushMotiveSettingReply>
        action={`/teams/notifications/motives/${motive}`}
        method="patch"
        className="shrink-0"
        // La case garde le focus : le formulaire n'est pas remonté après l'envoi.
        keepOpen
        onSuccess={answered}
        onFailure={({ status, data }) => status !== 0 && answered((data ?? {}) as Partial<PushMotiveSettingReply>)}
      >
        <input type="hidden" name="automatic" value="0" autoComplete="off" />
        <label className="relative inline-flex min-h-tap min-w-tap cursor-pointer items-center justify-end">
          <span className="sr-only">{t(".automatic_label", { motive: label })}</span>
          <input
            type="checkbox"
            role="switch"
            id={`${id}_switch`}
            name="automatic"
            value="1"
            checked={chosen ?? automatic}
            disabled={!canManage}
            aria-checked={automatic}
            aria-disabled={!canManage}
            aria-describedby={`${id}_state`}
            onChange={change}
            className="peer sr-only"
          />
          <span aria-hidden="true" className={TRACK} />
        </label>
        {canManage && (
          <noscript>
            <Button type="submit" variant="secondary" size="sm">
              {t(".save")}
            </Button>
          </noscript>
        )}
      </ActionForm>
    </li>
  )
}
