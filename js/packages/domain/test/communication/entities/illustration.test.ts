import { expect, test } from "vitest"
import { Illustration, type Shape } from "../../../src/communication/entities/illustration.ts"

const shape = (name: string, attributes: Record<string, unknown> = {}, children: unknown = []) => ({ name, attributes, children })
const RECT: Shape = { name: "rect", attributes: { x: "8", y: "8", width: "48", height: "48", rx: "6" }, children: [] }
const PATH: Shape = { name: "path", attributes: { d: "M4 4h56v56H4z", "fill-rule": "evenodd" }, children: [] }
const isValid = (candidate: unknown, depth = 1) => Illustration.isValidShape(candidate, { depth })
/** Une forme dans `levels` groupes : sa profondeur est levels + 1. */
const nested = (levels: number): unknown => (levels === 0 ? RECT : shape("g", {}, [nested(levels - 1)]))
const accepts = (pattern: RegExp | undefined, value: string) => pattern?.test(value)

test("une illustration à créer n'a ni id, ni publicId, ni retrait ; retirée quand elle porte sa date (AV-10)", () => {
  const fields = { name: "Bus scolaire", viewBox: "0 0 64 64", shapes: [RECT], createdById: 4 }
  const drawing = new Illustration(fields)
  expect(drawing).toEqual(expect.objectContaining({ ...fields, id: null, publicId: null, retiredAt: null }))
  expect(drawing.isRetired).toBe(false)
  expect(new Illustration({ ...fields, retiredAt: new Date("2026-10-05") }).isRetired).toBe(true)
})

test("les bornes : nom de 30 caractères, fichier de 50 Ko, 500 formes, 8 niveaux, 50 illustrations", () => {
  const { NAME_MAX, MAX_BYTES, MAX_SHAPES, MAX_DEPTH, LIBRARY_CAP } = Illustration
  expect([NAME_MAX, MAX_BYTES, MAX_SHAPES, MAX_DEPTH, LIBRARY_CAP]).toEqual([30, 51_200, 500, 8, 50])
})

test("la liste blanche des éléments et de leurs attributs géométriques (ADR-0081 §4.3)", () => {
  expect(Illustration.ELEMENTS).toEqual(["g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon"])
  expect(Object.keys(Illustration.ATTRIBUTES)).toEqual(Illustration.ELEMENTS)
  expect(Illustration.ATTRIBUTES).toEqual({
    g: ["transform", "fill-rule"],
    path: ["d", "transform", "fill-rule"],
    rect: ["x", "y", "width", "height", "rx", "ry", "transform"],
    circle: ["cx", "cy", "r", "transform"],
    ellipse: ["cx", "cy", "rx", "ry", "transform"],
    line: ["x1", "y1", "x2", "y2", "transform"],
    polyline: ["points", "transform", "fill-rule"],
    polygon: ["points", "transform", "fill-rule"],
  })
  const used = new Set(Object.values(Illustration.ATTRIBUTES).flat())
  expect(Object.keys(Illustration.PATTERNS).sort()).toEqual([...used].sort())
  expect(used.size).toBe(17)
})

test("chaque expression est ancrée au début et à la fin de la valeur, jamais à la ligne", () => {
  for (const pattern of [...Object.values(Illustration.PATTERNS), Illustration.VIEW_BOX]) {
    expect(pattern.source).toMatch(/^\^[\s\S]*\$$/)
    expect(pattern.flags).toBe("")
  }
})

const long = (text: string, count: number) => text.repeat(count)
test.each<[string, RegExp | undefined, string[], string[]]>([
  [
    "une coordonnée est un nombre, signé, décimal ou à exposant",
    Illustration.PATTERNS.x,
    ["0", "12", "-3.5", "+.5", "4.", "1e-5", "-1.2E+3", "0.26458333"],
    ["", " 1", "1 ", "1px", "50%", "1,2", "--1", "e5", "1e", "0x10", "1\n", "\n1", long("1", 21), "calc(1)"],
  ],
  [
    "un tracé d n'a que des commandes, des nombres, des séparateurs et des exposants ; 20 000 caractères au plus",
    Illustration.PATTERNS.d,
    ["M4 4h56v56H4z", "m0,0 l1.5e-3-2 C1 2 3 4 5 6 S7 8 9 10 Q1 2 3 4 T5 6 A1 1 0 0 1 9 9 Z", "M1\n2\tL3\r4", `M0 0${long(" L1 1", 3999)}`],
    ["", 'M0 0 "><script>alert(1)</script>', "M0 0 url(#a)", "M0 0;", "M0 0 X1", "M0 0 <", `M0 0${long(" L1 1", 4000)}`],
  ],
  [
    "des points : des nombres et des séparateurs, 20 000 caractères au plus",
    Illustration.PATTERNS.points,
    ["0,0 10,0 10,10", "1e2 -3.5\n4 5"],
    ["", "0,0 L10,10", '0,0 "onload=', long("1", 20_001)],
  ],
  [
    "une transformation : matrix, translate, scale, rotate, skewX et skewY, avec leurs nombres",
    Illustration.PATTERNS.transform,
    [
      "translate(-12.5,3)",
      "matrix(0.26458333,0,0,0.26458333,-10.5,20)",
      "rotate(45 32 32)",
      "scale(-1)",
      "skewX(10) skewY(-5)",
      " translate(1, 2) , scale(2) ",
      "rotate( 45 )",
    ],
    [
      "",
      "translate()",
      "url(#a)",
      "translate(1,2",
      "matrix(1,2,3,4,5,6,7)",
      "perspective(1)",
      "translate(1px)",
      "scale(1) javascript:alert(1)",
      `rotate(1)${long(" rotate(1)", 16)}`,
      `translate(1,${long(" ", 2_000)}2)`,
    ],
  ],
  [
    "une règle de remplissage est nonzero ou evenodd",
    Illustration.PATTERNS["fill-rule"],
    ["nonzero", "evenodd"],
    ["", "inherit", "evenodd;", " evenodd"],
  ],
  [
    "une viewBox : quatre nombres",
    Illustration.VIEW_BOX,
    ["0 0 64 64", "0,0,64,64", "-1.5 0 210 297", " 0 0 64 64 "],
    ["", "0 0 64", "0 0 64 64 64", '0 0 64 64" onload="alert(1)', "0 0 64px 64", `0 0 64 64${long(" ", 200)}`],
  ],
])("%s", (_, pattern, valid, invalid) => {
  expect(valid.filter((value) => !accepts(pattern, value))).toEqual([])
  expect(invalid.filter((value) => accepts(pattern, value))).toEqual([])
})

