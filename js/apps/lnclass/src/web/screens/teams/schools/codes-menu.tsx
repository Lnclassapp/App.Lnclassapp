import type { SCHOOL_FILTERS, SchoolFiltersModel } from "#contracts/teams/schools.ts"
import texts from "#i18n/generated/teams/code_regenerations.ts"
import { scope } from "#i18n/index.ts"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"
import { Icon } from "#web/components/icon.tsx"
import { filled, SCHOOLS_PATH } from "./schools-parts.ts"

/** Recopiées, mais vérifiées par le type : importer la valeur enverrait zod (22 Ko) au navigateur. */
const FILTERS: typeof SCHOOL_FILTERS = ["search", "drena", "school_type", "cycle", "status"]

const t = scope(texts, "teams.schools.index")
const TARGETS = [
  { target: "school_codes", key: "regenerate_school_codes", icon: "arrow-path" },
  { target: "classroom_links", key: "regenerate_classroom_links", icon: "link" },
] as const

/** Les régénérations de masse de la sélection filtrée ; désactivées sans établissement. La fenêtre recompte. */
export function CodesMenu({ filters, empty }: { filters: SchoolFiltersModel; empty: boolean }) {
  const kept = filled(filters).filter(([name]) => (FILTERS as readonly string[]).includes(name))
  const trigger = (
    <span className="flex items-center gap-2 pl-2 text-sm font-medium whitespace-nowrap text-ink">
      <Icon name="key" size="sm" /> {t(".codes_menu")}
    </span>
  )
  return (
    <div id="schools-codes-menu-slot" className="contents">
      <Dropdown label={t(".codes_menu_label")} id="schools-codes-menu" fixed trigger={trigger}>
        {TARGETS.map(({ target, key, icon }) => {
          const href = `${SCHOOLS_PATH}/code-regenerations/new?${new URLSearchParams([["target", target], ...kept])}`
          return (
            <DropdownItem key={target} href={empty ? null : href} icon={icon} tone="danger" modal>
              {empty ? t(".regenerate_empty", { action: t(`.${key}`) }) : t(`.${key}`)}
            </DropdownItem>
          )
        })}
      </Dropdown>
    </div>
  )
}
