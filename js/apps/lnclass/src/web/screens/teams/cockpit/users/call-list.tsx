import type { CallListModel } from "#contracts/teams/cockpit/users.ts"
import users from "#i18n/generated/teams/cockpit/users.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { dayLabel } from "../../cockpit-helper.ts"
import { userFullName, userPath } from "../users-helper.ts"

const t = scope(users, "teams.cockpit.users.call_list")
const tRole = scope(users, "teams.cockpit.users.role")

/** Le tirage de la semaine suit le rôle choisi, jamais les autres filtres ; personne à appeler : pas de carte. */
export const CallList = ({ weekMonday, entries }: CallListModel) =>
  entries.length > 0 && (
    <section aria-labelledby="call-list-title" className="mb-5 rounded-card border border-line bg-white p-5">
      <h2 id="call-list-title" className="text-base font-medium text-ink">
        {t(".title", { count: entries.length })}
      </h2>
      <p className="mt-1 mb-3 text-xs text-mute">{t(".subtitle", { monday: dayLabel(weekMonday) })}</p>
      <ul className="divide-y divide-line">
        {entries.map(({ publicId, firstName, lastName, role, schoolName, reason }) => (
          <li key={publicId}>
            <A
              href={userPath(publicId)}
              className="flex min-h-tap items-center justify-between gap-3 py-2 focus-visible:outline-2 focus-visible:outline-brand"
            >
              <span>
                <span className="block text-sm font-medium text-ink">{userFullName({ firstName, lastName })}</span>
                <span className="block text-xs text-mute">
                  {[tRole(`.${role}`), schoolName].filter((part) => part !== null).join(" · ")}
                </span>
              </span>
              <span className="rounded-full bg-mist px-2 py-0.5 text-xs text-ink">{t(`.reasons.${reason}`)}</span>
            </A>
          </li>
        ))}
      </ul>
    </section>
  )
