import type { LevelsModel } from "#contracts/teams/levels.ts"
import texts from "#i18n/generated/teams/levels.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Icon } from "#web/components/icon.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { NewLink, REFERENTIAL_PATH, TableFrame, TableHead, TEXT_LINK } from "../taxonomy-parts.tsx"
import { LevelRow } from "./level-row.tsx"

const t = scope(texts, "teams.levels.index")
const COLUMNS = ["name", "code", "position", "cycle", "series", "classrooms", "courses"] as const

/** Les niveaux du référentiel, par position. */
export const Levels = ({ levels }: LevelsModel) => (
  <Shell title={t(".page_title")} navKey="referential">
    <PageHeader title={t(".title")} subtitle={t(".subtitle")} back={{ label: t(".back"), href: REFERENTIAL_PATH }}>
      <NewLink href="/teams/levels/new">{t(".new")}</NewLink>
    </PageHeader>
    <p id="levels-generation-help" className="mb-4 flex items-start gap-2 text-sm text-mute">
      <Icon name="information-circle" variant="mini" size="sm" className="mt-0.5 shrink-0 text-info" />
      <span>
        {t(".generation_help")}{" "}
        <A href="/teams/classroom-plan" className={TEXT_LINK}>
          {t(".classroom_plan_link")}
        </A>
      </span>
    </p>
    <TableFrame>
      <table className="w-full min-w-3xl text-left text-sm">
        <TableHead columns={COLUMNS.map((column) => t(`.columns.${column}`))}>
          <th scope="col" className="sticky-actions px-4 py-3">
            <span className="sr-only">{t(".columns.actions")}</span>
          </th>
        </TableHead>
        <tbody id="levels" className="divide-y divide-line">
          {levels.map((level) => (
            <LevelRow key={level.slug} level={level} />
          ))}
        </tbody>
      </table>
      {levels.length === 0 && (
        <div id="levels_empty" className="p-6">
          <EmptyState title={t(".empty_title")} description={t(".empty_description")} icon="queue-list" />
        </div>
      )}
    </TableFrame>
  </Shell>
)
