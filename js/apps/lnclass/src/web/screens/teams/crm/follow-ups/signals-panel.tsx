import type { FollowUpsModel } from "#contracts/teams/crm/follow-ups.ts"
import signals from "#i18n/generated/teams/crm/signals.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Pagination } from "#web/components/pagination.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { cx } from "#web/lib/cx.ts"
import { SignalCard, SignalTableRow } from "./signal-row.tsx"

const t = scope(signals, "teams.crm.signals")
const SCOPES = [
  { key: "mine", all: false, href: "/teams/follow-ups?tab=signals" },
  { key: "all", all: true, href: "/teams/follow-ups?scope=all&tab=signals" },
] as const

/** « À relancer » : mes écoles, ou toutes avec leur responsable. */
export function SignalsPanel({ page: { rows, page, pages }, allSchools }: { page: FollowUpsModel["signals"]; allSchools: boolean }) {
  const columns = allSchools ? (["school", "owner", "reasons"] as const) : (["school", "reasons"] as const)
  return (
    <>
      <nav className="mb-4 flex gap-2" aria-label={t(".scope_label")}>
        {SCOPES.map(({ key, all, href }) => (
          <A
            key={key}
            href={href}
            className={cx("rounded-full px-3 py-2 text-sm", all === allSchools ? "bg-brand text-on-brand" : "text-mute hover:text-ink")}
            aria-current={all === allSchools ? "true" : undefined}
          >
            {t(`.scope.${key}`)}
          </A>
        ))}
      </nav>
      {rows.length === 0 ? (
        <EmptyState title={t(".empty")} icon="check-circle" />
      ) : (
        <>
          <div className="hidden md:block">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{t(".tabs.signals")}</caption>
              <thead className="text-mute">
                <tr>
                  {columns.map((column) => (
                    <th key={column} scope="col" className="pr-4 pb-2 font-medium">
                      {t(`.columns.${column}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <SignalTableRow key={row.schoolPublicId} row={row} owner={allSchools} />
                ))}
              </tbody>
            </table>
          </div>
          <div className="space-y-3 md:hidden">
            {rows.map((row) => (
              <SignalCard key={row.schoolPublicId} row={row} owner={allSchools} />
            ))}
          </div>
          <Pagination page={page} pages={pages} param="signals_page" />
        </>
      )}
    </>
  )
}
