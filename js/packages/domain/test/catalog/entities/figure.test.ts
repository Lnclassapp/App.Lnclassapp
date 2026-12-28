import { describe, expect, it } from "vitest"
import { Figure } from "../../../src/catalog/entities/figure.ts"
import { FigureCatalogs } from "../../../src/catalog/entities/figure-catalogs.ts"
import { FigureKinds } from "../../../src/catalog/entities/figure-kinds.ts"
import { type Json, rawFigure as raw, times, without } from "./fixtures.ts"

/** Exactement ces violations, dans cet ordre ; le paramètre nommé est le chemin sans « params. ». Aucune : la figure est valide. */
const refuses = (figure: unknown, ...paths: string[]) =>
  expect(Figure.errorsFor(figure)).toEqual(paths.map((path) => [path, "figure_invalid", { param: path.replace(/^params\./, "") }]))
const accepts = (figure: unknown) => refuses(figure)
const of = (kind: string, params: unknown, changes: Json = {}) => raw({ kind, params, ...changes })
const adjustable = (kind: string) => FigureKinds.fetch(kind).adjustable

const HEIGHT = { param: "height", min: 1, max: 9, step: 1, label: "hauteur" }
const cone = (changes: Json = {}) => of("solid", { shape: "cone", height: 4, radius: 3 }, changes)
const POINT = { id: "A", x: 0, y: 0 }

const TIMELINE = {
  start: 1880,
  end: 1960,
  step: 10,
  unit: "year",
  periods: [{ from: 1884, to: 1914, label: "Conquête" }],
  events: [
    { at: 1893, label: "Colonie" },
    { at: 1960, label: "Indépendance" },
  ],
}
const MAP = {
  base: "cote_d_ivoire",
  legend: ["Forêt", "Savane"],
  areas: [
    { id: "dense_forest", category: 1 },
    { id: "savanna", category: 2 },
  ],
  places: [{ id: "abidjan", label: "Capitale" }, { id: "korhogo" }],
  routes: [
    { from: "abidjan", to: "korhogo", label: "Route" },
    { from: "abidjan", to: "man" },
  ],
}
const FLOW = {
  layout: "flow",
  direction: "right",
  legend: ["Étape"],
  nodes: [
    { id: "a", label: "Début", category: 1 },
    { id: "b", label: "Fin" },
  ],
  edges: [
    { from: "a", to: "b", label: "puis" },
    { from: "b", to: "a" },
  ],
}
const HEART = {
  plate: "heart",
  numbering: "names",
  highlight: ["aorta"],
  labels: [{ part: "right_atrium" }, { part: "aorta", text: "Aorte" }, { part: "septum" }, { part: "mitral_valve" }],
}
const LENS = { mode: "lens", lens: "convergent", focal: 4, object_distance: 12, object_height: 2 }
const WATER = {
  mode: "custom",
  atoms: [
    { id: "o", element: "O", x: 6, y: 6 },
    { id: "h1", element: "H", x: 3, y: 8 },
    { id: "h2", element: "H", x: 9, y: 8 },
  ],
  bonds: [
    ["o", "h1", 1],
    ["o", "h2", 1],
  ],
}
const timeline = (params: Json = {}, changes: Json = {}) => of("timeline", { ...TIMELINE, ...params }, changes)
const map = (params: Json = {}) => of("map", { ...MAP, ...params })
const diagram = (params: Json = {}) => of("diagram", { ...FLOW, ...params })
const plate = (params: Json = {}, changes: Json = {}) => of("plate", { ...HEART, ...params }, changes)
const optics = (params: Json = {}, changes: Json = {}) => of("optics", { ...LENS, ...params }, changes)
const eye = (params: Json = {}, changes: Json = {}) => of("optics", { mode: "eye", defect: "myopia", ...params }, changes)
const alkane = (params: Json = {}, changes: Json = {}) =>
  of("molecule", { mode: "alkane", carbons: 3, display: "developed", ...params }, changes)
const custom = (params: Json = {}, changes: Json = {}) => of("molecule", { ...WATER, ...params }, changes)
const atom = (id: unknown, element: string, x = 0, y = 0) => ({ id, element, x, y })
const edge = (from: unknown, to: unknown, changes: Json = {}) => ({ from, to, ...changes })
const TREE_NODES = ["r", "a", "b", "c"].map((id) => ({ id, label: id.toUpperCase() }))
const EMPTY_LINES = { events: [], periods: [] }

