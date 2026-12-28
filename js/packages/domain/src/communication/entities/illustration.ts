/** Une forme telle que la base la garde : trois clés, toujours ; seul « g » a des enfants. */
export type Shape = {
  readonly name: string
  readonly attributes: Readonly<Record<string, string>>
  readonly children: readonly Shape[]
}

const SHAPE_KEYS = ["name", "attributes", "children"] as const
/** Les seuls attributs géométriques, chacun sur les éléments où il a un sens. Aucune couleur : le dessin prend celle du thème. */
const ATTRIBUTES: Readonly<Record<string, readonly string[]>> = {
  g: ["transform", "fill-rule"],
  path: ["d", "transform", "fill-rule"],
  rect: ["x", "y", "width", "height", "rx", "ry", "transform"],
  circle: ["cx", "cy", "r", "transform"],
  ellipse: ["cx", "cy", "rx", "ry", "transform"],
  line: ["x1", "y1", "x2", "y2", "transform"],
  polyline: ["points", "transform", "fill-rule"],
  polygon: ["points", "transform", "fill-rule"],
}

/** Un nombre SVG : signe, partie entière ou décimale, exposant. Borné en longueur par construction. */
const NUMBER = String.raw`[-+]?(?:\d{1,20}(?:\.\d{0,20})?|\.\d{1,20})(?:[eE][-+]?\d{1,3})?`
const SPACE = String.raw`[ \t\n\r]`
const SEPARATOR = `(?:${SPACE}*,${SPACE}*|${SPACE}+)`
/** Une fonction de transformation et ses 1 à 6 nombres. */
const TRANSFORM = String.raw`(?:matrix|translate|scale|rotate|skewX|skewY)${SPACE}*\(${SPACE}*${NUMBER}(?:${SEPARATOR}${NUMBER}){0,5}${SPACE}*\)`
const COORDINATE = new RegExp(`^${NUMBER}$`)
/** Quatre nombres, 200 caractères au plus. */
const VIEW_BOX = new RegExp(String.raw`^(?=[\s\S]{1,200}$)${SPACE}*${NUMBER}(?:${SEPARATOR}${NUMBER}){3}${SPACE}*$`)

/**
 * Attribut → expression stricte, ancrée au début et à la fin, bornée en longueur. Pour d et points, une classe de caractères :
 * aucun retour en arrière possible, et ni guillemet, ni chevron, ni parenthèse.
 */
const PATTERNS: Readonly<Record<string, RegExp>> = {
  d: /^[MmLlHhVvCcSsQqTtAaZz0-9eE.+\-, \t\n\r]{1,20000}$/,
  points: /^[0-9eE.+\-, \t\n\r]{1,20000}$/,
  transform: new RegExp(String.raw`^(?=[\s\S]{1,2000}$)${SPACE}*${TRANSFORM}(?:[ \t\n\r,]*${TRANSFORM}){0,15}${SPACE}*$`),
  "fill-rule": /^(?:nonzero|evenodd)$/,
  ...Object.fromEntries(["x", "y", "width", "height", "rx", "ry", "cx", "cy", "r", "x1", "y1", "x2", "y2"].map((key) => [key, COORDINATE])),
}

const isTable = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value)

/** Un dessin de l'équipe pour les annonces, gardé en formes reconstruites ; la liste blanche gèle leur format. */
export class Illustration {
  static readonly NAME_MAX = 30
  /** Illustrations encore proposées, au plus : la 51ᵉ attend qu'une autre soit retirée. */
  static readonly LIBRARY_CAP = 50
  /** Poids du fichier SVG envoyé, vérifié avant toute lecture. */
  static readonly MAX_BYTES = 50 * 1024
  /** Formes d'un dessin, tous niveaux confondus. */
  static readonly MAX_SHAPES = 500
  static readonly MAX_DEPTH = 8
  static readonly SHAPE_KEYS = SHAPE_KEYS
  static readonly ELEMENTS: readonly string[] = ["g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon"]
  static readonly ATTRIBUTES = ATTRIBUTES
  static readonly VIEW_BOX = VIEW_BOX
  static readonly PATTERNS = PATTERNS

  readonly id: number | null
  readonly publicId: string | null
  readonly name: string
  readonly viewBox: string
  readonly shapes: readonly Shape[]
  readonly createdById: number | null
  readonly retiredAt: Date | null

  constructor(fields: {
    id?: number | null
    publicId?: string | null
    name: string
    viewBox: string
    shapes: readonly Shape[]
    createdById: number | null
    retiredAt?: Date | null
  }) {
    this.id = fields.id ?? null
    this.publicId = fields.publicId ?? null
    this.name = fields.name
    this.viewBox = fields.viewBox
    this.shapes = fields.shapes
    this.createdById = fields.createdById
    this.retiredAt = fields.retiredAt ?? null
  }

  /** Retirée : hors du choix des auteurs, mais toujours rendue sur les annonces qui la portent. */
  get isRetired(): boolean {
    return this.retiredAt !== null
  }

  /**
   * Vraie si la forme et tous ses enfants respectent la liste blanche : élément permis, attributs permis pour cet élément,
   * valeurs conformes, enfants pour « g » seulement. depth : sa profondeur, 1 au premier niveau. Rien d'autre n'est toléré.
   */
  static isValidShape(shape: unknown, { depth }: { depth: number }): shape is Shape {
    if (!isTable(shape) || Object.keys(shape).length !== SHAPE_KEYS.length || !SHAPE_KEYS.every((key) => Object.hasOwn(shape, key)))
      return false
    if (!Number.isInteger(depth) || depth < 1 || depth > Illustration.MAX_DEPTH) return false

    const { name, attributes, children } = shape
    const allowed = typeof name === "string" && Object.hasOwn(ATTRIBUTES, name) ? ATTRIBUTES[name] : undefined
    if (!allowed || !isTable(attributes) || !Array.isArray(children)) return false
    if (!Object.entries(attributes).every(([key, value]) => allowed.includes(key) && Illustration.isValidValue(key, value))) return false
    if (name !== "g") return children.length === 0

    return children.every((child) => Illustration.isValidShape(child, { depth: depth + 1 }))
  }

  /** Une valeur d'attribut : une chaîne conforme à l'expression de son attribut. */
  static isValidValue(key: string, value: unknown): boolean {
    const pattern = Object.hasOwn(PATTERNS, key) ? PATTERNS[key] : undefined
    if (!pattern) throw new Error(`attribut inconnu : ${key}`)
    return typeof value === "string" && pattern.test(value)
  }
}
