import design from "#i18n/generated/design/index.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Title } from "#web/layouts/title.tsx"
import { Finishes } from "./finishes.tsx"
import { Foundations } from "./foundations.tsx"
import { Interactions } from "./interactions.tsx"

const t = scope(design, "design.index")
const SECTIONS = Object.entries(design.design.index.sections)
const CHIP = "rounded-full border border-line bg-white px-3 py-1.5 text-sm font-medium hover:bg-mist"

/** `design/index` : chaque composant dans chaque variante et chaque état. */
export const DesignIndex = () => (
  <>
    <Title>{t(".page_title")}</Title>
    <div className="mx-auto max-w-page px-gutter py-10 lg:px-8">
      <header className="max-w-2xl">
        <p className="text-sm font-medium tracking-widest text-brand-strong uppercase">{t(".eyebrow")}</p>
        <h1 className="mt-3 font-display text-4xl leading-display font-medium tracking-tight sm:text-5xl">{t(".title")}</h1>
        <p className="mt-4 text-lg text-mute">{t(".intro")}</p>
      </header>
      <nav aria-label={t(".toc")} className="mt-8 flex flex-wrap gap-2">
        {SECTIONS.map(([anchor, label]) => (
          <A key={anchor} href={`/design#${anchor}`} className={CHIP}>
            {label}
          </A>
        ))}
        <A href="/design/plus" className={CHIP}>
          Écrans, éditeur, code secret
        </A>
      </nav>
      <Foundations />
      <Interactions />
      <Finishes />
    </div>
  </>
)
