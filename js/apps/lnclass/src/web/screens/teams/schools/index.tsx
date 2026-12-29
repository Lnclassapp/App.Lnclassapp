import type { SchoolsModel } from "#contracts/teams/schools.ts"
import layouts from "#i18n/generated/shared/layouts.ts"
import pipeline from "#i18n/generated/teams/crm/pipeline.ts"
import texts from "#i18n/generated/teams/schools.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"
import { Icon } from "#web/components/icon.tsx"
import { InfoTip } from "#web/components/info-tip.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { Pagination } from "#web/components/pagination.tsx"
import { SearchResults } from "#web/components/search-form.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { TableFrame } from "../taxonomy-parts.tsx"
import { CodesMenu } from "./codes-menu.tsx"
import { Filters } from "./filters.tsx"
import { SchoolRow } from "./school-row.tsx"
import { filled, IMPORT_PATH, SCHOOLS_PATH } from "./schools-parts.ts"

const t = scope(texts, "teams.schools.index")
const tPipeline = scope(pipeline, "teams.schools.index.columns")
const tTips = scope(layouts, "shared.info_tips")
const COLUMNS = ["school", "drena", "type", "cycle", "status", "classrooms", "teachers"] as const
const CRM_COLUMNS = ["stage", "owner"] as const

const ImportButton = () => (
  <Button href={IMPORT_PATH} icon="arrow-up-tray" modal>
    {t(".import")}
  </Button>
)

/** La liste nationale des établissements, sans leur code. */
export function Schools(model: SchoolsModel) {
  const { filters, totalCount, page, pages } = model
  // L'étape et le responsable ne bornent pas une régénération : le menu s'efface plutôt que de viser plus que la liste.
  const byCrm = filled({ stage: filters.stage ?? "", owner: filters.owner ?? "" }).length > 0
  return (
    <Shell title={t(".page_title")}>
      <PageHeader title={t(".title")} subtitle={t(".subtitle")}>
        {/* Les menus restent à droite de l'import dès sm : ce bloc ne se replie pas, le titre cède la place. */}
        <div id="schools-header-actions" className="flex flex-wrap items-center gap-3 sm:shrink-0 sm:flex-nowrap">
          <ImportButton />
          <ClassroomsMenu />
          {model.canRegenerateCodes && !byCrm && <CodesMenu filters={filters} empty={totalCount === 0} />}
        </div>
        <GenerateClassrooms schoolYear={model.schoolYear} />
      </PageHeader>
      <Filters filters={filters} canManageCrm={model.canManageCrm} drenas={model.drenas} owners={model.owners} />
      <SearchResults id="schools">
        <p id="schools_total" className="mb-3 text-sm text-mute" aria-live="polite">
          {t(".total", { count: totalCount })}
        </p>
        {model.schools.length > 0 ? <SchoolsTable {...model} /> : <Empty filtered={filled(filters).length > 0} />}
        <div className="mt-5">
          <Pagination page={page} pages={pages} />
        </div>
      </SearchResults>
    </Shell>
  )
}

const ClassroomsMenu = () => (
  <Dropdown
    label={t(".classrooms_menu_label")}
    id="schools-classrooms-menu"
    fixed
    trigger={
      <span className="flex items-center gap-2 pl-2 text-sm font-medium whitespace-nowrap text-ink">
        <Icon name="rectangle-group" size="sm" /> {t(".classrooms_menu")}
      </span>
    }
  >
    <DropdownItem dialog="generate-classrooms-modal" icon="sparkles">
      {t(".generate")}
    </DropdownItem>
    <DropdownItem href="/teams/classroom-plan" icon="calculator">
      {t(".classroom_plan")}
    </DropdownItem>
  </Dropdown>
)

const GenerateClassrooms = ({ schoolYear }: Pick<SchoolsModel, "schoolYear">) => (
  <Modal
    title={t(".generate_title")}
    id="generate-classrooms-modal"
    footer={
      <>
        <ModalClose variant="secondary">{t(".generate_cancel")}</ModalClose>
        <Button type="submit" form="generate-classrooms-form" icon="sparkles">
          {t(".generate_confirm")}
        </Button>
      </>
    }
  >
    <ActionForm action={`${SCHOOLS_PATH}/classroom-generations`} id="generate-classrooms-form" className="space-y-3 text-sm">
      <p className="text-ink">{t(".generate_intro")}</p>
      <ul id="generate-classrooms-rules" className="list-disc space-y-1 pl-5 text-mute">
        <li>{t.rich(".generate_rule_scope_html", { year: schoolYear })}</li>
        <li>{t(".generate_rule_plan")}</li>
        <li>{t(".generate_rule_untouched")}</li>
      </ul>
      <p className="text-mute">{t(".generate_background")}</p>
    </ActionForm>
  </Modal>
)

const SchoolsTable = ({ schools, canManageCrm }: Pick<SchoolsModel, "schools" | "canManageCrm">) => (
  <TableFrame>
    <table className="w-full min-w-4xl text-left text-sm">
      <caption className="sr-only">{t(".caption")}</caption>
      <thead className="border-b border-line text-xs text-mute">
        <tr>
          {COLUMNS.map((column) => (
            <th key={column} scope="col" className="px-4 py-3 font-medium">
              {t(`.columns.${column}`)}
              {/* Les statuts s'expliquent une fois, dans l'en-tête. */}
              {column === "status" && <InfoTip label={t(".columns.status")}>{tTips(".school_status")}</InfoTip>}
            </th>
          ))}
          {canManageCrm &&
            CRM_COLUMNS.map((column) => (
              <th key={column} scope="col" className="hidden px-4 py-3 font-medium sm:table-cell">
                {tPipeline(`.${column}`)}
              </th>
            ))}
          <th scope="col" className="sticky-actions px-4 py-3">
            <span className="sr-only">{t(".columns.actions")}</span>
          </th>
        </tr>
      </thead>
      <tbody id="schools_list" className="divide-y divide-line">
        {schools.map((school) => (
          <SchoolRow key={school.publicId} school={school} />
        ))}
      </tbody>
    </table>
  </TableFrame>
)

const Empty = ({ filtered }: { filtered: boolean }) => (
  <div id="schools_empty">
    {filtered ? (
      <EmptyState title={t(".no_match_title")} description={t(".no_match_description")} icon="magnifying-glass">
        <Button href={SCHOOLS_PATH} variant="secondary" icon="x-mark">
          {t(".clear_filters")}
        </Button>
      </EmptyState>
    ) : (
      <EmptyState title={t(".empty_title")} description={t(".empty_description")} icon="building-library">
        <ImportButton />
      </EmptyState>
    )}
  </div>
)