describe("Figure", () => {
  it("la figure de la fabrique est valide", () => accepts(raw()))

  it("onze sortes, liste fermée", () => {
    const names = "coordinate_plane diagram geometry map molecule number_line optics plate solid stat_chart timeline"
    expect([...FigureKinds.NAMES].sort()).toEqual(names.split(" "))
    refuses(raw({ kind: "hologram" }), "kind")
  })

  it("description de 150 à 600 caractères", () => {
    for (const size of [149, 601]) refuses(raw({ description: "a".repeat(size) }), "description")
    for (const size of [150, 600]) accepts(raw({ description: "a".repeat(size) }))
  })

  it("clé obligatoire et de forme restreinte", () => {
    for (const key of ["Clé avec espaces", null]) refuses(raw({ key }), "key")
  })

  it("un paramètre inconnu est refusé et nommé", () => refuses(raw({ params: { script: "x", points: [POINT] } }), "params.script"))

  it("geometry : 12 points, coordonnées de -20 à 20", () => {
    refuses(raw({ params: { points: times(13, (n) => ({ id: `P${n}`, x: 0, y: 0 })) } }), "params.points")
    refuses(raw({ params: { points: [{ id: "A", x: 21, y: 0 }] } }), "params.points[0].x")
  })

  it("chaque sorte accepte ses paramètres bornés", () => {
    accepts(of("coordinate_plane", { xmin: -5, xmax: 5, ymin: -5, ymax: 5, lines: [{ a: 2, b: 1 }] }))
    accepts(of("number_line", { min: -3, max: 8, step: 1, intervals: [{ from: 1, to: 4, closed_from: true, closed_to: false }] }))
    accepts(of("stat_chart", { chart: "bars", series: [3, 5, 8], labels: ["a", "b", "c"] }))
    accepts(of("solid", { shape: "pyramid", base: "square", height: 6, side: 4 }))
  })

  it("stat_chart et solid : valeurs hors liste, plus de 20 valeurs", () => {
    refuses(of("stat_chart", { chart: "radar", series: [1] }), "params.chart")
    refuses(of("stat_chart", { chart: "bars", series: times(21, () => 1) }), "params.series")
    refuses(of("solid", { shape: "cube" }), "params.shape")
  })

  it("un curseur vise une clé réglable, présente et numérique", () => {
    const controls = [{ ...HEIGHT, step: 0.5 }]
    accepts(cone({ controls }))
    refuses(of("solid", { shape: "cone", radius: 3 }, { controls }), "params.height", "controls[0].param")
    refuses(cone({ controls: [{ ...HEIGHT, param: "shape" }] }), "controls[0].param")
    for (const param of ["points", "inconnu", "height"]) refuses(raw({ controls: [{ ...HEIGHT, param }] }), "controls[0].param")
    expect(adjustable("geometry")).toEqual([])
  })

  it("controls : 0 à 4, bornes cohérentes, libellé court", () => {
    accepts(cone({ controls: [] }))
    refuses(cone({ controls: times(5, () => HEIGHT) }), "controls")
    for (const [key, value] of Object.entries({ max: 0, step: 0, label: "" }))
      refuses(cone({ controls: [{ ...HEIGHT, [key]: value }] }), `controls[0].${key}`)
  })

  it("un curseur ne sort pas des bornes du paramètre réglé", () => {
    refuses(cone({ controls: [{ ...HEIGHT, min: 0 }] }), "controls[0].min")
    refuses(cone({ controls: [{ ...HEIGHT, max: 51 }] }), "controls[0].max")
  })

  it("les paramètres exigés, par sorte", () => {
    refuses(of("coordinate_plane", { points: [] }), "params.xmin", "params.xmax", "params.ymin", "params.ymax")
    refuses(of("number_line", {}), "params.min", "params.max", "params.step")
    refuses(of("stat_chart", {}), "params.chart", "params.series")
    refuses(of("solid", {}), "params.shape")
    refuses(raw({ params: {} }), "params.points")
    refuses(raw({ params: { points: [] } }), "params.points")
    refuses(of("solid", { shape: "cone", height: 4 }), "params.radius")
    refuses(of("solid", { shape: "pyramid", height: 4 }), "params.base")
    refuses(of("solid", { shape: "pyramid", base: "rectangular", height: 4 }), "params.width", "params.depth")
    refuses(of("solid", { shape: "pyramid", base: "square", height: 4 }), "params.side")
  })

  it("bornes ordonnées, figure dessinable", () => {
    const plane = (changes: Json) => of("coordinate_plane", { xmin: -5, xmax: 5, ymin: -5, ymax: 5, ...changes })
    refuses(plane({ xmax: -5 }), "params.xmax")
    refuses(plane({ ymax: -9 }), "params.ymax")
    refuses(of("number_line", { min: 0, max: 0, step: 1 }), "params.max")
    refuses(of("number_line", { min: 0, max: 50, step: 0.1 }), "params.step")
    refuses(of("stat_chart", { chart: "pie", series: [1, -2] }), "params.series[1]")
    refuses(of("stat_chart", { chart: "pie", series: [0, 0] }), "params.series")
    refuses(raw({ params: { points: [POINT, { id: "A", x: 1, y: 1 }] } }), "params.points[1].id")
    refuses(raw({ params: { points: [{ id: "A", x: 0 }] } }), "params.points[0].y")
  })

  it("ce qui n'est pas un objet est refusé à la racine", () => {
    for (const value of [null, "figure", 3, []]) refuses(value, "$")
    for (const params of ["x", [1]]) refuses(raw({ params }), "params")
  })

  it("geometry : liste de points mal formée", () => {
    refuses(raw({ params: { points: "A" } }), "params.points")
    for (const point of ["A", true]) refuses(raw({ params: { points: [point] } }), "params.points[0]")
    refuses(raw({ params: { points: [null] } }), "params.points[0]", "params.points")
  })

  it("un nombre hors bornes est refusé et nommé", () => {
    refuses(of("number_line", { min: 500, max: 600, step: 1 }), "params.min", "params.max")
    refuses(of("number_line", { min: 0, max: 10, step: 100 }), "params.step")
    refuses(of("number_line", { min: "a", max: 10, step: 1 }), "params.min")
    refuses(of("stat_chart", { chart: "bars", series: 5 }), "params.series")
  })

  it("un élément de liste est borné et d'un type simple", () => {
    const labelled = (item: unknown) => raw({ params: { points: [POINT], labels: [item] } })
    for (const item of [5, [1, "a", true, false], { k: 1, t: "a", flag: true }]) accepts(labelled(item))
    for (const item of [21, "a".repeat(61), [1, 2, 3, 4, 5], true, null]) refuses(labelled(item), "params.labels[0]")
    refuses(labelled([1, 99]), "params.labels[0][1]")
    refuses(labelled({ t: "a".repeat(61) }), "params.labels[0].t")
    refuses(labelled([null]), "params.labels[0][0]")
    refuses(labelled({ k: [1] }), "params.labels[0].k")
  })

  it("controls absent ou mal formé", () => {
    accepts(without(raw(), "controls"))
    refuses(cone({ controls: ["height"] }), "controls[0]")
    refuses(cone({ controls: "height" }), "controls")
  })

  it("un curseur de sorte inconnue ou à clé illisible ne lève pas", () => {
    refuses(raw({ kind: "hologram", controls: [HEIGHT] }), "kind")
    for (const param of [5, null]) refuses(cone({ controls: [{ ...HEIGHT, param }] }), "controls[0].param")
  })

  it("une figure bien formée de chaque sorte, fond et schéma", () => {
    accepts(timeline())
    accepts(timeline({ unit: "month", ...EMPTY_LINES }))
    accepts(of("timeline", { start: 0, end: 10, step: 1 }))
    accepts(map())
    const africa = { areas: [{ id: "civ", category: 1 }], places: [{ id: "abidjan" }], routes: [edge("dakar", "lagos")] }
    accepts(map({ base: "africa", ...africa }))
    accepts(map({ base: "world", areas: [{ id: "africa", category: 2 }], places: [{ id: "yalta" }], routes: [] }))
    accepts(of("map", { base: "world" }))
    accepts(diagram())
    accepts(of("diagram", { layout: "flow", nodes: [{ id: "a", label: "A" }] }))
    const edges = [edge("r", "a"), edge("r", "b"), edge("a", "c")]
    accepts(diagram({ layout: "tree", direction: "down", nodes: TREE_NODES, edges }))
    accepts(diagram({ layout: "cycle", nodes: TREE_NODES.slice(1), edges: [edge("a", "b"), edge("b", "c"), edge("c", "a")] }))
    accepts(of("stat_chart", { chart: "line", series: [1, 3, 2], labels: ["a", "b", "c"] }))
  })
})

