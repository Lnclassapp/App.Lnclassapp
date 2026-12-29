import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { UserListModel, UserRowModel, UsersModel } from "#contracts/teams/cockpit/users.ts"
import users from "#i18n/generated/teams/cockpit/users.ts"
import { numberWithDelimiter, scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { cx } from "#web/lib/cx.ts"
import { DASH, NBSP, withQuery } from "../../cockpit-helper.ts"
import { COCKPIT_PATHS } from "../tabs.tsx"
import {
  userApp,
  userDuration,
  userFullName,
  userLastActive,
  userPath,
  userPhone,
  userPlace,
  userSignedUp,
  userTel,
} from "../users-helper.ts"
import { ClearFilters, isFiltered } from "./filters.tsx"

const t = scope(users, "teams.cockpit.users.table")
const tCount = scope(users, "teams.cockpit.users.index.count")

type TableProps = Pick<UsersModel, "role" | "filters" | "today"> & { list: UserListModel }

export const Table = ({ role, filters, list, today }: TableProps) => (
  <div className="rounded-card border border-line bg-white p-5">
    <p className="mb-3 text-sm text-mute">
      {tCount(`.${role}`, { count: list.total, formatted: numberWithDelimiter(list.total, { delimiter: NBSP }) })}
    </p>
    {list.rows.length > 0 ? (
      <>
        <Rows role={role} rows={list.rows} today={today} />
        {list.pages > 1 && <Pages role={role} filters={filters} list={list} />}
      </>
    ) : isFiltered(filters) ? (
      <>
        <p className="text-sm text-mute">{t(".empty_filtered")}</p>
        <ClearFilters role={role} />
      </>
    ) : (
      <p className="text-sm text-mute">{t(`.empty.${role}`)}</p>
    )}
  </div>
)

const COLUMNS = [
  { key: "name", className: "py-2 pr-3" },
  { key: "phone", className: "px-3 py-2" },
  { key: "place", className: "px-3 py-2" },
  { key: "signed_up", className: "px-3 py-2" },
  { key: "last_active", className: "px-3 py-2" },
  { key: "active_days", className: "px-3 py-2 text-right" },
  { key: "exercises", className: "px-3 py-2 text-right" },
  { key: "seconds_7", className: "px-3 py-2 text-right" },
  { key: "seconds_30", className: "px-3 py-2 text-right" },
  { key: "app", className: "px-3 py-2" },
  { key: "origin", className: "py-2 pl-3" },
] as const

const Rows = ({ role, rows, today }: Pick<TableProps, "role" | "today"> & { rows: readonly UserRowModel[] }) => (
  <div className="overflow-x-auto">
    <table className="w-full min-w-240 text-sm tabular-nums">
      <caption className="sr-only">{t(`.caption.${role}`)}</caption>
      <thead>
        <tr className="text-left text-xs text-mute">
          {COLUMNS.map(({ key, className }) => (
            <th key={key} scope="col" className={cx(className, "font-medium")}>
              {t(`.${key}`)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {rows.map((usage) => (
          <Row key={usage.publicId} usage={usage} today={today} />
        ))}
      </tbody>
    </table>
  </div>
)

function Row({ usage, today }: { usage: UserRowModel; today: CalendarDate }) {
  const name = userFullName(usage)
  const { publicId, contact, interviewState } = usage
  return (
    <tr>
      <th scope="row" className="py-3 pr-3 text-left font-medium text-ink whitespace-nowrap">
        <A href={userPath(publicId)} className="focus-visible:outline-2 focus-visible:outline-brand">
          {name}
        </A>
        {interviewState !== "none" && <span className="block text-xs font-normal text-mute">{t(`.states.${interviewState}`)}</span>}
      </th>
      <td className="px-3 py-3 whitespace-nowrap">
        {contact === null ? (
          <span className="text-mute">{DASH}</span>
        ) : (
          <a
            href={userTel(contact)}
            aria-label={t(".call", { name })}
            className="text-ink focus-visible:outline-2 focus-visible:outline-brand"
          >
            {userPhone(contact)}
          </a>
        )}
      </td>
      <td className="px-3 py-3 whitespace-nowrap">{userPlace(usage)}</td>
      <td className="px-3 py-3 whitespace-nowrap">{userSignedUp(usage.signedUpOn, today)}</td>
      <td className="px-3 py-3 whitespace-nowrap">{userLastActive(usage, today)}</td>
      <td className="px-3 py-3 text-right">{usage.activeDays30}</td>
      <td className="px-3 py-3 text-right">{usage.exercisesCompleted ?? DASH}</td>
      <td className="px-3 py-3 text-right whitespace-nowrap">{userDuration(usage.seconds7)}</td>
      <td className="px-3 py-3 text-right whitespace-nowrap">{userDuration(usage.seconds30)}</td>
      <td className="px-3 py-3">{userApp(usage)}</td>
      <td className="py-3 pl-3">
        {usage.originSource === null ? (
          <span className="text-mute">{DASH}</span>
        ) : (
          <>
            {usage.originSource}
            {usage.originCampaign !== null && <span className="block text-xs text-mute">{usage.originCampaign}</span>}
          </>
        )}
      </td>
    </tr>
  )
}

const PAGE_LINK =
  "inline-flex min-h-tap items-center rounded-ln bg-mist px-4 text-sm font-medium text-ink hover:bg-line focus-visible:outline-2 focus-visible:outline-brand"

/** Les filtres suivent d'une page à l'autre. */
function Pages({ role, filters, list: { page, pages } }: Pick<TableProps, "role" | "filters" | "list">) {
  const pathOf = (target: number) => withQuery(COCKPIT_PATHS.users, { ...filters, role, page: String(target) })
  return (
    <nav aria-label={t(".pagination.label")} className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <span className="min-w-40">
        {page > 1 && (
          <A href={pathOf(page - 1)} rel="prev" className={PAGE_LINK}>
            {t(".pagination.previous")}
          </A>
        )}
      </span>
      <span className="text-sm text-mute">{t(".pagination.current", { page, pages })}</span>
      <span className="min-w-40 text-right">
        {page < pages && (
          <A href={pathOf(page + 1)} rel="next" className={PAGE_LINK}>
            {t(".pagination.next")}
          </A>
        )}
      </span>
    </nav>
  )
}
