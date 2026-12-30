import { RevisionShortPath } from "@lnclass/domain/catalog/entities/revision-short-path"
import revisionCampaigns from "#i18n/generated/teams/revision_campaigns.ts"
import { scope } from "#i18n/index.ts"
import { FieldError } from "#web/components/field.tsx"
import { cx } from "#web/lib/cx.ts"
import { useFormField } from "#web/lib/forms.ts"

const t = scope(revisionCampaigns, "teams.revision_campaigns.short_path_field")

/** L'adresse courte, précédée du site ; laissée vide à la création, la campagne prend `placeholder`. */
export function ShortPathField({ host, placeholder }: { host: string; placeholder?: string }) {
  const { id, name, value, error, aria } = useFormField("short_path", { hint: true })
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className={cx("block text-sm font-medium text-ink", error && "mb-0")}>
        {t(".label")}
      </label>
      <div
        className={cx(
          "flex min-h-tap items-stretch overflow-hidden rounded-ln border bg-white focus-within:ring-4 focus-within:ring-brand/20",
          error ? "border-error" : "border-line focus-within:border-brand",
        )}
      >
        <span className="flex items-center border-r border-line bg-mist px-3 text-sm text-mute" aria-hidden="true">
          {`${host}/`}
        </span>
        <input
          type="text"
          id={id}
          name={name}
          defaultValue={typeof value === "string" ? value : undefined}
          placeholder={placeholder}
          maxLength={RevisionShortPath.MAX}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          {...aria}
          className="min-w-0 flex-1 border-0 bg-transparent px-3 text-base text-ink outline-none placeholder:text-mute"
        />
      </div>
      <p id={`${id}_hint`} className="text-sm text-mute">
        {placeholder === undefined ? t(".hint") : t(".hint_auto", { path: placeholder })}
      </p>
      {error && <FieldError id={`${id}_error`}>{error}</FieldError>}
    </div>
  )
}
