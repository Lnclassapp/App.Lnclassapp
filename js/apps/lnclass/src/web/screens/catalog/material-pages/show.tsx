import { PUBLIC_LEVELS_PATH, publicLevelPath } from "#contracts/catalog/level-pages.ts"
import { type MaterialPageModel, publicMaterialPath } from "#contracts/catalog/material-pages.ts"
import { publicSeriesPath } from "#contracts/catalog/series-pages.ts"
import catalog from "#i18n/generated/catalog/public.ts"
import { scope } from "#i18n/index.ts"
import { BackLink } from "#web/components/page-header.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { asset } from "#web/lib/asset.ts"
import { cx } from "#web/lib/cx.ts"
import { subjectIllustration } from "#web/lib/subjects.ts"
import { CallToAction } from "../public/call-to-action.tsx"
import { PublicPage } from "../public/page.tsx"
import { Pill } from "../public/pill.tsx"
import { MaterialPage } from "./page.tsx"

const t = scope(catalog, "catalog.material_pages.show")

/** /matieres/:slug : les fiches publiées d'une matière, par niveau, filtrées par ?niveau= et ?serie=. */
export function MaterialShow({ model }: { model: MaterialPageModel }) {
  const { canonical, material, levels, selectedLevel: level, selectedSeries: series, totalCount } = model
  const levelLabel = [level?.name, series?.name].filter(Boolean).join(" ")
  const names = { material: material.name, level: levelLabel }
  const title = level ? t(".title_with_level", names) : material.name
  const { path, tint } = subjectIllustration(material.slug)
  return (
    <PublicPage
      title={level ? title : t(".page_title", names)}
      description={t(level ? ".description_with_level" : ".description", names)}
      canonical={canonical}
      index={totalCount > 0}
    >
      <Back {...{ level, series, levelLabel }} />
      <div id="material_title" className="flex items-center gap-3">
        <span className={cx("grid size-12 shrink-0 place-items-center rounded-full", tint)}>
          <img src={asset(path)} alt="" className="size-8" aria-hidden="true" />
        </span>
        <h1 className="font-display text-2xl leading-tight font-medium text-balance sm:text-3xl">{title}</h1>
      </div>
      {totalCount > 0 ? (
        <>
          <p className="mt-2 text-mute">{t(".summary", { count: totalCount })}</p>
          <nav aria-label={t(".levels_label")}>
            <ul id="material_levels" className="mt-4 flex flex-wrap gap-2">
              <Pill label={t(".all_levels")} href={publicMaterialPath(material.slug)} active={level === null} />
              {levels.map(({ slug, name, count }) => (
                <Pill
                  key={slug}
                  label={t(".level_pill", { level: name, count })}
                  href={publicMaterialPath(material.slug, { niveau: slug })}
                  active={level?.slug === slug}
                  ariaLabel={t(".level_pill_label", { level: name, courses: t("catalog.public.courses_count", { count }) })}
                />
              ))}
            </ul>
          </nav>
          <CallToAction id="material_cta_top" spacing="mt-6" />
          <div id="material_groups" className="mt-8 space-y-8">
            <MaterialPage page={model} />
          </div>
          <CallToAction id="material_cta_bottom" spacing="mt-10" />
        </>
      ) : (
        <div id="material_empty" className="mt-8">
          <EmptyState title={t(".empty.title")} icon="book-open" action={{ label: t(".empty.action"), href: PUBLIC_LEVELS_PATH }} />
        </div>
      )}
    </PublicPage>
  )
}

type BackProps = { level: MaterialPageModel["selectedLevel"]; series: MaterialPageModel["selectedSeries"]; levelLabel: string }

/** Le retour mène à la page d'où vient le filtre : la série, le niveau, sinon la liste des niveaux. */
function Back({ level, series, levelLabel }: BackProps) {
  if (level && series) return <BackLink label={levelLabel} href={publicSeriesPath(level.slug, series.slug)} />
  if (level) return <BackLink label={level.name} href={publicLevelPath(level.slug)} />
  return <BackLink label={t(".back")} href={PUBLIC_LEVELS_PATH} />
}
