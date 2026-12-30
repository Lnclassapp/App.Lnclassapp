import type { CardBatchSheetModel, PrintedCardModel } from "#contracts/teams/billing/card-batches.ts"
import billing from "#i18n/generated/teams/billing_relay_points.ts"
import { l, scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Print } from "#web/layouts/application.tsx"
import { thousands } from "../../billing-helper.ts"

const t = scope(billing, "teams.billing.card_batches.show")

/** Sept rangées de trois cartes tiennent sur une page A4. */
const CARDS_PER_PAGE = 21

/** La planche des cartes d'activation d'un lot, prête à imprimer et à découper. */
export function CardBatchSheet({ cards }: CardBatchSheetModel) {
  const pages = Array.from({ length: Math.ceil(cards.length / CARDS_PER_PAGE) }, (_, page) =>
    cards.slice(page * CARDS_PER_PAGE, (page + 1) * CARDS_PER_PAGE),
  )
  return (
    <Print title={t(".title")}>
      <h1 className="sr-only">{t(".title")}</h1>
      <div className="mb-6 flex flex-wrap items-center gap-3 print:hidden">
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex min-h-tap items-center gap-2 rounded-ln bg-brand px-5 font-medium text-on-brand"
        >
          <Icon name="printer" size="sm" />
          {t(".print")}
        </button>
        <A href="/teams/points-relais" className="text-sm font-medium text-brand-strong underline-offset-4 hover:underline">
          {t(".back")}
        </A>
        <p className="text-sm text-mute">{t(".count", { count: cards.length })}</p>
      </div>
      {pages.map((page) => (
        <section
          key={page[0]?.serialLabel}
          className="mx-auto grid w-fit grid-cols-1 gap-3 break-after-page sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-3 print:gap-0 last:break-after-auto"
        >
          {page.map((card) => (
            <PrintedCard key={card.serialLabel} {...card} />
          ))}
        </section>
      ))}
    </Print>
  )
}

const PrintedCard = ({ serialLabel, displayCode, priceXof, validUntil }: PrintedCardModel) => (
  <article data-card="" className="flex h-36 w-60 flex-col justify-between border border-dashed border-line-strong p-2 break-inside-avoid">
    <header className="flex items-start justify-between gap-2">
      <p className="font-display text-sm font-medium text-ink">{t(".brand")}</p>
      <p className="text-xs font-medium text-ink">{priceXof > 0 ? t(".price", { amount: thousands(priceXof) }) : t(".offered")}</p>
    </header>
    <p className="text-xs leading-tight text-mute">{t(".valid_until", { date: l(validUntil, "long").trim() })}</p>
    <p className="font-mono text-xl font-medium tracking-widest text-ink">{displayCode}</p>
    <footer>
      <p className="text-xs text-mute">{t(".serial", { number: serialLabel })}</p>
      <p className="text-xs leading-tight text-mute">{t(".how_to")}</p>
    </footer>
  </article>
)
