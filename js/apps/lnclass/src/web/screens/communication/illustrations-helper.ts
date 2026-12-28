import { Illustration, type Shape } from "@lnclass/domain/communication/entities/illustration"
import { createElement, type ReactElement } from "react"
import type { AnnouncementDrawing } from "#contracts/communication/inboxes.ts"
import { cx } from "#web/lib/cx.ts"
import { Calendar } from "./messages/illustrations/calendar.tsx"
import { Celebration } from "./messages/illustrations/celebration.tsx"
import { Exam } from "./messages/illustrations/exam.tsx"
import { Holidays } from "./messages/illustrations/holidays.tsx"
import { Homework } from "./messages/illustrations/homework.tsx"
import { Info } from "./messages/illustrations/info.tsx"
import { Meeting } from "./messages/illustrations/meeting.tsx"
import { Sheets } from "./messages/illustrations/sheets.tsx"

/** Les huit clés de `Message.ILLUSTRATIONS`. */
const BASE = {
  info: Info,
  calendar: Calendar,
  homework: Homework,
  sheets: Sheets,
  exam: Exam,
  meeting: Meeting,
  celebration: Celebration,
  holidays: Holidays,
} as const
const isBase = (key: string): key is keyof typeof BASE => Object.hasOwn(BASE, key)

/** `announcement_illustration` : une clé de base, ou le dessin de l'équipe reconstruit, retiré ou non. Une clé inconnue lève. */
export function announcementIllustration(
  illustration: string | AnnouncementDrawing,
  { className }: { className?: string } = {},
): ReactElement {
  if (typeof illustration !== "string") return teamDrawing(illustration, className)
  if (!isBase(illustration)) throw new Error(`illustration d'annonce « ${illustration} » inconnue (${Object.keys(BASE).join(", ")})`)
  return createElement(BASE[illustration], { className })
}

/**
 * ADR-0081 §4.3 : rien de stocké n'est inséré tel quel. Chaque forme de premier niveau est revérifiée avec tout son arbre ; ce qui
 * ne passe pas est omis, une viewBox fausse aussi. Le dessin prend une seule couleur, celle de l'illustration forte du thème.
 */
function teamDrawing({ viewBox, shapes }: AnnouncementDrawing, className: string | undefined): ReactElement {
  const stored: unknown = shapes
  const valid = Array.isArray(stored) ? stored.filter((shape) => Illustration.isValidShape(shape, { depth: 1 })) : []
  const svg = {
    ...(Illustration.VIEW_BOX.test(viewBox) && { viewBox }),
    "aria-hidden": "true",
    focusable: "false",
    className: cx(className, "fill-brand-strong"),
  } as const
  return createElement("svg", svg, ...valid.map(drawShape))
}

/** Une forme déjà vérifiée ; ses attributs sont relus dans l'ordre de la liste blanche. Seul « g » a un contenu. */
function drawShape({ name, attributes, children }: Shape): ReactElement {
  const allowed = (Illustration.ATTRIBUTES[name] ?? []).filter((key) => Object.hasOwn(attributes, key))
  const props = Object.fromEntries(allowed.map((key) => [key === "fill-rule" ? "fillRule" : key, attributes[key]]))
  return createElement(name, props, ...(name === "g" ? children.map(drawShape) : []))
}
