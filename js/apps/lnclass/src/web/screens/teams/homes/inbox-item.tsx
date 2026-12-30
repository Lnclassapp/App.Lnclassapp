import type { TeamInboxItem } from "#contracts/teams/homes.ts"
import home from "#i18n/generated/teams/cockpit/home.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Due } from "../deletion-requests/due.tsx"
import { INBOX_ICONS, teamInboxAge, teamInboxPath } from "../team-home-helper.ts"

const t = scope(home, "teams.homes.show.inbox")

/** Une ligne de « À traiter » : pastille de la sorte, titre, compte, ancienneté (échéance pour une suppression) et le lien vers son écran. */
export function InboxItem({ item }: { item: TeamInboxItem }) {
  const [icon, tint] = INBOX_ICONS[item.kind]
  const account = item.account || t(".unknown_account")
  const action = t(`.kinds.${item.kind}.action`)
  return (
    <li data-kind={item.kind} data-reference={item.reference} className="flex items-center gap-3 py-3">
      <span className={`grid size-10 shrink-0 place-items-center rounded-full ${tint}`} aria-hidden="true">
        <Icon name={icon} size="md" />
      </span>
      <div className="min-w-0 flex-1">
        <p data-title="" className="text-sm font-medium text-ink">
          {t(`.kinds.${item.kind}.title`)}
        </p>
        <p className="text-sm text-mute">
          <span className="break-words">{account}</span> · {teamInboxAge(item.ageDays)}
        </p>
        {item.due && (
          <div className="mt-1">
            <Due {...item.due} />
          </div>
        )}
      </div>
      <Button href={teamInboxPath(item)} variant="secondary" size="sm" aria-label={`${action} · ${account}`}>
        {action}
      </Button>
    </li>
  )
}
