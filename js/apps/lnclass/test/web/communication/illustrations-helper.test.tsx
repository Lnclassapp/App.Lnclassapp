// @vitest-environment happy-dom
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { Message } from "@lnclass/domain/communication/entities/message"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"
import type { AnnouncementDrawing } from "#contracts/communication/inboxes.ts"
import messages from "#i18n/generated/communication/messages.ts"
import { announcementIllustration } from "#web/screens/communication/illustrations-helper.ts"

const SHAPES = "circle, ellipse, rect, path, polygon, polyline, line"
/** Les tons de chaque composition, tels que l'UDR-0071 §3.3 les décrit. */
const COMPOSITIONS: Record<string, string[]> = {
  info: ["fill-brand", "fill-white"],
  calendar: ["fill-white", "fill-error", "fill-school", "fill-success"],
  homework: ["fill-white", "fill-brand", "fill-gold", "fill-school"],
  sheets: ["fill-brand-strong", "fill-white", "fill-brand", "fill-success"],
  exam: ["fill-white", "fill-teacher", "fill-school"],
  meeting: ["fill-school", "fill-teacher", "fill-brand", "fill-gold"],
  celebration: ["fill-gold", "fill-teacher", "fill-brand"],
  holidays: ["fill-gold", "fill-brand", "fill-brand-strong"],
}
const markup = (...args: Parameters<typeof announcementIllustration>) => renderToStaticMarkup(announcementIllustration(...args))
const parse = (html: string): Element => {
  const root = document.createElement("div")
  root.innerHTML = html
  const [svg] = root.children
  if (!svg) throw new Error("aucun dessin")
  return svg
}

it("les huit clés du domaine rendent un SVG décoratif de 64 unités, chacun aux tons de sa composition", () => {
  expect(Object.keys(COMPOSITIONS).sort()).toEqual([...Message.ILLUSTRATIONS].sort())
  for (const key of Message.ILLUSTRATIONS) {
    const svg = parse(markup(key, { className: "size-16" }))
    const attributes = ["viewBox", "aria-hidden", "focusable", "class"].map((name) => svg.getAttribute(name))
    expect(attributes, key).toEqual(["0 0 64 64", "true", "false", "size-16"])
    const fills = [...svg.querySelectorAll(SHAPES)].map((shape) => shape.getAttribute("class"))
    expect(fills.length, key).toBeGreaterThanOrEqual(2)
    expect([...new Set(fills)].sort(), key).toEqual(COMPOSITIONS[key]?.toSorted())
  }
})

