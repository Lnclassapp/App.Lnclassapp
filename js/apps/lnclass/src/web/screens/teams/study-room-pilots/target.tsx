import type { PilotScope, PilotTarget } from "#contracts/teams/study-room-pilots.ts"
import texts from "#i18n/generated/study_rooms.ts"
import { scope as scoped } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"

const t = scoped(texts, "teams.study_room_pilots.target")
export const PILOT_PATH = "/teams/study-room-pilot"

/** `study_room_pilots/_target` : l'état d'un niveau ou d'une classe, et le bouton pour l'inverser. */
export function Target({ target, scope, school }: { target: PilotTarget; scope: PilotScope; school: string | null }) {
  const { key, name, enabled, enabledByLevel } = target
  const fields = { scope, key, enabled: enabled ? "0" : "1", school: school ?? "" }
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-2">
      <span className="text-sm text-ink">
        {name} · {t(enabled ? ".enabled" : ".disabled")}
        {enabledByLevel && <span className="block text-mute">{t(".enabled_by_level")}</span>}
      </span>
      <ActionForm action={PILOT_PATH} method="patch">
        {Object.entries(fields).map(([field, value]) => (
          <input key={field} type="hidden" name={field} value={value} autoComplete="off" />
        ))}
        <Button type="submit" variant="secondary">
          {t(enabled ? ".disable" : ".enable", { name })}
        </Button>
      </ActionForm>
    </li>
  )
}
