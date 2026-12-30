import screens from "#i18n/generated/shared/screens.ts"
import { scope } from "#i18n/index.ts"
import type { Reveal } from "#web/lib/reveal.ts"

const t = scope(screens, "shared.screens")

/** « Voir plus (n) » d'une liste des résultats et sa région d'annonce ; `folded` : les lignes cachées à l'arrivée, rien sous 1. */
export const More = ({ folded, reveal }: { folded: number; reveal: Pick<Reveal, "left" | "more" | "message"> }) =>
  folded > 0 && (
    <>
      {reveal.left > 0 && (
        <button
          type="button"
          onClick={reveal.more}
          className="flex min-h-tap w-full items-center justify-center px-4 text-base font-medium text-brand-strong hover:bg-mist focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
        >
          {t(".more", { count: reveal.left })}
        </button>
      )}
      <p className="sr-only" role="status" aria-live="polite">
        {reveal.message}
      </p>
    </>
  )
