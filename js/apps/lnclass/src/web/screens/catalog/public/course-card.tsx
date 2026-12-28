import type { PublicCourseCardModel } from "#contracts/catalog/level-pages.ts"
import { cx } from "#web/lib/cx.ts"

const CourseCard = ({ name, subtitle }: PublicCourseCardModel) => (
  <li>
    <article className="h-full rounded-card border border-line bg-white p-4 shadow-card">
      <h3 className="font-display text-base font-medium text-balance text-ink">{name}</h3>
      {subtitle?.trim() && <p className="mt-1 line-clamp-2 text-sm text-mute">{subtitle}</p>}
    </article>
  </li>
)

/** Les cartes, sans lien ni numéro : une fiche ne se lit que connecté (ADR-0099). */
export const CourseCards = ({ cards, className }: { cards: readonly PublicCourseCardModel[]; className?: string }) => (
  <ul className={cx(className, "grid grid-cols-1 gap-3 min-[700px]:grid-cols-2 lg:grid-cols-3")}>
    {cards.map((card, index) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: une carte n'a pas d'identifiant et la liste ne change pas d'ordre
      <CourseCard key={index} {...card} />
    ))}
  </ul>
)