describe("Figure : frise", () => {
  const start = { param: "start", min: 1850, max: 1900, step: 5, label: "début" }
  const end = { param: "end", min: 1900, max: 2000, step: 5, label: "fin" }

  it("curseurs sur start et end seulement", () => {
    accepts(timeline({}, { controls: [start] }))
    accepts(timeline({}, { controls: [end] }))
    refuses(timeline({}, { controls: [{ ...start, param: "step" }] }), "controls[0].param", "controls[0].min", "controls[0].max")
    refuses(timeline({}, { controls: [{ ...start, max: 2101 }] }), "controls[0].max")
  })

  it("aux extrêmes du curseur : end après start, 200 graduations au plus", () => {
    for (const max of [1960, 1961]) refuses(timeline({}, { controls: [{ ...start, max }] }), "controls[0].max")
    refuses(timeline({ step: 1 }, { controls: [{ ...start, min: 1700 }] }), "controls[0].min")
    refuses(timeline({}, { controls: [{ ...end, min: 1880 }] }), "controls[0].min")
    const wide = { start: 1800, end: 1900, step: 1, ...EMPTY_LINES }
    refuses(timeline(wide, { controls: [{ ...end, max: 2100 }] }), "controls[0].max")
  })

  it("graduations sans division entière : 401 au pas 2 est refusé", () => {
    refuses(timeline({ start: 0, end: 401, step: 2, ...EMPTY_LINES }), "params.step")
    accepts(timeline({ start: 0, end: 400, step: 2, ...EMPTY_LINES }))
    refuses(of("number_line", { min: -100, max: 100, step: 0.5 }), "params.step")
    accepts(of("number_line", { min: -100, max: 100, step: 1 }))
  })

  it("end après start, 200 graduations au plus", () => {
    for (const last of [1880, 1800]) refuses(timeline({ end: last, ...EMPTY_LINES }), "params.end")
    accepts(timeline({ start: 0, end: 200, step: 1, ...EMPTY_LINES }))
    refuses(timeline({ start: 0, end: 201, step: 1, ...EMPTY_LINES }), "params.step")
    refuses(timeline({ end: "x" }), "params.end")
  })

  it("événements dans la plage, avec un libellé", () => {
    for (const at of [1879, 1961, undefined, "1900"])
      expect(paths(timeline({ events: [{ at, label: "x" }] }))).toEqual(["params.events[0].at"])
    for (const label of [" ", undefined]) expect(paths(timeline({ events: [{ at: 1900, label }] }))).toEqual(["params.events[0].label"])
    refuses(timeline({ events: [{ at: 1900, label: "x" }, "x"] }), "params.events[1]")
    refuses(timeline({ events: [1900] }), "params.events[0]")
  })

  it("périodes dans la plage, ordonnées, avec un libellé", () => {
    const period = (changes: Json) => timeline({ periods: [{ from: 1900, to: 1910, label: "x", ...changes }] })
    accepts(period({}))
    for (const from of [1800, "x"]) refuses(period({ from }), "params.periods[0].from")
    for (const to of [2000, 1900, 1890, null]) refuses(period({ to }), "params.periods[0].to")
    refuses(period({ label: "" }), "params.periods[0].label")
    refuses(timeline({ periods: [5] }), "params.periods[0]")
    refuses(timeline({ events: "x", periods: {} }), "params.periods", "params.events")
  })
})

