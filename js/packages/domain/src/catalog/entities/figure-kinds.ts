import { FigureCatalogs } from "./figure-catalogs.ts"
import type { Hash } from "./ruby-text.ts"

export type Range = readonly [min: number, max: number]
/** list : objets ou tableaux de valeurs simples, nombres ou textes, max au plus ; number : dans range ; enum : l'une des values. */
export type FigureParam =
  | { readonly type: "list"; readonly max: number }
  | { readonly type: "number"; readonly range: Range }
  | { readonly type: "enum"; readonly values: readonly string[] }

export type FigureKindName =
  | "geometry"
  | "coordinate_plane"
  | "number_line"
  | "stat_chart"
  | "solid"
  | "timeline"
  | "map"
  | "diagram"
  | "plate"
  | "optics"
  | "molecule"

export type FigureKind = {
  readonly name: FigureKindName
  readonly params: ReadonlyMap<string, FigureParam>
  /** Bornes de tout nombre porté par un élément de liste (coordonnées, rayons, valeurs). */
  readonly itemRange: Range
  /** Clés numériques de premier niveau de params qu'un curseur (controls[].param) peut régler. */
  readonly adjustable: readonly string[]
  /** Les paramètres que le navigateur exige pour dessiner. */
  readonly required: (params: Hash) => readonly string[]
}

const list = (max: number): FigureParam => ({ type: "list", max })
const number = (min: number, max: number): FigureParam => ({ type: "number", range: [min, max] })
const oneOf = (...values: readonly string[]): FigureParam => ({ type: "enum", values })

// Un cône veut radius et height ; une pyramide, sa base puis ses dimensions.
const solidRequired = (params: Hash): readonly string[] => {
  if (params.shape === "cone") return ["radius", "height"]
  if (params.shape !== "pyramid") return ["shape"]
  if (params.base === "rectangular") return ["base", "width", "depth", "height"]
  return params.base === "square" || params.base === "triangular" ? ["base", "side", "height"] : ["base"]
}

const opticsRequired = (params: Hash): readonly string[] => {
  if (params.mode === "lens") return ["lens", "focal", "object_distance", "object_height"]
  return params.mode === "eye" ? ["defect"] : ["mode"]
}

const moleculeRequired = (params: Hash): readonly string[] => {
  if (params.mode === "alkane") return ["carbons", "display"]
  return params.mode === "custom" ? ["atoms", "bonds"] : ["mode"]
}

const MOLECULE_GRID: Range = [0, 12]

const kind = (
  name: FigureKindName,
  itemRange: Range,
  adjustable: readonly string[],
  required: FigureKind["required"],
  params: Readonly<Record<string, FigureParam>>,
): [string, FigureKind] => [name, { name, itemRange, adjustable, required, params: new Map(Object.entries(params)) }]

