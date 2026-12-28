import { publicLevelPath } from "#contracts/catalog/level-pages.ts"
import { publicMaterialPath } from "#contracts/catalog/material-pages.ts"
import { publicSeriesPath, type SeriesPageModel } from "#contracts/catalog/series-pages.ts"
import catalog from "#i18n/generated/catalog/public.ts"
import { scope } from "#i18n/index.ts"
import { BackLink } from "#web/components/page-header.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { CallToAction } from "../public/call-to-action.tsx"
import { listedMaterials, MaterialGroup } from "../public/material-group.tsx"
import { PublicPage, PublicTitle } from "../public/page.tsx"
import { Pill } from "../public/pill.tsx"

const t = scope(catalog, "catalog.series_pages.show")

/** /niveaux/:niveau/:serie : les fiches d'une série, celles communes à toutes les séries comprises. */
export function SeriesPage({ canonical, level, series, siblings, groups, totalCount, common }: SeriesPageModel) {
  const names = { level: level.name, series: series.name }
  const title = t(".title", names)
  const description = t(".description", { ...names, materials: listedMaterials(groups) ?? t(".none") })
  return (
    <PublicPage title={title} description={description} canonical={canonical} index={totalCount > 0}>
      <BackLink label={level.name} href={publicLevelPath(level.slug)} />
      <PublicTitle>{title}</PublicTitle>
      {groups.length > 0 ? (
        <>
          <p className="mt-2 text-mute">
            {t(common ? ".summary_with_common" : ".summary", {
              level: level.name,
              courses: t("catalog.public.published_count", { count: totalCount }),
              materials: t("catalog.public.materials_count", { count: groups.length }),
            })}
          </p>
          {siblings.length > 0 && (
            <nav aria-label={t(".series_label")}>
              <ul id="series_siblings" className="mt-4 flex flex-wrap gap-2">
                <Pill label={`${level.name} ${series.name}`} />
                {siblings.map((each) => (
                  <Pill key={each.slug} label={`${level.name} ${each.name}`} href={publicSeriesPath(level.slug, each.slug)} />
                ))}
              </ul>
            </nav>
          )}
          <CallToAction id="series_cta_top" spacing="mt-6" />
          <div id="series_groups" className="mt-8 space-y-8">
            {groups.map((group) => (
              <MaterialGroup
                key={group.material.slug}
                group={group}
                href={publicMaterialPath(group.material.slug, { niveau: level.slug, serie: series.slug })}
              />
            ))}
          </div>
          <CallToAction id="series_cta_bottom" spacing="mt-10" />
        </>
      ) : (
        <>
          <p className="mt-2 text-mute">{t(".none")}</p>
          <div id="series_empty" className="mt-8">
            <EmptyState
              title={t(".empty.title", names)}
              icon="book-open"
              action={{ label: t(".empty.action", { level: level.name }), href: publicLevelPath(level.slug) }}
            />
          </div>
        </>
      )}
    </PublicPage>
  )
}
