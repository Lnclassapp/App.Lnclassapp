import { FigureCatalogs } from "./figure-catalogs.ts"
import { type FigureKind, type FigureKindName, FigureKinds, type FigureParam, type Range } from "./figure-kinds.ts"
import { charLength, type Hash, isHash, strip, toArray } from "./ruby-text.ts"

export type FigureViolation = readonly [path: string, reason: "figure_invalid", params: { readonly param: string }]
type List = readonly unknown[]

/** Une figure paramétrée d'une leçon (clé, sorte, description, paramètres bornés, 0 à 4 curseurs) et ses règles de forme (ADR-0116, ADR-0117). */
export class Figure {
  static readonly REASON = "figure_invalid"

  readonly key: string
  readonly kind: string
  readonly description: string
  readonly params: Hash
  readonly controls: readonly unknown[]

  constructor(input: { key: string; kind: string; description: string; params: Hash; controls: readonly unknown[] }) {
    this.key = input.key
    this.kind = input.kind
    this.description = input.description
    this.params = input.params
    this.controls = input.controls
  }

  /** raw : une figure déjà validée par errorsFor. */
  static fromRaw(raw: Hash): Figure {
    const { key, kind, description, params, controls } = raw
    return new Figure({
      key: String(key),
      kind: String(kind),
      description: String(description),
      params: isHash(params) ? params : {},
      controls: toArray(controls),
    })
  }

  /** Vide si la figure est valide. Ne lève jamais, quelle que soit la forme reçue. */
  static errorsFor(raw: unknown): FigureViolation[] {
    if (!isHash(raw)) return [violation("$", "$")]

    const { key, description } = raw
    const kind = FigureKinds.find(raw.kind)
    const errors: FigureViolation[] = []
    if (typeof key !== "string" || !FigureKinds.KEY_PATTERN.test(key)) errors.push(violation("key", "key"))
    if (typeof description !== "string" || !covers(FigureKinds.DESCRIPTION_LENGTH, charLength(description)))
      errors.push(violation("description", "description"))
    return uniq([
      ...errors,
      ...(kind ? paramsErrors(kind, raw.params) : [violation("kind", "kind")]),
      ...(kind ? requiredErrors(kind, raw.params) : []),
      ...controlsErrors(raw.controls, raw),
    ])
  }
}

const violation = (path: string, param: string): FigureViolation => [path, Figure.REASON, { param }]
/** Une violation dans params : le paramètre nommé est le chemin sans « params. ». */
const inParams = (param: string): FigureViolation => violation(`params.${param}`, param)
const uniq = (errors: readonly FigureViolation[]): FigureViolation[] => [
  ...new Map(errors.map((error) => [`${error[0]}\n${error[2].param}`, error])).values(),
]

const covers = ([min, max]: Range, value: number): boolean => value >= min && value <= max
const isNumber = (value: unknown): value is number => typeof value === "number"
const isInteger = (value: unknown): value is number => Number.isInteger(value)
const isText = (value: unknown): value is string => typeof value === "string" && strip(value) !== ""
const isWithin = (value: unknown, span: Range): value is number => isNumber(value) && covers(span, value)
const isCategory = (value: unknown, legend: number): boolean => isInteger(value) && covers([1, legend], value)
const listOf = (params: Hash, name: string): List => {
  const value = params[name]
  return Array.isArray(value) ? value : []
}
/** Les erreurs de chaque élément ; un élément qui n'est pas un objet est refusé en entier. */
const eachHash = (list: List, name: string, errorsOf: (item: Hash, path: string, index: number) => FigureViolation[]): FigureViolation[] =>
  list.flatMap((item, index) => {
    const path = `${name}[${index}]`
    return isHash(item) ? errorsOf(item, path, index) : [inParams(path)]
  })
const refuse = (refused: boolean, param: string): FigureViolation[] => (refused ? [inParams(param)] : [])

