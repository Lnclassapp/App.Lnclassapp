import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { Illustration, type Shape } from "@lnclass/domain/communication/entities/illustration"
import { describe, expect, test } from "vitest"
import { DrawingReader } from "#server/infrastructure/communication/gateways/drawing-reader.ts"

const FILES = join(import.meta.dirname, "../../../../../../test/fixtures/files")
const ILLUSTRATIONS = join(FILES, "illustrations")
const SVG = "http://www.w3.org/2000/svg"
const DOT = '<path d="M0 0h1v1z"/>'
const SQUARE_PATH = '<path d="M8 8h48v48H8z"/>'
const SQUARE: Shape = { name: "path", attributes: { d: "M8 8h48v48H8z" }, children: [] }

// Fichier → vecteur. Chacun garde une forme valide et une viewBox : seul son vecteur le fait refuser.
const UNSAFE = {
  script: "un élément script",
  script_in_metadata: "un script caché dans les métadonnées, que la reconstruction ignorerait",
  script_xhtml_namespace: "un script XHTML, qui s'exécute dans un document XML",
  handler: "un gestionnaire SVG Tiny",
  foreign_object: "un foreignObject",
  style_element: "un élément style",
  iframe: "une iframe XHTML (srcdoc)",
  embed: "un embed XHTML",
  image: "un élément image",
  use: "un élément use",
  anchor: "un lien a, même sans adresse",
  animate: "une animation (animate)",
  animate_transform: "une animation (animateTransform)",
  set: "un set, qui pose un attribut à l'exécution",
  onload: "un onload sur la racine",
  onclick_shape: "un OnClick sur une forme gardée, en casse mêlée",
  href: "un attribut href",
  xlink_href: "un xlink:href (dégradé d'Inkscape)",
  xinclude: "une inclusion XInclude d'un fichier local",
  src_attribute: "une image XHTML qui charge une adresse externe",
  url_value: "url( dans une valeur",
  url_in_style: "url( dans un style en attribut",
  url_css_escape: "url( masqué par un échappement CSS",
  javascript_value: "javascript: dans une valeur, en casse mêlée",
  javascript_obfuscated: "javascript: masqué par des références de caractères",
  doctype: "un DOCTYPE public (export d'Illustrator)",
  billion_laughs: "un « billion laughs »",
  xxe: "une entité externe XXE",
  xxe_parameter_entity: "une entité paramètre qui charge une DTD distante",
  entity_reference: "une référence à une entité non déclarée",
  processing_instruction: "une instruction de traitement xml-stylesheet",
  too_many_shapes: "plus de 500 formes",
  too_deep: "plus de 8 niveaux de groupes",
}
const NOT_SVG = {
  not_svg_root: "une page XHTML",
  foreign_namespace: "une racine svg d'un autre espace de noms",
  malformed: "un XML mal formé",
  utf7: "un encodage déclaré autre qu'UTF-8",
}
const EMPTY = { empty_inkscape: "un document vierge d'Inkscape", no_view_box: "des formes sans viewBox" }

const read = (input: string | Uint8Array) =>
  new DrawingReader().read({ bytes: typeof input === "string" ? new TextEncoder().encode(input) : input })
const readFile = (name: string) => read(new Uint8Array(readFileSync(join(ILLUSTRATIONS, `${name}.svg`))))
const svg = (body: string, root = `xmlns="${SVG}" viewBox="0 0 64 64"`) => `<svg ${root}>${body}</svg>`
const refused = (reason: string) => ({ ok: false, code: "invalid", errors: { file: [reason] } })
const drawingOf = async (input: string | Uint8Array | ReturnType<typeof readFile>) => {
  const result = await (input instanceof Promise ? input : read(input))
  if (!result.ok) throw new Error(JSON.stringify(result))
  expect((result.value.shapes ?? []).every((shape) => Illustration.isValidShape(shape, { depth: 1 }))).toBe(true)
  return result.value
}
const shapesOf = async (input: string) => (await drawingOf(input)).shapes

describe("AV-09 — les fichiers piégés", () => {
  const cases = Object.entries({ unsafe: UNSAFE, not_svg: NOT_SVG, empty: EMPTY }).flatMap(([reason, files]) =>
    Object.entries(files).map(([file, vector]) => [file, reason, vector] as const),
  )
  test.each(cases)("%s : %s, %s", async (file, reason) => {
    expect(await readFile(file)).toEqual(refused(reason))
  })

  test("chacun a son cas ci-dessus", () => {
    // too_heavy : refusé au poids, avant le lecteur.
    const accepted = ["inkscape_bus", "pictogram", "too_heavy"]
    const files = readdirSync(ILLUSTRATIONS).map((name) => name.replace(/\.svg$/, ""))
    expect(files.filter((name) => !accepted.includes(name)).sort()).toEqual(cases.map(([file]) => file).sort())
  })
})

