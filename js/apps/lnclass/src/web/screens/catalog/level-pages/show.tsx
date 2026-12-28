import { type LevelPageModel, PUBLIC_LEVELS_PATH } from "#contracts/catalog/level-pages.ts"
import { publicMaterialPath } from "#contracts/catalog/material-pages.ts"
import { publicSeriesPath } from "#contracts/catalog/series-pages.ts"
import catalog from "#i18n/generated/catalog/public.ts"
import { scope } from "#i18n/index.ts"
import { BackLink } from "#web/components/page-header.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { CallToAction } from "../public/call-to-action.tsx"
import { listedMaterials, MaterialGroup } from "../public/material-group.tsx"
import { PublicPage, PublicTitle } from "../public/page.tsx"
import { Pill } from "../public/pill.tsx"

const t = scope(catalog, "catalog.level_pages.show")

/** /niveaux/:slug : les fiches publiées d'un niveau, par matière. */
export function LevelPage({ canonical, slug, name, series, groups, totalCount }: LevelPageModel) {
  const title = t(".title", { level: name })
  const description = t(".description", { level: name, materials: listedMaterials(groups) ?? t(".none") })
  return (
    <PublicPage title={title} description={description} canonical={canonical} index={totalCount > 0}>
      <BackLink label={t(".back")} href={PUBLIC_LEVELS_PATH} />
      <PublicTitle>{title}</PublicTitle>
      {groups.length > 0 ? (
        <>
          <p className="mt-2 text-mute">
            {t(".summary", {
              courses: t("catalog.public.published_count", { count: totalCount }),
              materials: t("catalog.public.materials_count", { count: groups.length }),
            })}
          </p>
          {series.length > 0 && (
            <nav aria-label={t(".series_label")}>
              <ul id="level_series" className="mt-4 flex flex-wrap gap-2">
                {series.map((each) => (
                  <Pill key={each.slug} label={`${name} ${each.name}`} href={publicSeriesPath(slug, each.slug)} />
                ))}
              </ul>
            </nav>
          )}
          <CallToAction id="level_cta_top" spacing="mt-6" />
          <div id="level_groups" className="mt-8 space-y-8">
            {groups.map((group) => (
              <MaterialGroup key={group.material.slug} group={group} href={publicMaterialPath(group.material.slug, { niveau: slug })} />
            ))}
          </div>
          <CallToAction id="level_cta_bottom" spacing="mt-10" />
        </>
      ) : (
        <>
          <p className="mt-2 text-mute">{t(".none")}</p>
          <div id="level_empty" className="mt-8">
            <EmptyState title={t(".empty.title")} icon="book-open" action={{ label: t(".empty.action"), href: PUBLIC_LEVELS_PATH }} />
          </div>
        </>
      )}
    </PublicPage>
  )
}
