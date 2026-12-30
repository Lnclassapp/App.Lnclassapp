import type { DrenasModel } from "#contracts/teams/drenas.ts"
import texts from "#i18n/generated/teams/drenas.ts"
import { scope } from "#i18n/index.ts"
import { ModalLink } from "#web/components/frame.tsx"
import { Icon } from "#web/components/icon.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { NewLink, REFERENTIAL_PATH, TableFrame } from "../taxonomy-parts.tsx"
import { DrenaRow } from "./drena-row.tsx"

const t = scope(texts, "teams.drenas.index")

/** Les DRENA par nom ; leur slug est celui que citent les fichiers d'import. */
export const Drenas = ({ drenas }: DrenasModel) => (
  <Shell title={t(".page_title")} navKey="referential">
    <PageHeader title={t(".title")} subtitle={t(".subtitle")} back={{ label: t(".back"), href: REFERENTIAL_PATH }}>
      {/* Les deux boutons restent sur une ligne dès sm (UDR-0053) : le sous-titre cède la place. */}
      <div id="drenas-header-actions" className="flex flex-wrap items-center gap-3 sm:shrink-0 sm:flex-nowrap">
        <ModalLink href="/teams/imports/new?kind=drenas" className="ui-button ui-button-secondary ui-button-md">
          <Icon name="arrow-up-tray" size="md" />
          {t(".import")}
        </ModalLink>
        <NewLink href="/teams/drenas/new">{t(".new")}</NewLink>
      </div>
    </PageHeader>
    <TableFrame>
      <table className="w-full min-w-2xl text-left text-sm">
        <thead className="border-b border-line text-xs text-mute">
          <tr>
            <th scope="col" className="px-4 py-3 font-medium">
              {t(".columns.name")}
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              {`${t(".columns.slug")} `}
              <span className="font-normal">({t(".columns.slug_hint")})</span>
            </th>
            <th scope="col" className="px-4 py-3 text-right font-medium">
              {t(".columns.schools")}
            </th>
            <th scope="col" className="px-4 py-3 text-right font-medium">
              {t(".columns.classrooms")}
            </th>
            <th scope="col" className="sticky-actions px-4 py-3">
              <span className="sr-only">{t(".columns.actions")}</span>
            </th>
          </tr>
        </thead>
        <tbody id="drenas" className="divide-y divide-line">
          {drenas.map((drena) => (
            <DrenaRow key={drena.publicId} drena={drena} />
          ))}
        </tbody>
      </table>
      {drenas.length === 0 && (
        <div id="drenas_empty" className="p-6">
          <EmptyState title={t(".empty_title")} description={t(".empty_description")} icon="building-library" />
        </div>
      )}
    </TableFrame>
  </Shell>
)
