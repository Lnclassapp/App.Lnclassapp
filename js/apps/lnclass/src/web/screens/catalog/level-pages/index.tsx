import { type LevelPagesModel, type PublicLevelModel, publicLevelPath } from "#contracts/catalog/level-pages.ts"
import catalog from "#i18n/generated/catalog/public.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { BackLink } from "#web/components/page-header.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { CallToAction } from "../public/call-to-action.tsx"
import { PublicPage, PublicTitle } from "../public/page.tsx"

const t = scope(catalog, "catalog.level_pages.index")
const CYCLES = ["first", "second"] as const

/** /niveaux : les niveaux qui ont un cours publié, par cycle. */
export const LevelPages = ({ canonical, levels }: LevelPagesModel) => (
  <PublicPage title={t(".title")} description={t(".description")} canonical={canonical} index={levels.length > 0}>
    <BackLink label={t(".back")} href="/" />
    <PublicTitle>{t(".title")}</PublicTitle>
    <p className="mt-2 text-mute">{t(".lead")}</p>
    {CYCLES.map((cycle) => (
      <Cycle key={cycle} cycle={cycle} levels={levels.filter((level) => level.cycle === cycle)} />
    ))}
    {levels.length === 0 && (
      <div id="levels_empty" className="mt-8">
        <EmptyState title={t(".empty")} icon="book-open" />
      </div>
    )}
    <CallToAction id="levels_cta" spacing="mt-10" />
  </PublicPage>
)

const Cycle = ({ cycle, levels }: { cycle: (typeof CYCLES)[number]; levels: PublicLevelModel[] }) =>
  levels.length > 0 && (
    <section id={`cycle_${cycle}`} aria-labelledby={`cycle_${cycle}_title`} className="mt-8">
      <h2 id={`cycle_${cycle}_title`} className="font-display text-xl font-medium">
        {t(`.cycles.${cycle}`)}
      </h2>
      <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {levels.map(({ slug, name, count, series }) => (
          <li key={slug}>
            <A
              href={publicLevelPath(slug)}
              id={`level_${slug}`}
              className="block h-full min-h-tap rounded-card border border-line bg-white p-4 shadow-card transition hover:border-brand focus-visible:outline-2 focus-visible:outline-brand"
            >
              <span className="block font-display text-lg font-medium text-ink">{name}</span>
              <span className="block text-sm text-mute">{t("catalog.public.courses_count", { count })}</span>
              {series.length > 0 && (
                <span className="mt-1 block text-xs text-mute">{t(".series", { count: series.length, names: series.join(", ") })}</span>
              )}
            </A>
          </li>
        ))}
      </ul>
    </section>
  )
