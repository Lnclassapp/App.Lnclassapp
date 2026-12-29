import type { UserSheetModel } from "#contracts/teams/cockpit/users.ts"
import users from "#i18n/generated/teams/cockpit/users.ts"
import { scope } from "#i18n/index.ts"
import { userMoment } from "../users-helper.ts"

const t = scope(users, "teams.cockpit.users.activity")

export const Activity = ({ events }: Pick<UserSheetModel, "events">) => (
  <section aria-labelledby="activity-title" className="mb-5 rounded-card border border-line bg-white p-5">
    <h2 id="activity-title" className="text-base font-medium text-ink">
      {t(".title")}
    </h2>
    {events.length === 0 ? (
      <p className="mt-2 text-sm text-mute">{t(".empty")}</p>
    ) : (
      <ol className="mt-2 divide-y divide-line">
        {events.map(({ key, at }, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: deux faits peuvent porter le même nom à la même heure ; la liste ne bouge pas
          <li key={index} className="flex justify-between gap-3 py-2 text-sm">
            <span className="text-ink">{t.dynamic(`.labels.${key}`)}</span>
            <time dateTime={at} className="shrink-0 whitespace-nowrap text-mute">
              {userMoment(at)}
            </time>
          </li>
        ))}
      </ol>
    )}
  </section>
)