const paramsErrors = (kind: FigureKind, params: unknown): FigureViolation[] => {
  if (!isHash(params)) return [violation("params", "params")]

  return Object.entries(params).flatMap(([name, value]) => {
    const spec = kind.params.get(name)
    return spec ? paramErrors(kind, name, spec, value) : [inParams(name)]
  })
}

/** Ce que le navigateur exige pour dessiner : paramètres obligatoires, puis cohérence entre eux. */
const requiredErrors = (kind: FigureKind, params: unknown): FigureViolation[] => {
  if (!isHash(params)) return []

  const missing = kind
    .required(params)
    .filter((name) => !isFilled(params[name]) && !(name === EMPTY_LIST_OK && Array.isArray(params[name])))
  if (missing.length > 0) return missing.map(inParams)
  return isOversized(kind, params) ? [] : COHERENCE[kind.name](params)
}

/** Une liste au-delà de sa borne est déjà refusée : la cohérence n'est pas contrôlée (aucun coût quadratique sur une liste énorme). */
const isOversized = (kind: FigureKind, params: Hash): boolean =>
  [...kind.params].some(([name, spec]) => spec.type === "list" && listOf(params, name).length > spec.max)

/** Obligatoire, mais peut être une liste vide : un atome seul n'a aucune liaison. */
const EMPTY_LIST_OK = "bonds"

/** Comme Array#any? : une liste qui ne porte que nil ou false est vide. */
const isFilled = (value: unknown): boolean => (Array.isArray(value) ? value.some((item) => item != null && item !== false) : value != null)

const geometryErrors = (params: Hash): FigureViolation[] => {
  const seen = new Set<unknown>()
  return eachHash(listOf(params, "points"), "points", (point, path) => {
    const id = point.id
    const bad = typeof id !== "string" || id === "" || seen.has(id)
    seen.add(id)
    return [...refuse(bad, `${path}.id`), ...["x", "y"].flatMap((axis) => refuse(!isNumber(point[axis]), `${path}.${axis}`))]
  })
}

const isOrdered = (params: Hash, low: string, high: string): boolean => {
  const [from, to] = [params[low], params[high]]
  return !isNumber(from) || !isNumber(to) || to > from
}

const coordinatePlaneErrors = (params: Hash): FigureViolation[] => [
  ...refuse(!isOrdered(params, "xmin", "xmax"), "xmax"),
  ...refuse(!isOrdered(params, "ymin", "ymax"), "ymax"),
]

const numberLineErrors = (params: Hash): FigureViolation[] => {
  const { min, max, step } = params
  if (!isNumber(min) || !isNumber(max)) return []
  return max > min ? refuse(hasTooManyTicks(min, max, step), "step") : [inParams("max")]
}

/** Plus de MAX_TICKS graduations entre deux bouts (sans division entière : 0..401 au pas 2 en fait 201). */
const hasTooManyTicks = (low: number, high: number, step: unknown): boolean =>
  isNumber(step) && step > 0 && high - low > FigureKinds.MAX_TICKS * step

const statChartErrors = (params: Hash): FigureViolation[] => {
  const series = listOf(params, "series")
  const errors = series.flatMap((value, index) => refuse(!(isNumber(value) && value >= 0), `series[${index}]`))
  const total = series.filter(isNumber).reduce((sum, value) => sum + value, 0)
  return errors.length === 0 && Array.isArray(params.series) && params.chart === "pie" && total <= 0 ? [inParams("series")] : errors
}

/** end > start, au plus 200 graduations ; événements et périodes dans [start, end]. */
const timelineErrors = (params: Hash): FigureViolation[] => {
  const { start, end, step } = params
  if (!isNumber(start) || !isNumber(end)) return []

  const span: Range = [start, end]
  return [
    ...refuse(!(end > start), "end"),
    ...refuse(end > start && hasTooManyTicks(start, end, step), "step"),
    ...eachHash(listOf(params, "events"), "events", (event, path) => [
      ...refuse(!isWithin(event.at, span), `${path}.at`),
      ...refuse(!isText(event.label), `${path}.label`),
    ]),
    ...eachHash(listOf(params, "periods"), "periods", ({ from, to, label }, path) => [
      ...refuse(!isWithin(from, span), `${path}.from`),
      ...refuse(!(isWithin(to, span) && (!isWithin(from, span) || to > from)), `${path}.to`),
      ...refuse(!isText(label), `${path}.label`),
    ]),
  ]
}