describe("Figure : carte et schéma", () => {
  it("libellés non blancs, légende faite de textes, route sans boucle", () => {
    refuses(map({ routes: [edge("abidjan", "abidjan")] }), "params.routes[0].to")
    refuses(map({ places: [{ id: "abidjan", label: "  " }] }), "params.places[0].label")
    refuses(map({ routes: [edge("abidjan", "man", { label: "" })] }), "params.routes[0].label")
    refuses(map({ legend: [3, "Savane"] }), "params.legend[0]")
    refuses(map({ legend: ["Forêt", ""] }), "params.legend[1]")
    refuses(diagram({ edges: [edge("a", "b", { label: "  " })] }), "params.edges[0].label")
    for (const entry of [3, ""]) refuses(diagram({ legend: [entry] }), "params.legend[0]")
  })

  it("aucun curseur", () => {
    expect([adjustable("map"), adjustable("diagram"), adjustable("timeline")]).toEqual([[], [], ["start", "end"]])
  })

  it("paramètres exigés et bornes génériques des sortes nouvelles", () => {
    refuses(of("timeline", {}), "params.start", "params.end", "params.step")
    refuses(of("map", {}), "params.base")
    refuses(of("diagram", {}), "params.layout", "params.nodes")
    expect(paths(timeline({ start: -3001 }))).toContain("params.start")
    refuses(timeline({ step: 0 }), "params.step")
    refuses(timeline({ unit: "hour" }), "params.unit")
    refuses(timeline({ periods: times(9, () => ({ from: 1900, to: 1901, label: "p" })) }), "params.periods")
    refuses(map({ base: "moon", areas: [], places: [], routes: [] }), "params.base")
    refuses(map({ legend: times(7, () => "a") }), "params.legend")
    refuses(diagram({ layout: "spiral" }), "params.layout")
    refuses(diagram({ nodes: times(13, (n) => ({ id: `n${n}`, label: "n" })), edges: [] }), "params.nodes")
  })

  it("une aire connue du fond, une seule fois, d'une catégorie de la légende", () => {
    for (const id of ["abidjan_nord", "civ", 5, "x"]) refuses(map({ areas: [{ id, category: 1 }] }), "params.areas[0].id")
    const twice = [1, 2].map((category) => ({ id: "savanna", category }))
    refuses(map({ areas: twice }), "params.areas[1].id")
    for (const category of [3, 0, 1.5]) refuses(map({ areas: [{ id: "savanna", category }] }), "params.areas[0].category")
    refuses(map({ areas: [{ id: "savanna" }] }), "params.areas[0].category")
    refuses(map({ areas: ["savanna"] }), "params.areas[0]")
  })

  it("une aire sans légende est refusée sur la légende", () => {
    const areas = [{ id: "savanna", category: 1 }]
    refuses(map({ areas, legend: [] }), "params.legend")
    refuses(of("map", without({ ...MAP, areas }, "legend")), "params.legend")
    accepts(map({ areas: [], legend: [] }))
  })

  it("lieux et routes appartiennent au fond", () => {
    refuses(map({ places: [{ id: "paris" }] }), "params.places[0].id")
    refuses(map({ places: [{ id: "abidjan" }, { id: 3 }] }), "params.places[1].id")
    refuses(map({ places: [{ id: "abidjan", label: 4 }] }), "params.places[0].label")
    refuses(map({ places: ["abidjan"] }), "params.places[0]")
    refuses(map({ routes: [edge("paris", "man")] }), "params.routes[0].from")
    for (const to of ["paris", "x"]) refuses(map({ routes: [edge("man", to)] }), "params.routes[0].to")
    refuses(map({ routes: [edge("man", "korhogo", { label: 4 })] }), "params.routes[0].label")
    refuses(map({ routes: ["man"] }), "params.routes[0]")
  })

  it("un fond inconnu ne donne qu'une erreur ; des listes qui n'en sont pas ne lèvent pas", () => {
    refuses(map({ base: "moon" }), "params.base")
    refuses(map({ areas: "x", places: 1, routes: {} }), "params.areas", "params.places", "params.routes")
  })

  it("nœuds : identifiant unique, libellé, catégorie de la légende", () => {
    const nodes = (...items: unknown[]) => diagram({ nodes: items, edges: [] })
    for (const node of [{ id: "", label: "A" }, { label: "A" }]) refuses(nodes(node), "params.nodes[0].id")
    refuses(nodes({ id: "a", label: "A" }, { id: "a", label: "B" }), "params.nodes[1].id")
    for (const node of [{ id: "a", label: " " }, { id: "a" }]) refuses(nodes(node), "params.nodes[0].label")
    for (const category of [2, 0]) refuses(nodes({ id: "a", label: "A", category }), "params.nodes[0].category")
    refuses(nodes({ id: "a", label: "A", category: "1" }), "params.nodes[0].category")
    refuses(nodes("a"), "params.nodes[0]")
    refuses(diagram({ nodes: [{ id: "a", label: "A", category: 1 }], edges: [], legend: [] }), "params.nodes[0].category")
  })

  it("arêtes entre deux nœuds existants et différents", () => {
    const edges = (...items: unknown[]) => diagram({ edges: items })
    accepts(edges())
    refuses(edges(edge("z", "b")), "params.edges[0].from")
    for (const to of ["z", "a"]) refuses(edges(edge("a", to)), "params.edges[0].to")
    refuses(edges(edge(1, 2)), "params.edges[0].from", "params.edges[0].to")
    refuses(edges(edge("a", "b", { label: 3 })), "params.edges[0].label")
    refuses(edges("a"), "params.edges[0]")
  })

  it("arbre : un seul parent, une seule racine, aucun cycle", () => {
    const tree = (edges: unknown[], nodes: unknown[] = TREE_NODES) => diagram({ layout: "tree", nodes, edges })
    refuses(tree([edge("r", "a"), edge("r", "b"), edge("a", "b"), edge("b", "c")]), "params.edges[2].to")
    refuses(tree([edge("r", "a"), edge("a", "b")]), "params.edges")
    refuses(tree([]), "params.edges")
    refuses(tree([edge("r", "a"), edge("b", "c"), edge("c", "b")]), "params.edges")
    refuses(tree([edge("a", "b"), edge("b", "c"), edge("c", "a")]), "params.edges")
    refuses(tree([edge("r", "r")]), "params.edges[0].to")
    refuses(
      tree(
        [],
        [
          { id: "x", label: "X" },
          { id: "y", label: "Y" },
        ],
      ),
      "params.edges",
    )
  })

  it("cycle : trois nœuds au moins", () => {
    const nodes = ["a", "b"].map((id) => ({ id, label: id }))
    refuses(diagram({ layout: "cycle", nodes }), "params.nodes")
    accepts(diagram({ layout: "cycle", nodes: [...nodes, { id: "c", label: "c" }], edges: [] }))
  })

  it("diagram : des listes qui n'en sont pas ne lèvent pas", () => {
    refuses(diagram({ nodes: "x", edges: 2 }), "params.nodes", "params.edges")
    refuses(of("diagram", { layout: "x", nodes: [{ id: "a", label: "A" }] }), "params.layout")
    refuses(diagram({ layout: "tree", nodes: [{ id: "a", label: "A" }, "b"], edges: [] }), "params.nodes[1]")
  })
})

