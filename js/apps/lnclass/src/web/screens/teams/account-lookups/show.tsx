import type { AccountLookupModel } from "#contracts/teams/account-lookups.ts"
import accountDeletions from "#i18n/generated/teams/account_deletions.ts"
import accountLookups from "#i18n/generated/teams/account_lookups.ts"
import { l, scope } from "#i18n/index.ts"
import { FIELD_INPUT, FIELD_VALID } from "#web/components/field.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { SearchButton, SearchForm, SearchResults } from "#web/components/search-form.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { cx } from "#web/lib/cx.ts"
import { useDeletion } from "../account-deletions/deleted-account.ts"
import { Result } from "./result.tsx"

const t = scope(accountLookups, "teams.account_lookups.show")
const deletion = scope(accountDeletions, "teams.account_deletions.create")

/** « Débloquer un compte » : la recherche par numéro exact, sans annuaire ; elle part seule au numéro complet. */
export function AccountLookup({ contact, account }: AccountLookupModel) {
  const { requestedOn, forget } = useDeletion(contact)
  return (
    <Shell title={t(".page_title")}>
      <PageHeader title={t(".title")} subtitle={t(".subtitle")} back={{ label: t(".back"), href: "/teams" }} />
      <SearchForm
        action="/teams/accounts"
        id="account-lookup-form"
        role="search"
        aria-label={t(".search_label")}
        digits
        minLength={0}
        onSubmit={forget}
        className="mb-6 rounded-card border border-line bg-white p-4 shadow-card"
      >
        <label htmlFor="account_lookup_contact" className="mb-1.5 block text-sm font-medium text-ink">
          {t(".contact")}
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            type="tel"
            name="contact"
            id="account_lookup_contact"
            defaultValue={contact}
            required
            maxLength={20}
            inputMode="tel"
            autoComplete="off"
            placeholder={t(".contact_placeholder")}
            aria-describedby="account_lookup_contact_hint"
            data-autofocus=""
            className={cx(FIELD_INPUT, "min-h-tap sm:flex-1", FIELD_VALID)}
          />
          <SearchButton icon="magnifying-glass">{t(".submit")}</SearchButton>
        </div>
        <p id="account_lookup_contact_hint" className="mt-1.5 text-sm text-mute">
          {t(".contact_hint")}
        </p>
      </SearchForm>
      <SearchResults id="account_lookup">
        {requestedOn !== null ? (
          <div id="account-lookup-result" aria-live="polite">
            <EmptyState
              title={deletion(".title")}
              description={deletion(".description", { requested_on: l(requestedOn, "long") })}
              icon="trash"
            />
          </div>
        ) : account ? (
          <Result key={account.publicId} account={account} />
        ) : contact.trim() !== "" ? (
          <div id="account-lookup-not-found">
            <EmptyState title={t(".not_found_title")} description={t(".not_found_description", { contact })} icon="magnifying-glass" />
          </div>
        ) : (
          <EmptyState title={t(".prompt_title")} description={t(".prompt_description")} icon="phone" />
        )}
      </SearchResults>
    </Shell>
  )
}