/** Identifiants du fond, catégories de la légende ; rien à contrôler si le fond est inconnu (déjà refusé). */
const mapErrors = (params: Hash): FigureViolation[] => {
  const base = params.base
  if (typeof base !== "string" || !FigureCatalogs.MAP_BASES.has(base)) return []

  const legend = listOf(params, "legend").length
  const areas = listOf(params, "areas")
  const places = FigureCatalogs.places(base)
  return [
    ...legendErrors(params),
    ...refuse(isFilled(areas) && legend === 0, "legend"),
    ...areaErrors(areas, FigureCatalogs.areas(base), legend),
    ...eachHash(listOf(params, "places"), "places", (place, path) => [
      ...refuse(!isIn(places, place.id), `${path}.id`),
      ...labelErrors(place, path),
    ]),
    ...linkErrors(listOf(params, "routes"), "routes", new Set(places)),
  ]
}

const isIn = (known: readonly string[], value: unknown): boolean => typeof value === "string" && known.includes(value)

const areaErrors = (areas: List, known: readonly string[], legend: number): FigureViolation[] => {
  const seen = new Set<unknown>()
  return eachHash(areas, "areas", ({ id, category }, path) => {
    const repeated = seen.has(id)
    seen.add(id)
    return [
      ...refuse(repeated || !isIn(known, id), `${path}.id`),
      ...refuse(legend !== 0 && !isCategory(category, legend), `${path}.category`),
    ]
  })
}

/** Chaque entrée de la légende est un texte non vide. */
const legendErrors = (params: Hash): FigureViolation[] =>
  listOf(params, "legend").flatMap((entry, index) => refuse(!isText(entry), `legend[${index}]`))

/** Routes d'une carte et arêtes d'un schéma : deux bouts connus et différents. */
const linkErrors = (links: List, name: string, known: ReadonlySet<unknown>): FigureViolation[] =>
  eachHash(links, name, (link, path) => {
    const ends = ["from", "to"].flatMap((end) => refuse(!known.has(link[end]), `${path}.${end}`))
    const loop = ends.length === 0 && link.from === link.to
    return [...ends, ...refuse(loop, `${path}.to`), ...labelErrors(link, path)]
  })

/** Un libellé facultatif : absent, ou un texte (la longueur est bornée par paramErrors). */
const labelErrors = (item: Hash, path: string): FigureViolation[] => refuse(item.label != null && !isText(item.label), `${path}.label`)

/** Une partie au plus une fois dans labels, et une fois dans highlight ; rien à contrôler si la planche est inconnue. */
const plateErrors = (params: Hash): FigureViolation[] => {
  const plate = params.plate
  if (typeof plate !== "string" || !FigureCatalogs.PLATES.has(plate)) return []

  const known = FigureCatalogs.parts(plate)
  const highlight = listOf(params, "highlight")
  const firsts = firstIndexes(highlight, (part) => part)
  return [
    ...labelPartErrors(listOf(params, "labels"), known),
    ...highlight.flatMap((part, index) => refuse(!isIn(known, part) || firsts.get(part) !== index, `highlight[${index}]`)),
  ]
}

/** La première apparition de chaque valeur ; une valeur absente est ignorée. */
const firstIndexes = (list: List, keyOf: (item: unknown) => unknown): Map<unknown, number> => {
  const firsts = new Map<unknown, number>()
  list.forEach((item, index) => {
    const value = keyOf(item)
    if (value != null && !firsts.has(value)) firsts.set(value, index)
  })
  return firsts
}

const LABEL_KEYS = ["part", "text"]

