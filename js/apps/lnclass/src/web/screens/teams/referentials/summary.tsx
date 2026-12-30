import type { ReferentialModel } from "#contracts/teams/referentials.ts"
import referentials from "#i18n/generated/teams/referentials.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Card } from "#web/components/card.tsx"
import { Icon } from "#web/components/icon.tsx"

const t = scope(referentials, "teams.referentials.summary")

/** Les tuiles, chacune vers son écran, puis les niveaux et leurs séries. */
export function Summary({ levels, ...model }: ReferentialModel) {
  const figures = [
    ["drenas", model.drenasCount, "/teams/drenas", "map-pin"],
    ["levels", levels.length, "/teams/levels", "squares-2x2"],
    ["series", model.seriesCount, "/teams/series", "rectangle-stack"],
    ["materials", model.materialsCount, "/teams/materials", "book-open"],
    ["classroom_plan", model.classroomPlanTotal, "/teams/classroom-plan", "calculator"],
    ["announcement_illustrations", model.illustrationsCount, "/teams/announcement-illustrations", "photo"],
  ] as const
  return (
    <>
      <Card id="team_referential">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {figures.map(([figure, count, path, icon]) => (
            <li key={figure}>
              <A
                href={path}
                className="group flex h-full flex-col gap-3 rounded-ln border border-line p-4 transition hover:border-brand focus-visible:outline-2 focus-visible:outline-brand"
              >
                <span className="grid size-10 place-items-center rounded-ln bg-brand-soft text-brand-strong">
                  <Icon name={icon} />
                </span>
                <span>
                  <span className="block font-display text-3xl font-medium tabular-nums text-ink">{count}</span>{" "}
                  <span className="text-sm text-mute">{t(`.${figure}`, { count })}</span>
                </span>
                <span className="mt-auto inline-flex items-center gap-1.5 text-sm font-medium text-brand-strong">
                  {t(".manage")}
                  <Icon name="arrow-right" variant="mini" size="sm" className="transition group-hover:translate-x-0.5" />
                </span>
              </A>
            </li>
          ))}
        </ul>
      </Card>
      <Card title={t(".structure_title")} icon="squares-2x2" id="team_referential_structure" className="mt-5">
        {levels.length === 0 ? (
          <p className="text-sm text-mute">{t(".levels_empty")}</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {levels.map(({ slug, name, seriesNames }) => (
              <li key={slug} id={`level_${slug}`} className="flex items-center gap-2 rounded-ln bg-mist px-3 py-2 text-sm">
                <span className="font-medium text-ink">{name}</span>
                {seriesNames.length === 0 ? (
                  <span className="text-mute">{t(".no_series")}</span>
                ) : (
                  seriesNames.map((series) => (
                    <span key={series} className="rounded-full border border-line bg-white px-2 text-xs font-medium text-mute">
                      {series}
                    </span>
                  ))
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  )
}
