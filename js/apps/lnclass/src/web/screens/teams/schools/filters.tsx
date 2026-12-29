import { Stage } from "@lnclass/domain/crm/entities/stage"
import { School } from "@lnclass/domain/school/entities/school"
import { useEffect, useRef } from "react"
import type { SchoolsModel } from "#contracts/teams/schools.ts"
import common from "#i18n/generated/shared/common.ts"
import crm from "#i18n/generated/teams/crm/common.ts"
import pipeline from "#i18n/generated/teams/crm/pipeline.ts"
import schools from "#i18n/generated/teams/schools.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { type Choice, FIELD_INPUT, FIELD_VALID } from "#web/components/field.tsx"
import { Icon } from "#web/components/icon.tsx"
import { SearchButton, SearchForm } from "#web/components/search-form.tsx"
import { cx } from "#web/lib/cx.ts"
import { SCHOOLS_PATH } from "./schools-parts.ts"

const t = scope(schools, "teams.schools.filters")
const tCommon = scope(common, "school_types")
const tCrm = scope(pipeline, "teams.schools.filters")
const tStage = scope(crm, "teams.crm.common.stages")

type FiltersProps = Pick<SchoolsModel, "filters" | "canManageCrm" | "drenas" | "owners">

/** La recherche part pendant la frappe, une liste dès qu'elle change ; « Filtrer » sert sans JavaScript. */
export function Filters({ filters, canManageCrm, drenas, owners }: FiltersProps) {
  const search = useRef<HTMLInputElement>(null)
  // Filtres effacés ou page précédente : le champ suit l'adresse, sauf pendant la frappe.
  useEffect(() => {
    const field = search.current
    if (field && field !== document.activeElement) field.value = filters.search ?? ""
  }, [filters.search])
  const clear = () => {
    if (search.current) search.current.value = ""
  }
  return (
    <SearchForm
      action={SCHOOLS_PATH}
      id="schools-filters"
      role="search"
      aria-label={t(".label")}
      className="mb-6 grid items-end gap-3 rounded-card border border-line bg-white p-4 shadow-card sm:grid-cols-2 lg:grid-cols-4"
    >
      <div className="space-y-1.5 sm:col-span-2">
        <label htmlFor="filter_search" className="block text-sm font-medium text-ink">
          {t(".search")}
        </label>
        <div className="relative">
          <Icon name="magnifying-glass" size="sm" className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-mute" />
          <input
            ref={search}
            type="search"
            name="search"
            id="filter_search"
            defaultValue={filters.search ?? ""}
            placeholder={t(".search_placeholder")}
            autoComplete="off"
            className={cx(FIELD_INPUT, "min-h-tap pl-10", FIELD_VALID)}
          />
        </div>
      </div>
      <Select
        name="drena"
        label={t(".drena")}
        value={filters.drena}
        choices={[[t(".all_drena"), ""], ...drenas.map(({ name, publicId }): Choice => [name, publicId])]}
      />
      <Select
        name="school_type"
        label={t(".school_type")}
        value={filters.school_type}
        choices={[[t(".all_school_type"), ""], ...School.SCHOOL_TYPES.map((type): Choice => [tCommon.dynamic(`.${type}`), type])]}
      />
      <Select
        name="cycle"
        label={t(".cycle")}
        value={filters.cycle}
        choices={[[t(".all_cycle"), ""], ...School.CYCLES.map((cycle): Choice => [t.dynamic(`teams.schools.cycles.${cycle}`), cycle])]}
      />
      <Select
        name="status"
        label={t(".status")}
        value={filters.status}
        choices={[
          [t(".all_status"), ""],
          ...School.STATUSES.map((status): Choice => [tCommon.dynamic(`school_statuses.${status}`), status]),
        ]}
      />
      {canManageCrm && (
        <>
          <Select
            name="stage"
            label={tCrm(".stage")}
            value={filters.stage}
            choices={[[tCrm(".all_stage"), ""], ...Stage.DISPLAYED.map((stage): Choice => [tStage.dynamic(`.${stage}`), stage])]}
          />
          <Select
            name="owner"
            label={tCrm(".owner")}
            value={filters.owner}
            choices={[
              [tCrm(".all_owner"), ""],
              [tCrm(".owner_me"), "me"],
              [tCrm(".owner_none"), "none"],
              ...owners.map(({ name, publicId }): Choice => [name, publicId]),
            ]}
          />
        </>
      )}
      <div className="flex flex-wrap gap-3 sm:col-span-2 lg:justify-end">
        <SearchButton icon="funnel">{t(".submit")}</SearchButton>
        <Button href={SCHOOLS_PATH} variant="ghost" onClick={clear}>
          {t(".reset")}
        </Button>
      </div>
    </SearchForm>
  )
}

type SelectProps = { name: string; label: string; value: string | undefined; choices: readonly Choice[] }
const Select = ({ name, label, value = "", choices }: SelectProps) => (
  <div className="space-y-1.5">
    <label htmlFor={`filter_${name}`} className="block text-sm font-medium text-ink">
      {label}
    </label>
    <div className="relative">
      <select
        key={value}
        id={`filter_${name}`}
        name={name}
        defaultValue={value}
        className={cx(FIELD_INPUT, "min-h-tap appearance-none pr-10", FIELD_VALID)}
      >
        {choices.map(([text, choice]) => (
          <option key={choice} value={choice}>
            {text}
          </option>
        ))}
      </select>
      <Icon name="chevron-down" variant="mini" className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-mute" />
    </div>
  </div>
)