const labelPartErrors = (labels: List, known: readonly string[]): FigureViolation[] => {
  const firsts = firstIndexes(labels, (label) => (isHash(label) ? label.part : null))
  return eachHash(labels, "labels", (label, path, index) => {
    if (Object.keys(label).some((key) => !LABEL_KEYS.includes(key))) return [inParams(path)]
    return [
      ...refuse(!isIn(known, label.part) || firsts.get(label.part) !== index, `${path}.part`),
      ...refuse(label.text != null && !isText(label.text), `${path}.text`),
    ]
  })
}

/** Nœuds uniques, arêtes entre nœuds existants ; tree : une racine, un parent par nœud, pas de cycle ; cycle : 3 nœuds au moins. */
const diagramErrors = (params: Hash): FigureViolation[] => {
  const nodes = listOf(params, "nodes")
  const edges = listOf(params, "edges")
  const legend = listOf(params, "legend").length
  const firsts = firstIndexes(nodes, (node) => (isHash(node) ? node.id : null))
  const errors = [
    ...legendErrors(params),
    // Un doublon est refusé, sa première apparition gardée.
    ...eachHash(nodes, "nodes", ({ id, label, category }, path, index) => [
      ...refuse(!isText(id) || firsts.get(id) !== index, `${path}.id`),
      ...refuse(!isText(label), `${path}.label`),
      ...refuse(category != null && !isCategory(category, legend), `${path}.category`),
    ]),
    ...linkErrors(edges, "edges", new Set([...firsts.keys()].filter(isText))),
    ...refuse(params.layout === "cycle" && nodes.length < 3, "nodes"),
  ]
  return errors.length === 0 && params.layout === "tree" ? treeErrors(nodes.filter(isHash), edges.filter(isHash)) : errors
}

/** Le premier parent d'un nœud gagne, l'arête en trop est refusée ; puis une seule racine et un chemin vers elle depuis chaque nœud. */
const treeErrors = (nodes: readonly Hash[], edges: readonly Hash[]): FigureViolation[] => {
  const ids = nodes.map((node) => node.id)
  const parents = new Map<unknown, unknown>()
  const errors = edges.flatMap(({ from, to }, index) => {
    const extra = parents.has(to)
    if (!extra) parents.set(to, from)
    return refuse(extra, `edges[${index}].to`)
  })
  if (errors.length > 0) return errors

  return refuse(ids.filter((id) => !parents.has(id)).length !== 1 || !areRooted(ids, parents), "edges")
}

/** Remonter de parent en parent atteint-il une racine depuis chaque nœud ? Un nœud déjà reconnu arrête la remontée : chacun n'est parcouru qu'une fois. */
const areRooted = (ids: List, parents: ReadonlyMap<unknown, unknown>): boolean => {
  const rooted = new Set<unknown>()
  return ids.every((id) => {
    const path = new Set<unknown>()
    for (let current = id; current !== undefined && !rooted.has(current); current = parents.get(current)) {
      if (path.has(current)) return false
      path.add(current)
    }
    for (const node of path) rooted.add(node)
    return true
  })
}

const OPTICS_LENS_KEYS = ["focal", "object_distance", "object_height", "lens"]
const MOLECULE_ALKANE_KEYS = ["carbons", "display"]
const MOLECULE_CUSTOM_KEYS = ["atoms", "bonds"]

/** La correction n'existe qu'en mode œil. */
const opticsErrors = (params: Hash): FigureViolation[] =>
  params.mode === "eye" ? foreignErrors(params, OPTICS_LENS_KEYS) : refuse(params.correction != null, "correction")

/** Les clés d'un autre mode n'ont aucun effet : on les refuse plutôt que de les laisser traîner. */
const foreignErrors = (params: Hash, keys: readonly string[]): FigureViolation[] =>
  keys.filter((key) => Object.hasOwn(params, key)).map(inParams)