test("AV-09 — un dessin d'Inkscape est reconstruit sans métadonnées, vue d'éditeur, couleurs ni texte", async () => {
  const circle = (cx: string): Shape => ({ name: "circle", attributes: { cx, cy: "56", r: "5" }, children: [] })
  const ellipse = (cx: string): Shape => ({ name: "ellipse", attributes: { cx, cy: "45", rx: "3", ry: "2" }, children: [] })
  const d =
    "m 12,14 c 0,-2.2 1.8,-4 4,-4 h 40 c 2.2,0 4,1.8 4,4 v 38 c 0,1.1 -0.9,2 -2,2 H 14 c -1.1,0 -2,-0.9 -2,-2 z m 4,4 v 14 h 40 V 18 Z"
  expect(await drawingOf(readFile("inkscape_bus"))).toEqual({
    viewBox: "0 0 64 64",
    shapes: [
      {
        name: "g",
        attributes: { transform: "translate(-4,-6)" },
        children: [
          { name: "path", attributes: { d, "fill-rule": "evenodd" }, children: [] },
          { name: "rect", attributes: { width: "12", height: "6", x: "26", y: "38", ry: "1" }, children: [] },
          { name: "g", attributes: {}, children: [circle("20"), circle("48")] },
          ellipse("18"),
          ellipse("46"),
        ],
      },
    ],
  })
})

test("AV-09 — un pictogramme garde ses formes ; fill, aria-hidden et les autres attributs partent", async () => {
  expect(await drawingOf(readFile("pictogram"))).toEqual({
    viewBox: "0 0 24 24",
    shapes: [
      { name: "polygon", attributes: { points: "12,2 15,9 22,9 16.5,13.5 18.5,21 12,16.5 5.5,21 7.5,13.5 2,9 9,9" }, children: [] },
      { name: "polyline", attributes: { points: "2,23 22,23", "fill-rule": "nonzero" }, children: [] },
      { name: "line", attributes: { x1: "12", y1: "16.5", x2: "12", y2: "23" }, children: [] },
    ],
  })
})

const utf16 = (text: string) => new Uint8Array(Buffer.from(text, "utf16le"))
const PREFIXES = `xmlns="${SVG}" xmlns:svg="${SVG}" xmlns:html="http://www.w3.org/1999/xhtml" xmlns:x="urn:x" viewBox="0 0 64 64"`
const BARE = 'viewBox="0 0 64 64"'
const REFUSALS: [string, "unsafe" | "not_svg" | "empty", (string | Uint8Array)[]][] = [
  [
    "une image PNG, des octets hors UTF-8, un fichier vide, du texte",
    "not_svg",
    [
      new Uint8Array(readFileSync(join(FILES, "photos/photo.png"))),
      new Uint8Array(Buffer.from("<svg>\xe9</svg>", "latin1")),
      "",
      "Bus & co",
    ],
  ],
  [
    "un encodage déclaré autre qu'UTF-8",
    "not_svg",
    [`<?xml version="1.0" encoding="ISO-8859-1"?>${svg(DOT)}`, `<?xml version='1.0' encoding='utf-16'?>${svg(DOT)}`],
  ],
  [
    "un document UTF-16, même avec un DOCTYPE qu'un examen octet par octet ne verrait pas",
    "not_svg",
    [utf16(`\ufeff<!DOCTYPE svg [<!ENTITY a "b">]>${svg(`<title>&a;</title>${DOT}`)}`)],
  ],
  [
    "une déclaration de DTD ou une référence d'entité",
    "unsafe",
    ["<!ELEMENT svg ANY>", "<!ATTLIST svg a CDATA #FIXED 'x'>", "<!NOTATION n SYSTEM 'x'>", "&ent;", "&ampx;"].map((trap) =>
      svg(`<title>${trap}</title>${DOT}`),
    ),
  ],
  ["une instruction de traitement", "unsafe", [svg(`<?php echo 1 ?>${DOT}`)]],
  [
    "un élément interdit, quels que soient son espace de noms et sa casse",
    "unsafe",
    "svg:script SCRIPT foreignobject html:object html:frame listener html:frameset animateMotion"
      .split(" ")
      .map((name) => svg(`<${name}/>${DOT}`, PREFIXES)),
  ],
  [
    "un attribut on*, href ou src, quels que soient son espace de noms et sa casse",
    "unsafe",
    "ONLOAD onfocusin x:onclick HREF x:href SRC".split(" ").map((name) => svg(`<path ${name}="a" d="M0 0h1v1z"/>`, PREFIXES)),
  ],
  [
    "x:script, x:onload, x:href et x:foreignObject, que leur préfixe soit déclaré ou non",
    "unsafe",
    [BARE, `${BARE} xmlns:x="urn:x"`].flatMap((root) =>
      [`<x:script/>${DOT}`, '<path x:onload="a" d="M0 0h1v1z"/>', '<path x:href="a" d="M0 0h1v1z"/>', `<x:foreignObject/>${DOT}`].map(
        (body) => svg(body, root),
      ),
    ),
  ],
  [
    "une valeur refusée sur tout élément, même ignoré, et dans une déclaration d'espace de noms",
    "unsafe",
    [
      '<desc class="vbscript:msgbox(1)"/>',
      '<metadata id="u r l (x)"/>',
      '<title lang="&#x6A;avascript&#x3A;x"/>',
      '<g xmlns:x="javascript:alert(1)"/>',
      '<path d="M0 0h1v1z" style="fill:\\55\\52\\4C(#a)"/>',
      '<path d="M0 0h1v1z" style="fill:u\\rl(#a)"/>',
      '<path d="M0 0h1v1z" data-x="java\u200bscript:"/>',
    ].map((trap) => svg(trap + DOT)),
  ],
  [
    "501 formes, groupes compris, et un groupe vide trop profond avant d'être écarté",
    "unsafe",
    [svg(`<g>${'<rect width="1" height="1"/>'.repeat(500)}</g>`), svg("<g>".repeat(9) + "</g>".repeat(9) + DOT)],
  ],
  [
    "une viewBox absente, mal formée, d'un autre espace de noms, ou sans largeur ni hauteur positives et finies",
    "empty",
    [
      ...["0 0 64", "0 0 64 64 64", "0 0 0 64", "0 0 64 -1", "0 0 1e999 64", "a b c d", ""].map((box) =>
        svg(DOT, `xmlns="${SVG}" viewBox="${box}"`),
      ),
      svg(DOT, `xmlns="${SVG}" xmlns:f="urn:f" f:viewBox="0 0 64 64"`),
    ],
  ],
  ["une racine qui n'est pas svg", "not_svg", [`<path xmlns="${SVG}" d="M0 0h1v1z"/>`]],
  ["aucune forme permise", "empty", [svg("<text>Bus</text>")]],
]
test.each(REFUSALS)("AV-09 — refuse %s (%s)", async (_, reason, inputs) => {
  for (const input of inputs) expect(await read(input), String(input).slice(0, 200)).toEqual(refused(reason))
})

