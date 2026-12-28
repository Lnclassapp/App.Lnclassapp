import { useState } from "react"
import type { ModerationModel } from "#contracts/communication/moderations.ts"
import moderations from "#i18n/generated/communication/moderations.ts"
import { scope } from "#i18n/index.ts"
import { Field } from "#web/components/field.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { Pagination } from "#web/components/pagination.tsx"
import { SearchButton, SearchForm, SearchResults } from "#web/components/search-form.tsx"
import { EmptyState, LoadingState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useShellUser } from "#web/lib/shell-context.tsx"
import { AnnouncementTabs } from "../shared/tabs.tsx"
import { ModeratedMessage } from "./moderated-message.tsx"

const t = scope(moderations, "communication.moderations.index")

/** `communication/moderations/index` : « Enseignants » (direction) et « Toutes » (équipe), les annonces en cours qu'on peut retirer. */
export function Moderation({ model }: { model: ModerationModel }) {
  const { role } = useShellUser()
  const audience = role === "team" ? "team" : "school_admin"
  const { q, page, pages } = model
  return (
    <Shell title={t(`.page_title.${audience}`)} navKey="announcements">
      <PageHeader title={t(".title")} />
      <AnnouncementTabs role={role} current="moderation" />
      {audience === "team" && (
        <SearchForm
          action="/announcements/moderation"
          id="moderation-filter"
          role="search"
          aria-label={t(".filter.label")}
          className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <div className="min-w-0 sm:flex-1">
            <Field name="q" as="search" label={t(".filter.school")} hint={t(".filter.hint")} defaultValue={q} autoComplete="off" />
          </div>
          <SearchButton variant="secondary" icon="magnifying-glass">
            {t(".filter.submit")}
          </SearchButton>
        </SearchForm>
      )}
      <SearchResults id="moderated_announcements" className="group block">
        <div className="hidden group-aria-busy:block">
          <LoadingState variant="skeleton" />
        </div>
        <div className="space-y-5 group-aria-busy:hidden">
          {model.rows.length === 0 ? (
            <EmptyState title={t(`.empty.${q === "" ? audience : "search"}`)} icon="megaphone" />
          ) : (
            <>
              <Rows rows={model.rows} />
              <Pagination page={page} pages={pages} />
            </>
          )}
        </div>
      </SearchResults>
    </Shell>
  )
}

/** Une annonce retirée quitte la liste sans la relire, comme en Rails ; la liste suivante ne l'a plus. */
function Rows({ rows }: Pick<ModerationModel, "rows">) {
  const [withdrawn, setWithdrawn] = useState<readonly string[]>([])
  return (
    <ul id="moderated_announcements_list" className="grid gap-3 sm:grid-cols-2">
      {rows
        .filter(({ card }) => !withdrawn.includes(card.publicId))
        .map((row) => (
          <ModeratedMessage key={row.card.publicId} row={row} onWithdrawn={(publicId) => setWithdrawn((ids) => [...ids, publicId])} />
        ))}
    </ul>
  )
}