/** Un alcane a un nombre entier de carbones ; un dessin libre, des atomes uniques sur la grille et des liaisons valides. */
const moleculeErrors = (params: Hash): FigureViolation[] => {
  if (params.mode === "alkane") return [...refuse(!isInteger(params.carbons), "carbons"), ...foreignErrors(params, MOLECULE_CUSTOM_KEYS)]
  if (params.mode !== "custom") return []

  const atoms = listOf(params, "atoms")
  const bonds = listOf(params, "bonds")
  const firsts = new Map<unknown, number>()
  atoms.forEach((atom, index) => {
    if (isHash(atom) && !firsts.has(atom.id ?? null)) firsts.set(atom.id ?? null, index)
  })
  const seen = new Set<string>()
  const errors = [
    ...eachHash(atoms, "atoms", (atom, path, index) => [
      ...refuse(!isText(atom.id) || firsts.get(atom.id) !== index, `${path}.id`),
      ...refuse(!isIn(FigureKinds.MOLECULE_ELEMENTS, atom.element), `${path}.element`),
      ...["x", "y"].flatMap((axis) => {
        const at = atom[axis]
        return refuse(!(isInteger(at) && covers(FigureKinds.MOLECULE_GRID, at)), `${path}.${axis}`)
      }),
    ]),
    ...bonds.flatMap((bond, index) => bondErrors(bond, `bonds[${index}]`, firsts, seen)),
  ]
  return [...errors, ...(errors.length === 0 ? valenceErrors(atoms, bonds) : []), ...foreignErrors(params, MOLECULE_ALKANE_KEYS)]
}

/** seen : les paires d'atomes déjà reliées, dans un sens ou dans l'autre ; une seconde liaison entre les mêmes atomes est refusée. */
const bondErrors = (bond: unknown, path: string, atoms: ReadonlyMap<unknown, number>, seen: Set<string>): FigureViolation[] => {
  if (!Array.isArray(bond) || bond.length !== 3) return [inParams(path)]

  const [a, b, order]: readonly unknown[] = bond
  const errors = [a, b].flatMap((atom, end) => refuse(!atoms.has(atom), `${path}[${end}]`))
  if (errors.length === 0) {
    const pair = JSON.stringify([atoms.get(a) ?? 0, atoms.get(b) ?? 0].sort((x, y) => x - y))
    if (a === b) errors.push(inParams(`${path}[1]`))
    else if (seen.has(pair)) errors.push(inParams(path))
    else seen.add(pair)
  }
  return [...errors, ...refuse(!(isInteger(order) && covers(FigureKinds.BOND_ORDERS, order)), `${path}[2]`)]
}

/** La somme des ordres des liaisons d'un atome ne dépasse pas sa valence. Les atomes et les liaisons sont déjà valides. */
const valenceErrors = (atoms: List, bonds: List): FigureViolation[] => {
  const used = new Map<unknown, number>()
  for (const [a, b, order] of bonds.filter(Array.isArray)) for (const end of [a, b]) used.set(end, (used.get(end) ?? 0) + Number(order))
  return eachHash(atoms, "atoms", (atom, path) => {
    const max = FigureKinds.MOLECULE_VALENCE.get(atom.element)
    return refuse(max !== undefined && (used.get(atom.id) ?? 0) > max, path)
  })
}

const COHERENCE: Readonly<Record<FigureKindName, (params: Hash) => FigureViolation[]>> = {
  geometry: geometryErrors,
  coordinate_plane: coordinatePlaneErrors,
  number_line: numberLineErrors,
  stat_chart: statChartErrors,
  solid: () => [],
  timeline: timelineErrors,
  map: mapErrors,
  diagram: diagramErrors,
  plate: plateErrors,
  optics: opticsErrors,
  molecule: moleculeErrors,
}

const paramErrors = (kind: FigureKind, name: string, spec: FigureParam, value: unknown): FigureViolation[] => {
  if (spec.type === "number") return refuse(!isWithin(value, spec.range), name)
  if (spec.type === "enum") return refuse(!isIn(spec.values, value), name)
  if (!Array.isArray(value) || value.length > spec.max) return [inParams(name)]
  return value.flatMap((item, index) => itemErrors(kind.itemRange, `${name}[${index}]`, item))
}