describe("Figure : planche", () => {
  it("chaque planche accepte chacune de ses parties", () => {
    accepts(plate())
    for (const [name, parts] of FigureCatalogs.PLATES) {
      const labels = parts.slice(0, 12).map((part) => ({ part }))
      accepts(of("plate", { plate: name, numbering: "numbers", labels, highlight: parts.slice(-4) }))
    }
  })

  it("planche inconnue, noms du prototype : une seule erreur", () => {
    for (const name of ["skeleton", 3, "__proto__"]) refuses(plate({ plate: name }), "params.plate")
    refuses(plate({ labels: [{ part: "constructor" }] }), "params.labels[0].part")
    refuses(plate({ highlight: ["__proto__"] }), "params.highlight[0]")
  })

  it("plate, labels et numbering sont exigés", () => {
    refuses(of("plate", { numbering: "names" }), "params.plate", "params.labels")
    refuses(plate({ labels: [] }), "params.labels")
    refuses(of("plate", without(HEART, "numbering")), "params.numbering")
  })

  it("une partie connue, une fois au plus", () => {
    for (const part of ["liver", "aorta"]) {
      refuses(plate({ labels: [{ part: "aorta" }, { part }] }), "params.labels[1].part")
      refuses(plate({ highlight: ["aorta", part] }), "params.highlight[1]")
    }
    refuses(plate({ highlight: [1] }), "params.highlight[0]")
  })

  it("une étiquette : une partie, un texte facultatif, rien d'autre", () => {
    const labelled = (...labels: unknown[]) => plate({ labels })
    refuses(labelled("aorta"), "params.labels[0]")
    for (const label of [{ text: "Aorte" }, { part: 4 }]) refuses(labelled(label), "params.labels[0].part")
    for (const text of [4, " ", "a".repeat(61), null]) refuses(labelled({ part: "aorta", text }), "params.labels[0].text")
    for (const text of ["a", "é"]) accepts(labelled({ part: "aorta", text: text.repeat(60) }))
    accepts(labelled({ part: "aorta" }))
    refuses(labelled({ part: "aorta", texte: "Aorte" }), "params.labels[0]")
    refuses(labelled({ part: "aorta" }, { part: "septum", text: "Cloison", x: 1 }), "params.labels[1]")
  })

  it("12 étiquettes, 4 surlignages, deux numérotations", () => {
    const twelve = FigureCatalogs.parts("heart").map((part) => ({ part }))
    accepts(plate({ labels: twelve }))
    refuses(plate({ labels: [...twelve, { part: "septum" }] }), "params.labels")
    refuses(plate({ highlight: ["aorta", "septum", "mitral_valve", "right_atrium", "left_atrium"] }), "params.highlight")
    accepts(plate({ numbering: "numbers" }))
    refuses(plate({ numbering: "letters" }), "params.numbering")
  })

  it("aucun curseur", () => {
    expect(adjustable("plate")).toEqual([])
    refuses(plate({}, { controls: [{ param: "x", min: 0, max: 1, step: 1, label: "x" }] }), "controls[0].param")
  })
})