const ALL: ReadonlyMap<string, FigureKind> = new Map([
  kind("geometry", [-20, 20], [], () => ["points"], {
    points: list(12),
    segments: list(30),
    lines: list(12),
    circles: list(6),
    angles: list(12),
    labels: list(20),
    constraints: list(12),
  }),
  kind("coordinate_plane", [-50, 50], ["xmin", "xmax", "ymin", "ymax"], () => ["xmin", "xmax", "ymin", "ymax"], {
    xmin: number(-50, 50),
    xmax: number(-50, 50),
    ymin: number(-50, 50),
    ymax: number(-50, 50),
    points: list(12),
    vectors: list(8),
    lines: list(6),
    segments: list(12),
  }),
  kind("number_line", [-100, 100], ["min", "max", "step"], () => ["min", "max", "step"], {
    min: number(-100, 100),
    max: number(-100, 100),
    step: number(0.01, 50),
    points: list(12),
    intervals: list(6),
  }),
  kind("stat_chart", [-1_000_000, 1_000_000], [], () => ["chart", "series"], {
    chart: oneOf("bars", "histogram", "pie", "line"),
    series: list(20),
    labels: list(20),
  }),
  kind("solid", [0.5, 50], ["height", "side", "width", "depth", "radius"], solidRequired, {
    shape: oneOf("pyramid", "cone"),
    base: oneOf("square", "rectangular", "triangular"),
    height: number(0.5, 50),
    side: number(0.5, 50),
    width: number(0.5, 50),
    depth: number(0.5, 50),
    radius: number(0.5, 50),
  }),
  kind("timeline", [-3000, 2100], ["start", "end"], () => ["start", "end", "step"], {
    start: number(-3000, 2100),
    end: number(-3000, 2100),
    step: number(1, 500),
    unit: oneOf("year", "month", "day"),
    periods: list(8),
    events: list(16),
  }),
  kind("map", [1, 6], [], () => ["base"], {
    base: oneOf("cote_d_ivoire", "africa", "world"),
    areas: list(40),
    places: list(20),
    routes: list(10),
    legend: list(6),
  }),
  kind("diagram", [1, 4], [], () => ["layout", "nodes"], {
    layout: oneOf("flow", "tree", "cycle"),
    direction: oneOf("down", "right"),
    nodes: list(12),
    edges: list(16),
    legend: list(4),
  }),
  kind("plate", [0, 1], [], () => ["plate", "labels", "numbering"], {
    plate: oneOf(...FigureCatalogs.PLATES.keys()),
    labels: list(12),
    highlight: list(4),
    numbering: oneOf("names", "numbers"),
  }),
  kind("optics", [0.5, 60], ["focal", "object_distance", "object_height"], opticsRequired, {
    mode: oneOf("lens", "eye"),
    lens: oneOf("convergent", "divergent"),
    focal: number(0.5, 20),
    object_distance: number(0.5, 60),
    object_height: number(0.5, 10),
    defect: oneOf("none", "myopia", "hyperopia"),
    correction: oneOf("none", "convergent", "divergent"),
  }),
  kind("molecule", MOLECULE_GRID, ["carbons"], moleculeRequired, {
    mode: oneOf("alkane", "custom"),
    carbons: number(1, 10),
    display: oneOf("developed", "semi_developed", "raw"),
    atoms: list(20),
    bonds: list(24),
  }),
])

/** Liste fermée des onze sortes de figures d'une leçon et bornes de leurs paramètres (une sorte nouvelle = un amendement de l'ADR-0116). */
export const FigureKinds = {
  TEXT_MAX: 60,
  ITEM_ARRAY_MAX: 4,
  CONTROLS_MAX: 4,
  LABEL_MAX: 40,
  /** Bornes d'un curseur : couvre les années d'une frise (−3000..2100). */
  CONTROL_BOUND: 3_000,
  KEY_PATTERN: /^[a-z0-9][a-z0-9-]{0,39}$/,
  PARAM_PATTERN: /^[a-z][a-z0-9_]{0,29}$/,
  DESCRIPTION_LENGTH: [150, 600] as Range,
  MAX_PER_LESSON: 12,
  /** Graduations au plus entre deux bouts. */
  MAX_TICKS: 200,
  MOLECULE_ELEMENTS: ["C", "H", "O", "N", "Cl", "Fe", "Na"] as readonly string[],
  /** Fe et Na : non contrôlés. */
  MOLECULE_VALENCE: new Map([
    ["C", 4],
    ["H", 1],
    ["O", 2],
    ["N", 3],
    ["Cl", 1],
  ]) as ReadonlyMap<unknown, number>,
  MOLECULE_GRID,
  BOND_ORDERS: [1, 3] as Range,
  ALL,
  NAMES: [...ALL.keys()] as readonly string[],
  /** null pour une sorte inconnue. */
  find: (name: unknown): FigureKind | null => (typeof name === "string" ? (ALL.get(name) ?? null) : null),
  isKnown: (name: unknown): boolean => FigureKinds.find(name) !== null,
  fetch(name: string): FigureKind {
    const found = ALL.get(name)
    if (!found) throw new RangeError(`sorte de figure inconnue : ${name}`)
    return found
  },
}