const itemErrors = (range: Range, param: string, item: unknown): FigureViolation[] => {
  if (Array.isArray(item)) {
    if (item.length > FigureKinds.ITEM_ARRAY_MAX) return [inParams(param)]
    return item.flatMap((value, index) => refuse(!isScalar(range, value), `${param}[${index}]`))
  }
  if (isHash(item)) return Object.entries(item).flatMap(([name, value]) => refuse(!isScalar(range, value), `${param}.${name}`))
  // Un booléen n'a de sens que dans un objet ou un tableau.
  return refuse(typeof item === "boolean" || !isScalar(range, item), param)
}

const isScalar = (range: Range, value: unknown): boolean => {
  if (isNumber(value)) return covers(range, value)
  return typeof value === "string" ? charLength(value) <= FigureKinds.TEXT_MAX : typeof value === "boolean"
}

const controlsErrors = (controls: unknown, raw: Hash): FigureViolation[] => {
  if (controls == null) return []
  if (!Array.isArray(controls) || controls.length > FigureKinds.CONTROLS_MAX) return [violation("controls", "controls")]
  return controls.flatMap((control, index) => controlErrors(control, `controls[${index}]`, raw))
}

const controlErrors = (control: unknown, path: string, raw: Hash): FigureViolation[] => {
  if (!isHash(control)) return [violation(path, path)]

  const { param, min, max, step, label } = control
  const range = adjustedRange(raw, param)
  // Le curseur du nombre de carbones n'a que des valeurs entières.
  const isAllowed = (value: unknown): value is number => isNumber(value) && (param !== "carbons" || isInteger(value))
  const isBound = (value: unknown): value is number =>
    isAllowed(value) && covers([-FigureKinds.CONTROL_BOUND, FigureKinds.CONTROL_BOUND], value) && (range === null || covers(range, value))
  const stepFits = isAllowed(step) && step > 0 && (!isNumber(min) || !isNumber(max) || max <= min || step <= max - min)

  const bad = {
    param: typeof param !== "string" || !FigureKinds.PARAM_PATTERN.test(param) || !isAdjustable(raw, param),
    min: !isBound(min),
    max: !isBound(max) || (isNumber(min) && !(max > min)),
    step: !stepFits,
    label: typeof label !== "string" || !covers([1, FigureKinds.LABEL_MAX], charLength(label)),
  }
  const errors = Object.entries(bad).flatMap(([name, refused]) => (refused ? [violation(`${path}.${name}`, `${path}.${name}`)] : []))
  return errors.length === 0 && isNumber(min) && isNumber(max) ? timelineControlErrors(param, [min, max], path, raw) : errors
}

/** Frise : aux extrêmes du curseur, end reste après start et les graduations restent au plus MAX_TICKS. */
const timelineControlErrors = (param: unknown, [min, max]: Range, path: string, raw: Hash): FigureViolation[] => {
  const params = raw.params
  if (raw.kind !== "timeline" || !isHash(params)) return []
  const { start, end, step } = params
  if (!isNumber(start) || !isNumber(end)) return []

  const refuseBound = (refused: boolean, bound: "min" | "max") => (refused ? [violation(`${path}.${bound}`, `${path}.${bound}`)] : [])
  if (param === "start") return max < end ? refuseBound(hasTooManyTicks(min, end, step), "min") : refuseBound(true, "max")
  return min > start ? refuseBound(hasTooManyTicks(start, max, step), "max") : refuseBound(true, "min")
}

/** La clé est déclarée réglable par la sorte et présente dans params avec une valeur numérique. */
const isAdjustable = (raw: Hash, name: string): boolean => {
  const kind = FigureKinds.find(raw.kind)
  const params = raw.params
  return !kind || !isHash(params) || (kind.adjustable.includes(name) && isNumber(params[name]))
}

/** Un curseur ne peut pas sortir de ce que la sorte accepte pour le paramètre réglé. */
const adjustedRange = (raw: Hash, name: unknown): Range | null => {
  const spec = typeof name === "string" ? FigureKinds.find(raw.kind)?.params.get(name) : undefined
  return spec?.type === "number" ? spec.range : null
}
