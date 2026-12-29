import { UserUsageReadPort } from "@lnclass/domain/analytics/ports/user-usage-read-port"
import type { UsersModel } from "#contracts/teams/cockpit/users.ts"
import users from "#i18n/generated/teams/cockpit/users.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { cx } from "#web/lib/cx.ts"
import { dayLabel, withQuery } from "../../cockpit-helper.ts"
import { FrameError } from "../../dashboards/frame-error.tsx"
import { COCKPIT_PATHS, CockpitTabs } from "../tabs.tsx"
import { CallList } from "./call-list.tsx"
import { Filters } from "./filters.tsx"
import { Table } from "./table.tsx"

const t = scope(users, "teams.cockpit.users.index")

export function UsersIndex(model: UsersModel) {
  const since = model.list?.measuredSince
  return (
    <Shell title={t(".page_title")} navKey="dashboard">
      <header className="mb-5">
        <h1 className="font-display text-2xl font-medium text-ink">{t(".title")}</h1>
        <p className="mt-1 text-sm text-mute">
          {t(".subtitle")} · {since ? t(".measured_since", { date: dayLabel(since) }) : t(".not_measured")}
        </p>
      </header>
      <CockpitTabs current="users" week={model.askedWeek} />
      {/* biome-ignore lint/a11y/useSemanticElements: les liens de Rails, dans un groupe nommé */}
      <div role="group" aria-label={t(".roles.label")} className="mb-5 flex flex-wrap gap-2">
        {UserUsageReadPort.ROLES.map((role) => (
          <A
            key={role}
            href={withQuery(COCKPIT_PATHS.users, { role })}
            aria-current={role === model.role ? "true" : undefined}
            className={cx(
              "inline-flex min-h-tap items-center rounded-ln px-5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-brand",
              role === model.role ? "bg-ink text-white" : "bg-mist text-ink hover:bg-line",
            )}
          >
            {t(`.roles.${role}`)}
          </A>
        ))}
      </div>
      <Filters role={model.role} filters={model.filters} list={model.list} />
      {model.failed ? (
        <FrameError />
      ) : (
        <>
          <CallList {...model.callList} />
          <Table role={model.role} filters={model.filters} list={model.list} today={model.today} />
          <p className="mt-5 text-sm text-mute">{t(".footer")}</p>
        </>
      )}
    </Shell>
  )
}
