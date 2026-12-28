import type { PublicGroupModel } from "#contracts/catalog/level-pages.ts"
import catalog from "#i18n/generated/catalog/public.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Badge } from "#web/components/badge.tsx"
import { Icon } from "#web/components/icon.tsx"
import { asset } from "#web/lib/asset.ts"
import { cx } from "#web/lib/cx.ts"
import { subjectIllustration } from "#web/lib/subjects.ts"
import { CourseCards } from "./course-card.tsx"

const t = scope(catalog, "catalog.public.material_group")

/** Une matière d'un niveau ou d'une série : son titre, ses premières fiches, puis « Voir les n fiches » s'il en reste. */
export function MaterialGroup({ group: { material, count, cards }, href }: { group: PublicGroupModel; href: string }) {
  const id = `group_${material.slug}`
  const { path, tint } = subjectIllustration(material.slug)
  const courses = t("catalog.public.courses_count", { count })
  return (
    <section id={id} aria-labelledby={`${id}_title`}>
      <h2 id={`${id}_title`}>
        <A
          href={href}
          aria-label={t(".label", { material: material.name, courses })}
          className="group flex min-h-tap items-center gap-3 rounded-ln text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <span className={cx("grid size-10 shrink-0 place-items-center rounded-full", tint)}>
            <img src={asset(path)} alt="" className="size-7" aria-hidden="true" loading="lazy" />
          </span>
          <span className="min-w-0 truncate font-display text-xl leading-tight font-medium">{material.name}</span>
          <Badge tone="brand" size="sm">
            {courses}
          </Badge>
          <Icon name="chevron-right" variant="mini" size="sm" className="ml-auto text-mute transition group-hover:translate-x-0.5" />
        </A>
      </h2>
      <CourseCards cards={cards} className="mt-3" />
      {count > cards.length && (
        <A
          href={href}
          id={`${id}_more`}
          className="mt-2 inline-flex min-h-tap items-center gap-1 text-sm font-medium text-brand-strong hover:underline focus-visible:outline-2 focus-visible:outline-brand"
        >
          {t("catalog.public.see_all", { count })}
        </A>
      )}
    </section>
  )
}

/** Les trois premières matières, pour la description d'une page ; null sans cours publié. */
export function listedMaterials(groups: readonly PublicGroupModel[]): string | null {
  const names = groups.map(({ material }) => material.name)
  return (names.length > 3 ? [...names.slice(0, 3), "…"] : names).join(", ") || null
}
