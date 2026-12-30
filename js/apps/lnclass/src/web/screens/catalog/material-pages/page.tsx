import type { MouseEvent } from "react"
import { type MaterialLevelGroupModel, type MaterialPageModel, publicMaterialPath } from "#contracts/catalog/material-pages.ts"
import catalog from "#i18n/generated/catalog/public.ts"
import { scope } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"
import { Button } from "#web/components/button.tsx"
import { Lazy } from "#web/components/lazy.tsx"
import { cx } from "#web/lib/cx.ts"
import { CourseCards } from "../public/course-card.tsx"

const t = scope(catalog, "catalog.material_pages.page")

type PageProps = {
  page: MaterialPageModel
  /** Une page suivante, à la fin de la précédente : `after`, le dernier niveau déjà titré. */
  nested?: boolean
  after?: string | null
}

/** Une page de cartes, groupées par niveau, puis la suivante, lue quand elle entre à l'écran. */
export function MaterialPage({ page, nested = false, after = null }: PageProps) {
  const { material, selectedLevel, selectedSeries, groups } = page
  const last = groups.at(-1)?.level.slug
  const next = page.page + 1
  const nextPath = publicMaterialPath(material.slug, {
    niveau: selectedLevel?.slug,
    serie: selectedSeries?.slug,
    page: next,
    after_level: last,
  })
  return (
    <>
      {groups.map((group, index) => {
        const previous = index > 0 ? groups[index - 1]?.level.slug : after
        const isTitled = selectedLevel === null && group.level.slug !== previous && group.level.name !== null
        return <LevelGroup key={group.level.slug} group={group} isTitled={isTitled} nested={nested} />
      })}
      {page.page < page.pages && (
        <Lazy<MaterialPageModel>
          key={nextPath}
          id={`material_courses_page_${next}`}
          path={nextPath}
          className="mt-3 block transition-opacity aria-busy:opacity-50"
          loading={
            <div className="flex justify-center py-2">
              <Button href={nextPath} variant="secondary" onClick={keepInPlace}>
                {t(".more")}
              </Button>
            </div>
          }
        >
          {(model) => <MaterialPage page={model} nested after={last ?? null} />}
        </Lazy>
      )}
    </>
  )
}

/** Le bouton visible, la suite se lit déjà : il n'ouvre la page suivante que sans JavaScript ou dans un nouvel onglet. */
const keepInPlace = (event: MouseEvent) => {
  if (!(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) event.preventDefault()
}

type GroupProps = { group: MaterialLevelGroupModel; isTitled: boolean; nested: boolean }

function LevelGroup({ group: { level, count, cards }, isTitled, nested }: GroupProps) {
  if (!isTitled)
    return (
      <div className={cx(nested && "mt-3")}>
        <CourseCards cards={cards} />
      </div>
    )
  const id = `level_group_${level.slug}`
  return (
    <section id={id} aria-labelledby={`${id}_title`} className={cx(nested && "pt-8")}>
      <h2 id={`${id}_title`} className="mb-3 flex items-center gap-3">
        <span className="font-display text-xl leading-tight font-medium">{level.name}</span>
        <Badge tone="brand" size="sm">
          {t("catalog.public.courses_count", { count })}
        </Badge>
      </h2>
      <CourseCards cards={cards} />
    </section>
  )
}