describe("Figure : optique", () => {
  const slider = (param: string, max: number) => ({ param, min: 1, max, step: 1, label: "réglage" })

  it("chaque mode bien formé, avec ses curseurs", () => {
    accepts(optics())
    accepts(optics({ lens: "divergent", focal: 0.5, object_distance: 60, object_height: 10 }))
    for (const params of [{}, { defect: "none" }, { defect: "hyperopia", correction: "convergent" }, { correction: "none" }])
      accepts(eye(params))
    accepts(optics({}, { controls: [slider("focal", 20), slider("object_distance", 60), slider("object_height", 10)] }))
    expect(adjustable("optics")).toEqual(["focal", "object_distance", "object_height"])
    refuses(optics({}, { controls: [slider("focal", 21)] }), "controls[0].max")
    refuses(eye({}, { controls: [slider("focal", 5)] }), "controls[0].param")
  })

  it("chaque mode exige ses paramètres et refuse ceux de l'autre", () => {
    refuses(of("optics", {}), "params.mode")
    refuses(of("optics", { mode: "lens" }), "params.lens", "params.focal", "params.object_distance", "params.object_height")
    for (const name of ["lens", "focal", "object_distance", "object_height"] as const) {
      refuses(of("optics", without(LENS, name)), `params.${name}`)
      refuses(eye({ [name]: LENS[name] }), `params.${name}`)
    }
    refuses(of("optics", { mode: "eye" }), "params.defect")
    for (const correction of ["divergent", "none"]) refuses(optics({ correction }), "params.correction")
  })

  it("bornes et listes fermées", () => {
    const bad = { mode: "prism", lens: "plane", object_distance: 61, object_height: 10.5, points: [] }
    for (const [name, value] of Object.entries(bad)) refuses(optics({ [name]: value }), `params.${name}`)
    for (const focal of [0.4, 21, "4"]) refuses(optics({ focal }), "params.focal")
    refuses(eye({ defect: "astigmatism" }), "params.defect")
    for (const correction of ["lens", "plane"]) refuses(eye({ correction }), "params.correction")
  })
})

