import { arrowOf, cockpitDelta, MINUS } from "../cockpit-helper.ts"

/** « ↑ +6,2 % vs S-1 », « ↓ −3,0 % vs S-1 », « — » : dit en texte, jamais par la couleur seule. */
export function Delta({ current, previous }: { current: number | null; previous: number | null }) {
  const text = cockpitDelta(current, previous)
  const arrow = arrowOf(text.startsWith("+") ? 1 : text.startsWith(MINUS) ? -1 : 0)
  return (
    <span className="text-sm font-medium tabular-nums text-ink">
      {arrow}
      {text}
    </span>
  )
}