test("AV-09 — UTF-8 déclaré, en majuscules ou non, un BOM, une déclaration XML, &amp; et &#65; passent", async () => {
  for (const head of [
    `<?xml version="1.0" encoding="utf-8"?>`,
    `<?xml version='1.0' encoding='UTF-8'?>`,
    '<?xml version="1.0"?>',
    "\ufeff",
    "",
  ])
    expect((await read(head + svg(`<title>A &amp; B &lt; &gt; &quot; &apos; &#65; &#x41;</title>${DOT}`))).ok, head).toBe(true)
})

const shape = (name: string, attributes: Record<string, string>, children: Shape[] = []): Shape => ({ name, attributes, children })
test.each<[string, string, Shape[]]>([
  [
    "un attribut hors liste blanche, d'un autre espace de noms ou hors de son expression part",
    svg(
      '<rect f:x="9" x="1" y="1e2" width="2" height="2" fill="red" id="r" cx="3" rx="bad"/>' +
        '<path d="M0 0 L 1 1 &quot;" transform="translate(1,2) scale(2)"/>',
      `xmlns="${SVG}" xmlns:f="urn:f" viewBox="0 0 64 64"`,
    ),
    [shape("rect", { x: "1", y: "1e2", width: "2", height: "2" }), shape("path", { transform: "translate(1,2) scale(2)" })],
  ],
  [
    "une forme d'un autre espace de noms part",
    svg(`<f:path d="M0 0h1v1z"/>${SQUARE_PATH}`, `xmlns="${SVG}" xmlns:f="urn:f" viewBox="0 0 64 64"`),
    [SQUARE],
  ],
  ["une racine sans espace de noms garde ses formes", svg(SQUARE_PATH, BARE), [SQUARE]],
  ["une racine préfixée aussi", `<s:svg xmlns:s="${SVG}" ${BARE}><s:path d="M8 8h48v48H8z"/></s:svg>`, [SQUARE]],
  [
    "les enfants d'une forme et le contenu d'un élément ignoré partent",
    svg(
      '<path d="M8 8h48v48H8z"><rect width="1" height="1"/></path><defs><circle r="2"/></defs>' +
        '<switch><circle r="3"/></switch><svg><circle r="4"/></svg>',
    ),
    [SQUARE],
  ],
  [
    "un groupe sans forme disparaît, un groupe qui en garde une reste avec ses attributs",
    svg(`<g transform="rotate(45)"><g><title>vide</title></g>${SQUARE_PATH}</g><g/>`),
    [shape("g", { transform: "rotate(45)" }, [SQUARE])],
  ],
])("AV-09 — %s", async (_, input, shapes) => {
  expect(await shapesOf(input)).toEqual(shapes)
})

test("500 formes et 8 niveaux sont permis : la limite est comprise", async () => {
  expect(await shapesOf(svg('<rect width="1" height="1"/>'.repeat(500)))).toHaveLength(500)
  expect(await shapesOf(svg("<g>".repeat(7) + SQUARE_PATH + "</g>".repeat(7)))).toHaveLength(1)
})

test.each(["0,0,64,64", "-10 -10 20.5 .5", " 0 0 1. 1e2 "])("la viewBox « %s » est rendue telle quelle", async (viewBox) => {
  expect((await drawingOf(svg(DOT, `viewBox="${viewBox}"`))).viewBox).toBe(viewBox)
})
