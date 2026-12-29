import type { RevisionContactsModel } from "#contracts/teams/revision-reports.ts"
import revisionReports from "#i18n/generated/teams/revision_reports.ts"
import { l, scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Pagination } from "#web/components/pagination.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { Filters, reportPath } from "./filters.tsx"

const t = scope(revisionReports, "teams.revision_reports.contacts")

/** Les numéros laissés pour une fiche imprimable, le plus récent d'abord. */
export const RevisionContacts = ({ filters, contacts, page, pages }: RevisionContactsModel) => (
  <Shell title={t(".title")} navKey="dashboard">
    <section className="space-y-5">
      <h1 className="font-display text-2xl font-medium text-ink">{t(".title")}</h1>
      <Filters filters={filters} destination="/teams/dashboard/fiches/contacts" />
      {contacts.length === 0 ? (
        <EmptyState title={t(".empty")} />
      ) : (
        <>
          <ul id="revision-contacts" className="divide-y divide-line rounded-card border border-line bg-white">
            {contacts.map(({ phone, shortPath, createdAt }) => (
              <li key={`${shortPath} ${phone}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <a href={`tel:+225${phone}`} className="inline-flex min-h-tap items-center text-brand-strong underline">
                  {phone}
                </a>
                <span className="text-sm text-mute">{`${shortPath} · ${l(createdAt, "short")}`}</span>
              </li>
            ))}
          </ul>
          <Pagination page={page} pages={pages} />
        </>
      )}
      <A href={reportPath("/teams/dashboard/fiches", filters)} className="text-brand-strong underline">
        {t(".back")}
      </A>
    </section>
  </Shell>
)
