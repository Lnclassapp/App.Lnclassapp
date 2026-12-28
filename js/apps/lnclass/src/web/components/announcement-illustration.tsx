import { Illustration, type Shape } from "@lnclass/domain/communication/entities/illustration"
import { createElement, type ReactNode } from "react"
import { cx } from "#web/lib/cx.ts"

const DRAWINGS = {
  info: (
    <>
      <circle cx="32" cy="32" r="28" className="fill-brand" />
      <circle cx="32" cy="19" r="4.5" className="fill-white" />
      <rect x="27.5" y="27" width="9" height="22" rx="4.5" className="fill-white" />
    </>
  ),
  calendar: (
    <>
      <rect x="6" y="11" width="44" height="42" rx="6" className="fill-white" />
      <path d="M6 17A6 6 0 0 1 12 11H44A6 6 0 0 1 50 17V24H6Z" className="fill-error" />
      <rect x="15" y="6" width="5" height="11" rx="2.5" className="fill-school" />
      <rect x="36" y="6" width="5" height="11" rx="2.5" className="fill-school" />
      <circle cx="48" cy="48" r="11" className="fill-success" />
      <path d="M42.5 48.2L44.6 46.1L46.6 48.1L51.8 42.9L53.9 45L46.6 52.3Z" className="fill-white" />
    </>
  ),
  homework: (
    <>
      <rect x="8" y="6" width="36" height="50" rx="4" className="fill-white" />
      <rect x="14" y="16" width="24" height="4" rx="2" className="fill-brand" />
      <rect x="14" y="25" width="24" height="4" rx="2" className="fill-brand" />
      <rect x="14" y="34" width="15" height="4" rx="2" className="fill-brand" />
      <path d="M50 20L57 27L37 47L30 40Z" className="fill-gold" />
      <path d="M30 40L37 47L27 50Z" className="fill-school" />
    </>
  ),
  sheets: (
    <>
      <rect x="10" y="8" width="34" height="44" rx="4" transform="rotate(-10 27 30)" className="fill-brand-strong" />
      <rect x="18" y="12" width="34" height="44" rx="4" className="fill-white" />
      <rect x="24" y="22" width="22" height="4" rx="2" className="fill-brand" />
      <rect x="24" y="31" width="15" height="4" rx="2" className="fill-brand" />
      <path d="M60 38C49 38 42 44 42 56C53 56 60 50 60 38Z" className="fill-success" />
    </>
  ),
  exam: (
    <>
      <rect x="8" y="5" width="34" height="46" rx="4" className="fill-white" />
      <rect x="14" y="14" width="22" height="3" rx="1.5" className="fill-school" />
      <rect x="14" y="22" width="15" height="3" rx="1.5" className="fill-school" />
      <rect x="41" y="25" width="6" height="6" rx="1.5" className="fill-teacher" />
      <circle cx="44" cy="44" r="15" className="fill-teacher" />
      <circle cx="44" cy="44" r="10.5" className="fill-white" />
      <rect x="42.75" y="36" width="2.5" height="9.5" rx="1.25" className="fill-school" />
      <circle cx="44" cy="44" r="2.5" className="fill-school" />
    </>
  ),
  meeting: (
    <>
      <rect x="7" y="14" width="14" height="18" rx="7" className="fill-teacher" />
      <rect x="25" y="10" width="14" height="22" rx="7" className="fill-brand" />
      <rect x="43" y="14" width="14" height="18" rx="7" className="fill-gold" />
      <rect x="4" y="34" width="56" height="8" rx="4" className="fill-school" />
      <rect x="12" y="40" width="5" height="16" rx="2.5" className="fill-school" />
      <rect x="47" y="40" width="5" height="16" rx="2.5" className="fill-school" />
    </>
  ),
  celebration: (
    <>
      <path d="M19 12H45V24C45 33 39 40 32 40C25 40 19 33 19 24Z" className="fill-gold" />
      <rect x="29" y="38" width="6" height="9" className="fill-gold" />
      <rect x="21" y="47" width="22" height="8" rx="2" className="fill-teacher" />
      <path d="M9 6L11 12L17 14L11 16L9 22L7 16L1 14L7 12Z" className="fill-brand" />
      <path d="M55 4L56.5 8.5L61 10L56.5 11.5L55 16L53.5 11.5L49 10L53.5 8.5Z" className="fill-brand" />
      <path d="M54 28L55.5 32.5L60 34L55.5 35.5L54 40L52.5 35.5L48 34L52.5 32.5Z" className="fill-brand" />
    </>
  ),
  holidays: (
    <>
      <circle cx="38" cy="22" r="13" className="fill-gold" />
      <path d="M0 42C5 38 11 38 16 42C21 46 27 46 32 42C37 38 43 38 48 42C53 46 59 46 64 42V64H0Z" className="fill-brand" />
      <path d="M0 52C5 48 11 48 16 52C21 56 27 56 32 52C37 48 43 48 48 52C53 56 59 56 64 52V64H0Z" className="fill-brand-strong" />
    </>
  ),
} as const satisfies Record<string, ReactNode>

export type IllustrationKey = keyof typeof DRAWINGS
export const ILLUSTRATION_KEYS = Object.keys(DRAWINGS) as IllustrationKey[]
export type TeamIllustration = { viewBox: string; shapes: readonly unknown[] }

/** `announcement_illustration` : une des huit illustrations de base, ou un dessin de l'équipe. */
export function AnnouncementIllustration({ of, className }: { of: IllustrationKey | TeamIllustration; className?: string }) {
  const base = typeof of === "string"
  const viewBox = base ? "0 0 64 64" : Illustration.VIEW_BOX.test(of.viewBox) ? of.viewBox : undefined
  return (
    <svg viewBox={viewBox} aria-hidden="true" focusable="false" className={cx(className, !base && "fill-brand-strong") || undefined}>
      {base ? DRAWINGS[of] : teamShapes(of.shapes, 1)}
    </svg>
  )
}

/** Rien de stocké n'est inséré tel quel (ADR-0081) : chaque forme est revérifiée avec tout son arbre, ce qui ne passe pas est omis. */
const teamShapes = (shapes: readonly unknown[], depth: number): ReactNode[] =>
  shapes.filter((shape): shape is Shape => Illustration.isValidShape(shape, { depth })).map((shape, key) => teamShape(shape, key))

function teamShape({ name, attributes, children }: Shape, key: number): ReactNode {
  const { "fill-rule": fillRule, ...geometry } = attributes
  return createElement(name, { key, ...geometry, fillRule }, ...children.map(teamShape))
}
