import type { DeletionRequestsModel } from "#contracts/teams/deletion-requests.ts"
import deletionRequests from "#i18n/generated/teams/deletion_requests.ts"
import { l, scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Icon } from "#web/components/icon.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { RevealMore, useReveal } from "#web/components/reveal.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { Due } from "./due.tsx"

const t = scope(deletionRequests, "teams.deletion_requests.index")

/** « Demandes de suppression » en attente, la plus proche échéance d'abord ; une ligne mène à la fiche du compte. */
export function DeletionRequests({ requests }: DeletionRequestsModel) {
  const reveal = useReveal(requests.length)
  return (
    <Shell title={t(".page_title")}>
      <PageHeader title={t(".title")} back={{ label: t(".back"), href: "/teams" }} />
      {requests.length === 0 ? (
        <EmptyState title={t(".empty_title")} description={t(".empty_description")} icon="inbox" />
      ) : (
        <section id="deletion_requests" aria-label={t(".title")}>
          <ul ref={reveal.ref} className="divide-y divide-line overflow-hidden rounded-card border border-line bg-white shadow-card">
            {requests.map((row, index) => (
              <li
                key={row.publicId}
                id={`deletion_request_${row.publicId}`}
                className="relative flex items-center gap-3 px-4 py-4 active:bg-mist sm:px-5"
                {...reveal.item(index)}
              >
                <div className="min-w-0 flex-1">
                  <A
                    href={row.contact === null ? "/teams/accounts" : `/teams/accounts?${new URLSearchParams({ contact: row.contact })}`}
                    className="block truncate font-medium text-ink after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-brand"
                  >
                    {row.displayName}
                  </A>
                  <p className="mt-0.5 text-sm text-mute">{t(".received", { date: l(row.requestedOn, "due_short") })}</p>
                  <div className="mt-1.5">
                    <Due dueOn={row.dueOn} stage={row.stage} />
                  </div>
                </div>
                <Icon name="chevron-right" variant="mini" className="text-mute" />
              </li>
            ))}
          </ul>
          <div className="mt-3">
            <RevealMore reveal={reveal} />
          </div>
        </section>
      )}
    </Shell>
  )
}