test("toutes les coordonnées ont la même expression", () => {
  const { PATTERNS } = Illustration
  for (const key of ["y", "width", "height", "rx", "ry", "cx", "cy", "r", "x1", "y1", "x2", "y2"]) expect(PATTERNS[key]).toBe(PATTERNS.x)
})

test.each<[string, unknown]>([
  ["rect", RECT],
  ["path", PATH],
  ["circle", shape("circle", { cx: "32", cy: "32", r: "8", transform: "scale(2)" })],
  ["polygon", shape("polygon", { points: "0,0 10,0 10,10" })],
  ["un groupe et ses enfants", shape("g", { transform: "translate(1,2)" }, [RECT, shape("g", {}, [PATH])])],
  ["un groupe vide", shape("g")],
  ["line", shape("line", { x1: "0", y1: "0", x2: "64", y2: "64" })],
])("AV-09 — une forme de la liste blanche, avec ses seuls attributs permis, est valide : %s", (_, candidate) => {
  expect(isValid(candidate)).toBe(true)
})

test.each(["script", "foreignObject", "image", "use", "style", "iframe", "a", "svg", "text", "title", "defs", "constructor", "__proto__"])(
  "AV-09 — un élément hors liste blanche n'est jamais valide, même caché dans un groupe : %s",
  (name) => {
    expect(isValid(shape(name))).toBe(false)
    expect(isValid(shape("g", {}, [shape(name)]))).toBe(false)
  },
)

test.each<[string, unknown]>([
  ["onload", { ...RECT, attributes: { ...RECT.attributes, onload: "alert(1)" } }],
  ["href", { ...RECT, attributes: { ...RECT.attributes, href: "https://evil.example" } }],
  ["xlink:href", { ...RECT, attributes: { ...RECT.attributes, "xlink:href": "#a" } }],
  ["style", { ...RECT, attributes: { ...RECT.attributes, style: "fill:red" } }],
  ["fill", { ...RECT, attributes: { ...RECT.attributes, fill: "red" } }],
  ["class", { ...RECT, attributes: { ...RECT.attributes, class: "x" } }],
  ["id", { ...RECT, attributes: { ...RECT.attributes, id: "a" } }],
  ["d sur un rect", shape("rect", { d: "M0 0" })],
  ["points sur un circle", shape("circle", { points: "0,0" })],
  ["x sur un g", shape("g", { x: "1" })],
])("AV-09 — un attribut hors liste, ou permis ailleurs seulement, rend la forme invalide : %s", (_, candidate) => {
  expect(isValid(candidate)).toBe(false)
})

test.each<[string, unknown]>([
  ["d qui ferme sa balise", shape("path", { d: 'M0 0"><script>alert(1)</script>' })],
  ["x qui ajoute un attribut", shape("rect", { x: '1" onload="alert(1)' })],
  ["transform url()", shape("g", { transform: "url(#a)" })],
  ["fill-rule inconnue", shape("path", { d: "M0 0", "fill-rule": "inherit" })],
  ["un nombre", shape("rect", { x: 8 })],
  ["null", shape("rect", { x: null })],
])("AV-09 — une valeur qui sort de son expression rend la forme invalide : %s", (_, candidate) => {
  expect(isValid(candidate)).toBe(false)
})

test("AV-09 — huit niveaux au plus : une forme au 9ᵉ rend tout son arbre invalide", () => {
  expect([nested(7), nested(8)].map((tree) => isValid(tree))).toEqual([true, false])
  expect([9, 8, 0].map((depth) => isValid(RECT, depth))).toEqual([false, true, false])
})

test.each<[string, unknown]>([
  ["des enfants hors d'un groupe", { ...RECT, children: [PATH] }],
  ["une chaîne parmi les enfants", shape("g", {}, [RECT, "<script>alert(1)</script>"])],
  ["sans enfants", { name: "rect", attributes: {} }],
  ["sans attributs", { name: "rect", children: [] }],
  ["une clé de trop", { ...RECT, extra: "x" }],
  ["attributs en liste", { ...RECT, attributes: [["x", "1"]] }],
  ["enfants en table", shape("g", {}, {})],
  ["nom null", { ...RECT, name: null }],
  ["null", null],
  ["une chaîne", "rect"],
  ["une liste", [RECT]],
  ["un nombre", 42],
])("le format est exact : trois clés, des attributs en table, des enfants en liste, seul g en a (%s)", (_, candidate) => {
  expect(isValid(candidate)).toBe(false)
})
