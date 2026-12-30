import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { useState } from "react"
import type { UserModel, UserSheetModel } from "#contracts/teams/cockpit/users.ts"
import users from "#i18n/generated/teams/cockpit/users.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { DASH } from "../../cockpit-helper.ts"
import { FrameError } from "../../dashboards/frame-error.tsx"
import { CockpitTabs } from "../tabs.tsx"
import { userApp, userDuration, userFullName, userLastActive, userListLabel, userListPath, userSubtitle } from "../users-helper.ts"
import { Activity } from "./activity.tsx"
import { Contact } from "./contact.tsx"
import { Interview } from "./interview.tsx"

const t = scope(users, "teams.cockpit.users")

export const ShowUser = (model: UserModel) =>
  model.failed ? (
    <Shell title={t(".index.page_title")} navKey="dashboard">
      <header className="mb-5">
        <h1 className="font-display text-2xl font-medium text-ink">{t(".index.title")}</h1>
      </header>
      <CockpitTabs current="users" week={model.askedWeek} />
      <FrameError />
    </Shell>
  ) : (
    <Sheet {...model} />
  )

function Sheet({ askedWeek, today, failed: _, ...read }: Extract<UserModel, { failed: false }>) {
  // La fiche de l'autre équipier vaut jusqu'à la prochaine lecture de la page.
  const [conflict, setConflict] = useState<{ over: UserSheetModel["events"]; sheet: UserSheetModel } | null>(null)
  const sheet = conflict?.over === read.events ? conflict.sheet : read
  const { usage } = sheet
  const name = userFullName(usage)
  return (
    <Shell title={t(".show.page_title", { name })} navKey="dashboard">
      <header className="mb-5">
        <A
          href={userListPath(usage)}
          className="inline-flex min-h-tap items-center text-sm text-brand focus-visible:outline-2 focus-visible:outline-brand"
        >
          {t(".show.back", { list: userListLabel(usage) })}
        </A>
        <h1 className="font-display text-2xl font-medium text-ink">{name}</h1>
        <p className="mt-1 text-sm text-mute">{userSubtitle(usage, today)}</p>
      </header>
      <CockpitTabs current="users" week={askedWeek} />
      <Contact usage={usage} viewerName={sheet.viewerName} />
      <Figures usage={usage} today={today} />
      <Interview
        usage={usage}
        interview={sheet.interview}
        editorName={sheet.editorName}
        onConflict={(theirs) => setConflict({ over: read.events, sheet: theirs })}
      />
      <Activity events={sheet.events} />
    </Shell>
  )
}

function Figures({ usage, today }: { usage: UserSheetModel["usage"]; today: CalendarDate }) {
  const origin = [usage.originSource, usage.originCampaign].filter((part) => part !== null).join(" · ")
  const figures = [
    ["last_active", userLastActive(usage, today)],
    ["active_days", usage.activeDays30],
    ...(usage.role === "student" ? ([["exercises", usage.exercisesCompleted]] as const) : []),
    ["seconds_7", userDuration(usage.seconds7)],
    ["seconds_30", userDuration(usage.seconds30)],
    ["app", userApp(usage)],
    ["origin", origin.trim() || DASH],
  ] as const
  return (
    <section aria-labelledby="figures-title" className="mb-5 rounded-card border border-line bg-white p-5">
      <h2 id="figures-title" className="sr-only">
        {t(".show.figures")}
      </h2>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {figures.map(([key, value]) => (
          <div key={key}>
            <dt className="text-xs text-mute">{t(`.table.${key}`)}</dt>
            <dd className="text-xl font-medium tabular-nums text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