describe("Figure : molécule", () => {
  const slider = { param: "carbons", min: 1, max: 10, step: 1, label: "atomes de carbone" }
  const two = [atom("a", "C"), atom("b", "C")]

  it("un alcane et une molécule libre sont valides, carbons est réglable", () => {
    accepts(alkane())
    accepts(alkane({ carbons: 10, display: "raw" }))
    accepts(custom())
    expect(adjustable("molecule")).toEqual(["carbons"])
    accepts(alkane({}, { controls: [slider] }))
    refuses(alkane({}, { controls: [{ ...slider, max: 11 }] }), "controls[0].max")
    refuses(custom({}, { controls: [slider] }), "controls[0].param")
  })

  it("le curseur carbons n'a que des valeurs entières", () => {
    for (const [key, value] of Object.entries({ step: 0.5, min: 1.5, max: 9.5 }))
      refuses(alkane({}, { controls: [{ ...slider, [key]: value }] }), `controls[0].${key}`)
  })

  it("un alcane exige carbons, entier de 1 à 10, et display", () => {
    refuses(of("molecule", {}), "params.mode")
    refuses(of("molecule", { mode: "alkane" }), "params.carbons", "params.display")
    refuses(of("molecule", { mode: "alkane", display: "raw" }), "params.carbons")
    refuses(of("molecule", { mode: "alkane", carbons: 2 }), "params.display")
    for (const carbons of [0, 11, 2.5]) refuses(alkane({ carbons }), "params.carbons")
    refuses(alkane({ display: "skeletal" }), "params.display")
    refuses(alkane({ mode: "ring" }), "params.mode")
  })

  it("une molécule libre exige atoms et bonds ; bonds peut être vide", () => {
    refuses(of("molecule", { mode: "custom" }), "params.atoms", "params.bonds")
    refuses(custom({ atoms: [] }), "params.atoms")
    accepts(custom({ atoms: [atom("fe", "Fe")], bonds: [] }))
    refuses(of("molecule", without(WATER, "bonds")), "params.bonds")
  })

  it("les clés d'un autre mode sont refusées", () => {
    refuses(alkane({ atoms: [], bonds: [] }), "params.atoms", "params.bonds")
    refuses(custom({ carbons: 3, display: "raw" }), "params.carbons", "params.display")
  })

  it("une liaison en double, dans un sens ou dans l'autre", () => {
    const first = ["a", "b", 1]
    for (const second of [first, ["b", "a", 2]]) refuses(custom({ atoms: two, bonds: [first, second] }), "params.bonds[1]")
  })

  it("identifiants uniques, élément connu, position entière sur la grille", () => {
    const others = [atom("h", "H"), atom("g", "H")]
    const bonds = [["h", "g", 1]]
    refuses(custom({ atoms: [...others, atom("h", "H")], bonds }), "params.atoms[2].id")
    for (const id of ["", 4]) refuses(custom({ atoms: [atom(id, "O"), ...others], bonds }), "params.atoms[0].id")
    refuses(custom({ atoms: [atom("x", "Xe"), ...others], bonds }), "params.atoms[0].element")
    accepts(custom({ atoms: [atom("fe", "Fe"), atom("na", "Na")], bonds: [["fe", "na", 3]] }))
    for (const first of [atom("o", "O", 13), atom("o", "O", 1.5), { id: "o", element: "O", y: 1 }])
      refuses(custom({ atoms: [first, ...others], bonds }), "params.atoms[0].x")
    refuses(custom({ atoms: [atom("o", "O", 0, 2.5), ...others], bonds }), "params.atoms[0].y")
    refuses(custom({ atoms: ["o", ...others], bonds }), "params.atoms[0]")
  })

  it("une liaison relie deux atomes existants et distincts, d'ordre 1 à 3", () => {
    const bonded = (bond: unknown) => custom({ atoms: two, bonds: [bond] })
    for (const end of ["z", "a"]) refuses(bonded(["a", end, 1]), "params.bonds[0][1]")
    refuses(bonded(["z", "b", 1]), "params.bonds[0][0]")
    refuses(bonded(["y", "z", 1]), "params.bonds[0][0]", "params.bonds[0][1]")
    for (const order of [4, 0, 1.5]) refuses(bonded(["a", "b", order]), "params.bonds[0][2]")
    for (const bond of ["ab", ["a", "b"], ["a", "b", 1, 1]]) refuses(bonded(bond), "params.bonds[0]")
    accepts(bonded(["a", "b", 3]))
  })

  it("la valence de C, H, O, N et Cl est respectée ; Fe et Na ne sont pas contrôlés", () => {
    const around = (count: number, element: string) =>
      custom({ atoms: [atom("x", element), ...times(count, (n) => atom(`h${n}`, "H"))], bonds: times(count, (n) => ["x", `h${n}`, 1]) })
    for (const [element, valence] of Object.entries({ C: 4, O: 2, N: 3, Cl: 1 })) {
      accepts(around(valence, element))
      refuses(around(valence + 1, element), "params.atoms[0]")
    }
    const oh = [atom("a", "O"), atom("h", "H")]
    refuses(custom({ atoms: oh, bonds: [["a", "h", 3]] }), "params.atoms[0]", "params.atoms[1]")
    refuses(custom({ atoms: oh, bonds: [["a", "h", 2]] }), "params.atoms[1]")
    accepts(around(6, "Fe"))
    accepts(around(3, "Na"))
  })

  it("20 atomes et 24 liaisons au plus ; des listes qui n'en sont pas ne lèvent pas", () => {
    refuses(custom({ atoms: times(21, (n) => atom(`a${n}`, "Fe")), bonds: [["a0", "a1", 1]] }), "params.atoms")
    refuses(custom({ atoms: [atom("fe", "Fe"), atom("na", "Na")], bonds: times(25, () => ["fe", "na", 1]) }), "params.bonds")
    refuses(custom({ atoms: "x", bonds: {} }), "params.atoms", "params.bonds")
    refuses(custom({ atoms: [], bonds: [["o", "h1", 1]] }), "params.atoms")
  })
})

