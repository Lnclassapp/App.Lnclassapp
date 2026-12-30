import type { ReactNode } from "react"
import components from "#i18n/generated/shared/components.ts"
import { scope } from "#i18n/index.ts"
import type { Reveal } from "#web/lib/reveal.ts"
import { Button } from "./button.tsx"

export { REVEAL_LIMIT, useReveal } from "#web/lib/reveal.ts"

const t = scope(components, "components.reveal")

/** `ui_reveal_more` : « Voir plus » et son annonce, sous une liste réglée par `useReveal`. */
export const RevealMore = ({ reveal, label = t(".more") }: { reveal: Reveal<never> | Reveal; label?: ReactNode }) => (
  <>
    {reveal.left > 0 && (
      <Button variant="ghost" size="sm" full iconEnd="chevron-down" onClick={reveal.more}>
        {label}
      </Button>
    )}
    <p className="sr-only" role="status" aria-live="polite">
      {reveal.message}
    </p>
  </>
)