it("aucune couleur hors tokens, aucun texte dessiné ; les formes sont celles de Rails", () => {
  for (const key of Message.ILLUSTRATIONS) {
    const html = markup(key)
    expect(html, key).not.toMatch(/\s(fill|stroke|style|color)=|#[0-9a-f]{3,8}\b|<(text|title|image|foreignObject)\b/i)
    const partial = readFileSync(
      join(import.meta.dirname, `../../../../../../app/views/communication/messages/illustrations/_${key}.html.erb`),
      "utf8",
    )
    const shapes = (partial.split("classes do %>")[1] ?? "").split("<% end %>")[0]?.replace(/\n\s*/g, "")
    expect(html.replace(/^<svg[^>]*>|<\/svg>$/g, "").replace(/><\/\w+>/g, "/>"), key).toBe(shapes)
  }
})

it("sans classe, aucune ; une clé inconnue lève en la nommant ; les libellés suivent l'ordre du domaine", () => {
  expect(parse(markup("info")).hasAttribute("class")).toBe(false)
  for (const key of ["rocket", "../../layouts/application", "toString"]) expect(() => announcementIllustration(key)).toThrow(key)
  expect(Message.ILLUSTRATIONS.map((key) => (messages.communication.illustrations as Record<string, string>)[key])).toEqual([
    "Information",
    "Date",
    "Devoirs",
    "Fiches",
    "Examen",
    "Réunion",
    "Félicitations",
    "Congés",
  ])
})

type Stored = { name: string; attributes: Record<string, string>; children: unknown[] }
const shape = (name: string, attributes: Record<string, string> = {}, children: unknown[] = []): Stored => ({ name, attributes, children })
const RECT = shape("rect", { x: "8", y: "8", width: "48", height: "48", rx: "6" })
const PATH = shape("path", { d: "M4 4h56v56H4z", "fill-rule": "evenodd" })
const GROUP = shape("g", { transform: "translate(2,2)" }, [shape("circle", { cx: "32", cy: "32", r: "8" })])
const nested = (levels: number): Stored => Array.from({ length: levels }).reduce<Stored>((child) => shape("g", {}, [child]), RECT)
/** Ce qu'un rendu ne doit jamais laisser passer, quelle que soit la forme gardée. */
const FORBIDDEN = /script|onload|onerror|href|foreignObject|<image|<use|<style|style=|javascript|alert|url\(|fill=|<a\b/i
const drawn = (shapes: unknown, viewBox = "0 0 64 64") => markup({ viewBox, shapes } as AnnouncementDrawing, { className: "size-16" })
const OPEN = '<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" class="size-16 fill-brand-strong">'

it("AV-09 — un dessin de l'équipe est reconstruit : une seule couleur, les formes de la liste blanche", () => {
  expect(drawn([RECT, PATH, GROUP])).toBe(
    `${OPEN}<rect x="8" y="8" width="48" height="48" rx="6"></rect><path d="M4 4h56v56H4z" fill-rule="evenodd"></path>` +
      '<g transform="translate(2,2)"><circle cx="32" cy="32" r="8"></circle></g></svg>',
  )
  expect(parse(markup({ viewBox: "0 0 64 64", shapes: [] })).getAttribute("class")).toBe("fill-brand-strong")
})

it("AV-09 — une forme piégée n'est jamais rendue", () => {
  const withAttribute = (name: string, value: string) => ({ ...RECT, attributes: { ...RECT.attributes, [name]: value } })
  const traps = [
    shape("script"),
    { ...shape("script"), text: "alert(1)" },
    shape("g", {}, [RECT, shape("script")]),
    withAttribute("onload", "alert(1)"),
    shape("path", { d: 'M0 0"><script>alert(1)</script>' }),
    shape("path", { d: "M0 0", href: "https://evil.example/x.svg" }),
    shape("g", { "xlink:href": "#a" }, [RECT]),
    nested(8),
    shape("foreignObject", {}, [shape("rect")]),
    shape("image", { href: "javascript:alert(1)" }),
    shape("use", { href: "#a" }),
    withAttribute("style", "fill:url(#x)"),
    withAttribute("fill", "red"),
    shape("a", { href: "javascript:alert(1)" }, [RECT]),
    "<script>alert(1)</script>",
    null,
  ]
  const html = drawn([PATH, ...traps, nested(7)])
  expect(html).not.toMatch(FORBIDDEN)
  const svg = parse(html)
  expect([...svg.children].map((child) => child.tagName.toLowerCase())).toEqual(["path", "g"])
  expect(svg.querySelectorAll("g, rect")).toHaveLength(8)
  expect(drawn(traps)).toBe(`${OPEN}</svg>`)
})

it("AV-09 — une viewBox qui s'échappe est omise ; des formes qui ne sont pas une liste ne rendent rien", () => {
  expect(drawn([RECT], '0 0 64 64" onload="alert(1)')).toBe(
    '<svg aria-hidden="true" focusable="false" class="size-16 fill-brand-strong"><rect x="8" y="8" width="48" height="48" rx="6"></rect></svg>',
  )
  for (const shapes of [shape("script"), null, "<script>alert(1)</script>"]) expect(drawn(shapes)).toBe(`${OPEN}</svg>`)
})