describe("Figure : listes énormes", () => {
  // La cohérence n'y est pas contrôlée : seule la borne sort, sans coût quadratique.
  it("seules les bornes sortent, vite", () => {
    const half = (n: number, known: string) => (n < 2_500 ? "x" : known)
    const started = performance.now()
    const atoms = times(50_000, (n) => atom(`a${n}`, "Fe"))
    expect(paths(custom({ atoms, bonds: times(50_000, () => ["a0", "a1", 1]) }))).toEqual(["params.atoms", "params.bonds"])
    const chain = { nodes: times(5_000, (n) => ({ id: `n${n}`, label: "n" })), edges: times(4_999, (n) => edge(`n${n}`, `n${n + 1}`)) }
    refuses(diagram({ layout: "tree", legend: [], ...chain }), "params.nodes", "params.edges")
    refuses(map({ areas: times(5_000, (n) => ({ id: half(n, "savanna"), category: 1 })), places: [], routes: [] }), "params.areas")
    const labels = times(5_000, (n) => ({ part: half(n, "aorta") }))
    refuses(plate({ labels, highlight: times(5_000, (n) => half(n, "aorta")) }), "params.highlight", "params.labels")
    refuses(raw({ params: { points: times(5_000, () => ({ id: "P", x: 0, y: 0 })) } }), "params.points")
    expect(performance.now() - started).toBeLessThan(1_000)
  })

  it("une liste pile à sa borne garde ses contrôles de cohérence", () => {
    const points = times(12, (n) => ({ id: `P${n % 11}`, x: 0, y: 0 }))
    refuses(raw({ params: { points } }), "params.points[11].id")
  })
})

it("fromRaw construit la figure", () => {
  const { key, kind, controls } = Figure.fromRaw(raw())
  expect([key, kind, controls.length]).toEqual(["triangle-thales", "geometry", 0])
})

function paths(figure: unknown): string[] {
  return Figure.errorsFor(figure).map(([path]) => path)
}
