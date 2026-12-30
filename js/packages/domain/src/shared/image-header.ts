export type ImageFormat = "jpeg" | "png" | "webp"
export type ImageFacts = { readonly format: ImageFormat; readonly width: number; readonly height: number; readonly metadata: boolean }

/**
 * Une partie du fichier : segment JPEG, chunk PNG ou WebP. at : son premier octet (remplissage compris) ; size : sa longueur
 * totale ; data : le premier octet après le marqueur, ou après l'en-tête du chunk.
 */
type Part<Type extends number | string> = { readonly type: Type; readonly at: number; readonly size: number; readonly data: number }
type Size = readonly [width: number, height: number]
type Reading = { readonly facts: ImageFacts; readonly start: number; readonly kept: readonly Uint8Array[] }

const viewOf = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
const ascii = (bytes: Uint8Array, at: number, length: number): string => String.fromCharCode(...bytes.subarray(at, at + length))
const latin1 = (text: string): Uint8Array => Uint8Array.from(text, (character) => character.charCodeAt(0))
const same = (one: Uint8Array, other: Uint8Array): boolean =>
  one.length === other.length && (one.byteOffset === other.byteOffset || one.every((byte, index) => byte === other[index]))

function concat(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const joined = new Uint8Array(parts.reduce((total, part) => total + part.length, 0))
  let at = 0
  for (const part of parts) {
    joined.set(part, at)
    at += part.length
  }
  return joined
}

/**
 * Lit une image JPEG, PNG ou WebP entière sans bibliothèque et retire ses métadonnées. Fail closed : un fichier n'est une image
 * que si tout son flux est bien formé (le JPEG jusqu'à son premier EOI, le PNG jusqu'à IEND avec des CRC justes, le WebP dans sa
 * longueur RIFF) et si chaque partie gardée a exactement la forme de sa norme. Sinon read rend null : aucune partie du fichier
 * ne peut échapper à la lecture, donc au retrait des métadonnées.
 */
export const ImageHeader = {
  read: (bytes: Uint8Array | null): ImageFacts | null => (bytes === null ? null : (analyze(bytes)?.facts ?? null)),

  /**
   * Les seules parties de la liste blanche, dans leur forme standard. Un fichier que read refuse est rendu tel quel : il n'est
   * jamais stocké, et ses parties mal formées ne sont jamais réécrites.
   */
  strip(bytes: Uint8Array): Uint8Array {
    const reading = analyze(bytes)
    if (reading === null) return bytes

    const stripped = concat([bytes.subarray(0, reading.start), ...reading.kept])
    // Le conteneur RIFF annonce sa longueur : elle est recalculée.
    if (reading.facts.format === "webp") viewOf(stripped).setUint32(4, stripped.length - 8, true)
    return stripped
  },

  formatOf(bytes: Uint8Array): ImageFormat | null {
    if (ascii(bytes, 0, 2) === "\xff\xd8") return "jpeg"
    if (ascii(bytes, 0, 8) === "\x89PNG\r\n\x1a\n") return "png"
    return ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP" ? "webp" : null
  },
}

/** Une seule lecture sert à read et à strip. */
function analyze(bytes: Uint8Array): Reading | null {
  switch (ImageHeader.formatOf(bytes)) {
    case "jpeg":
      return jpeg(bytes)
    case "png":
      return png(bytes)
    case "webp":
      return webp(bytes)
    default:
      return null
  }
}

/** kept : ce qui reste d'une partie, ses octets, sa forme standard, ou null. Une partie retirée ou réécrite signale des métadonnées. */
function result<Type extends number | string>(
  bytes: Uint8Array,
  format: ImageFormat,
  [width, height]: Size,
  parts: readonly Part<Type>[],
  keep: (part: Part<Type>) => Uint8Array | null,
): Reading | null {
  if (width <= 0 || height <= 0) return null
  let metadata = false
  const kept: Uint8Array[] = []
  for (const part of parts) {
    const left = keep(part)
    if (left !== null) kept.push(left)
    if (left === null || !same(left, bytes.subarray(part.at, part.at + part.size))) metadata = true
  }
  return { facts: { format, width, height, metadata }, start: parts[0]?.at ?? 0, kept }
}

// ---- JPEG

const SCAN = 0xda
const END = 0xd9
const DQT = 0xdb
const DHT = 0xc4
const DAC = 0xcc
const DRI = 0xdd
const JFIF = 0xe0
const ADOBE = 0xee
/** Ce qui suit le premier EOI (Motion Photo, image MPF, carte de gain d'un téléphone) : lu comme une partie retirée. */
const TRAILER = -1
/** Segments d'image SOF0 à SOF15, sauf DHT (C4), JPG (C8) et DAC (CC) : hauteur puis largeur. */
const isFrame = (marker: number): boolean => marker >= 0xc0 && marker <= 0xcf && marker !== DHT && marker !== 0xc8 && marker !== DAC
/**
 * Hors d'un scan : 0x00, TEM, RSTn ou un second SOI ne sont pas des marqueurs de segment. DNL (0xDC) aussi : il ne sert qu'à une
 * hauteur nulle dans le SOF, qui est refusée ; accepté, il porterait deux octets libres.
 */
const isUnexpected = (marker: number): boolean => marker <= 0x01 || (marker >= 0xd0 && marker <= 0xd8) || marker === 0xdc
/**
 * Plafonds : une photo compte une vingtaine de segments et une dizaine de scans ; un fichier fait de centaines de milliers de
 * parties vides est refusé avant d'être lu en entier.
 */
const MAX_SEGMENTS = 256
const MAX_SCANS = 64
/** SOF9 à SOF15 : les seuls où une table DAC sert. */
const isArithmetic = (frame: number): boolean => frame >= 0xc9
const PROGRESSIVE: readonly number[] = [0xc2, 0xc6, 0xca, 0xce]
/** Sans perte (SOF3, 7, 11, 15) : aucun appareil photo n'en écrit ; refusé. */
const LOSSLESS: readonly number[] = [0xc3, 0xc7, 0xcb, 0xcf]
/**
 * Liste blanche : seuls les segments qui dessinent l'image restent. Tout le reste part, quels que soient son nom ou sa signature,
 * un profil ICC aussi : son contenu est libre, il a transporté un secret dans une contre-épreuve.
 */
const isDrawing = (marker: number): boolean => isFrame(marker) || [DHT, DAC, DQT, DRI, SCAN, END].includes(marker)
/** JFIF 1.01, sans unité, rapport 1:1, sans vignette ; Adobe version 100, drapeaux nuls, puis la transformée d'origine. */
const JFIF_SEGMENT = latin1("\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00")
const ADOBE_PREFIX = latin1("\xff\xee\x00\x0eAdobe\x00\x64\x00\x00\x00\x00")

type Segment = Part<number>
/** Composante déclarée par le SOF → sa table de quantification. */
type Components = ReadonlyMap<number, number>

const payloadOf = (bytes: Uint8Array, data: number): Uint8Array => bytes.subarray(data + 2, data + viewOf(bytes).getUint16(data))

/** Un seul SOF, avant le premier scan, donne la taille. */
function jpeg(bytes: Uint8Array): Reading | null {
  const parts = jpegParts(bytes)
  if (parts === null) return null

  const frames = parts.filter((part) => isFrame(part.type))
  const frame = frames[0]
  const scan = parts.findIndex((part) => part.type === SCAN)
  if (frame === undefined || frames.length !== 1 || scan < 0 || parts.indexOf(frame) > scan || LOSSLESS.includes(frame.type)) return null
  if (!isAdobeSound(bytes, parts) || !isFrameSound(bytes, parts, frame)) return null

  const view = viewOf(bytes)
  const size: Size = [view.getUint16(frame.data + 5), view.getUint16(frame.data + 3)]
  return result(bytes, "jpeg", size, parts, (part) => jpegKept(bytes, part))
}

/** Sans les octets de remplissage : le segment commence à son marqueur. Ce qui suit EOI n'est pas dans la liste. */
function jpegKept(bytes: Uint8Array, part: Segment): Uint8Array | null {
  const segment = bytes.subarray(part.data - 2, part.at + part.size)
  if (part.type === JFIF) return ascii(segment, 4, 5) === "JFIF\0" ? JFIF_SEGMENT : null
  if (part.type === ADOBE) {
    return ascii(segment, 4, 5) === "Adobe" && segment.length === 16 ? concat([ADOBE_PREFIX, segment.subarray(15)]) : null
  }
  return isDrawing(part.type) ? segment : null
}

/** Un seul segment Adobe ; gardé (longueur standard), sa transformée vaut 0 (aucune), 1 (YCbCr) ou 2 (YCCK). */
function isAdobeSound(bytes: Uint8Array, parts: readonly Segment[]): boolean {
  const adobe = parts.filter((part) => part.type === ADOBE && ascii(bytes, part.data + 2, 5) === "Adobe")
  return adobe.length <= 1 && adobe.every(({ data }) => viewOf(bytes).getUint16(data) !== 14 || (bytes[data + 13] ?? 255) <= 2)
}

/** Précision 8 bits seulement : un JPEG 12 ou 16 bits n'est affiché par aucun navigateur. */
function isFrameSound(bytes: Uint8Array, parts: readonly Segment[], frame: Segment): boolean {
  const [precision, , , , , count = 0, ...specs] = payloadOf(bytes, frame.data)
  if (precision !== 8) return false
  const components: Components = new Map(
    Array.from({ length: count }, (_, index) => [specs[3 * index] ?? 0, specs[3 * index + 2] ?? 0] as const),
  )
  return isSequentialSound(bytes, parts, frame, components) && isCoherent(bytes, parts, frame, components)
}

/** Les composantes d'un scan et leur octet de tables, puis Ss, Se et Ah/Al. */
function scanOf(bytes: Uint8Array, scan: Segment) {
  const [count = 0, ...rest] = payloadOf(bytes, scan.data)
  const selectors = Array.from({ length: count }, (_, index) => ({ component: rest[2 * index] ?? 0, tables: rest[2 * index + 1] ?? 0 }))
  const [start = 0, stop = 0, approximation = 0] = rest.slice(2 * count)
  return { selectors, start, stop, approximation }
}

/**
 * Un JPEG séquentiel (non progressif) code chaque composante dans exactement un scan : un scan de plus ne transporterait que des
 * données entropiques libres.
 */
function isSequentialSound(bytes: Uint8Array, parts: readonly Segment[], frame: Segment, components: Components): boolean {
  if (PROGRESSIVE.includes(frame.type)) return true
  const coded = parts
    .filter((part) => part.type === SCAN)
    .flatMap((scan) => scanOf(bytes, scan).selectors.map(({ component }) => component))
  return coded.length === components.size && [...components.keys()].every((component) => coded.includes(component))
}

/**
 * Chaque table définie (DQT, DHT, DAC) et chaque intervalle DRI sert avant d'être redéfini : DQT aux composantes du SOF, DHT ou
 * DAC (selon le codage) et DRI au scan qui suit. Une table jamais utilisée, ou redéfinie sans avoir servi, ne transporterait que
 * des octets libres. Un JPEG progressif redéfinit ses tables DHT entre deux scans : chaque définition sert au scan suivant.
 */
function isCoherent(bytes: Uint8Array, parts: readonly Segment[], frame: Segment, components: Components): boolean {
  const coding = isArithmetic(frame.type) ? "arithmetic" : "huffman"
  const progressive = PROGRESSIVE.includes(frame.type)
  const pending = new Set<string>()
  for (const part of parts) {
    const defined = definitions(bytes, part, progressive)
    const used = uses(bytes, part, components, coding)
    if (defined === null || used === null) return false

    for (const key of defined) {
      if (pending.has(key)) return false
      pending.add(key)
    }
    for (const key of used) pending.delete(key)
  }
  return pending.size === 0
}

function definitions(bytes: Uint8Array, part: Segment, progressive: boolean): string[] | null {
  switch (part.type) {
    case DQT:
      return tableSpecs(part.type, payloadOf(bytes, part.data))?.map((spec) => `quantization ${spec & 0x0f}`) ?? null
    case DHT:
      return tableSpecs(part.type, payloadOf(bytes, part.data), progressive)?.map((spec) => `huffman ${spec >> 4} ${spec & 0x0f}`) ?? null
    case DAC:
      return conditioning(payloadOf(bytes, part.data))
    case DRI:
      return ["restart"]
    default:
      return []
  }
}

/** DAC : des paires (classe et numéro, valeur) ; classe 0 (DC) : bornes L ≤ U ; classe 1 (AC) : Kx de 1 à 63. */
function conditioning(payload: Uint8Array): string[] | null {
  const keys: string[] = []
  for (let at = 0; at < payload.length; at += 2) {
    const [spec = 0, value = 0] = payload.subarray(at, at + 2)
    const [kind, table] = [spec >> 4, spec & 0x0f]
    const bounded = kind === 1 ? value >= 1 && value <= 63 : (value & 0x0f) <= value >> 4
    if (kind > 1 || table > 3 || !bounded) return null
    keys.push(`arithmetic ${kind} ${table}`)
  }
  return keys
}

/**
 * Composantes d'un scan : 1 à 4, toutes déclarées par le SOF. Table DC servie par un premier passage DC (Ss = 0, Ah = 0), table AC
 * dès que Se > 0.
 */
function uses(bytes: Uint8Array, part: Segment, components: Components, coding: string): string[] | null {
  if (isFrame(part.type)) return [...components.values()].map((table) => `quantization ${table}`)
  if (part.type !== SCAN) return []

  const { selectors, start, stop, approximation } = scanOf(bytes, part)
  if (selectors.length < 1 || selectors.length > 4 || !selectors.every(({ component }) => components.has(component))) return null
  const tables = selectors.flatMap(({ tables }) => [
    ...(start === 0 && approximation >> 4 === 0 ? [`${coding} 0 ${tables >> 4}`] : []),
    ...(stop > 0 ? [`${coding} 1 ${tables & 0x0f}`] : []),
  ])
  return [...tables, "restart"]
}

/**
 * Tout le fichier, segment par segment, scans compris, jusqu'au premier EOI. Octets de remplissage 0xFF acceptés avant un marqueur
 * (T.81 § B.1.1.2) ; tout autre octet hors segment, ou un segment gardé plus long que ses champs, rend le fichier illisible.
 */
function jpegParts(bytes: Uint8Array): Segment[] | null {
  const parts: Segment[] = []
  let segments = 0
  let scans = 0
  let at = 2
  while (bytes[at] === 0xff) {
    let markerAt = at + 1
    while (bytes[markerAt] === 0xff) markerAt++
    const marker = bytes[markerAt]
    if (marker === undefined || isUnexpected(marker)) return null

    const data = markerAt + 1
    const stop = segmentEnd(bytes, marker, data)
    if (stop === null || !isExact(bytes, marker, data)) return null

    parts.push({ type: marker, at, size: stop - at, data })
    if (marker === SCAN) scans++
    else segments++
    if (segments > MAX_SEGMENTS || scans > MAX_SCANS) return null
    if (marker === END) {
      if (stop < bytes.length) parts.push({ type: TRAILER, at: stop, size: bytes.length - stop, data: stop })
      return parts
    }
    at = stop
  }
  return null
}

/**
 * Fin du segment : EOI n'a pas de longueur ; un scan continue par ses données entropiques jusqu'au prochain marqueur (0xFF suivi
 * d'autre chose que 0x00, bourrage, ou RSTn, remise à zéro) ; sans marqueur, illisible.
 */
function segmentEnd(bytes: Uint8Array, marker: number, data: number): number | null {
  if (marker === END) return data
  if (data + 2 > bytes.length) return null
  const length = viewOf(bytes).getUint16(data)
  if (length < 2 || data + length > bytes.length) return null
  if (marker !== SCAN) return data + length

  for (let at = bytes.indexOf(0xff, data + length); at >= 0; at = bytes.indexOf(0xff, at + 1)) {
    const next = bytes[at + 1]
    if (next === undefined) return null
    if (next !== 0x00 && (next < 0xd0 || next > 0xd7)) return at
  }
  return null
}

/**
 * Longueur exacte des segments gardés (T.81 § B.2) : aucun octet libre derrière leurs champs. SOF : 3 octets par composante ;
 * SOS : 2 ; DRI : une valeur ; DAC : 2 octets par table ; DQT et DHT : tables successives.
 */
function isExact(bytes: Uint8Array, marker: number, data: number): boolean {
  if (marker === END) return true
  const payload = payloadOf(bytes, data)
  if (isFrame(marker)) return payload.length === 6 + 3 * (payload[5] ?? 0)
  switch (marker) {
    case SCAN:
      return payload.length === 4 + 2 * (payload[0] ?? 0)
    case DRI:
      return payload.length === 2
    case DAC:
      return payload.length > 0 && payload.length % 2 === 0
    case DQT:
    case DHT:
      return tableSpecs(marker, payload) !== null
    default:
      return true
  }
}

/**
 * DQT : précision, puis 64 valeurs d'un ou deux octets ; DHT : 16 effectifs, puis autant de codes. progressive : à la lecture des
 * segments, le SOF n'est pas encore connu, les EOBn sont admis ; isCoherent revérifie chaque table avec le vrai type de trame.
 */
function tableSpecs(marker: number, payload: Uint8Array, progressive = true): number[] | null {
  return tables(payload, (kind, at) => (marker === DQT ? 1 + 64 * (kind + 1) : huffmanSize(payload, kind, at, progressive)))
}

/**
 * Une table de Huffman réalisable (T.81 Annexe K) : 1 à 256 codes ; à chaque longueur, le code canonique suivant tient dans cette
 * longueur sans être le code tout à 1 (comme libjpeg) ; symboles distincts, valides pour la classe.
 */
function huffmanSize(payload: Uint8Array, kind: number, at: number, progressive: boolean): number | null {
  const counts = [...payload.subarray(at, at + 16)]
  const total = counts.reduce((sum, count) => sum + count, 0)
  if (counts.length !== 16 || total < 1 || total > 256) return null
  const symbols = new Set(payload.subarray(at + 16, at + 16 + total))
  if (symbols.size !== total || !isPrefixCode(counts)) return null
  return [...symbols].every((symbol) => isSymbol(kind, symbol, progressive)) ? 17 + total : null
}

function isPrefixCode(counts: readonly number[]): boolean {
  let code = 0
  return counts.every((count, index) => {
    const next = code + count
    code = next * 2
    return next < 2 ** (index + 1)
  })
}

/** DC : catégories 0 à 11 ; AC : EOB (0x00), ZRL (0xF0) ou une paire course/taille de taille 1 à 10 ; en progressif, aussi EOBn. */
function isSymbol(kind: number, symbol: number, progressive: boolean): boolean {
  if (kind === 0) return symbol <= 11
  const size = symbol & 0x0f
  return size === 0 ? symbol === 0x00 || symbol === 0xf0 || progressive : size <= 10
}

/**
 * Chaque table : classe ou précision 0 ou 1, numéro 0 à 3, puis la longueur que rend sizeOf ; la dernière finit exactement le
 * segment. Rend l'octet d'en-tête de chaque table, ou null.
 */
function tables(payload: Uint8Array, sizeOf: (kind: number, at: number) => number | null): number[] | null {
  const specs: number[] = []
  let at = 0
  while (at < payload.length) {
    const spec = payload[at] ?? 0
    const size = spec >> 4 <= 1 && (spec & 0x0f) <= 3 ? sizeOf(spec >> 4, at + 1) : null
    if (size === null) return null
    specs.push(spec)
    at += size
  }
  return specs.length > 0 && at === payload.length ? specs : null
}

// ---- PNG et WebP : des chunks successifs

type Chunk = Part<string>

/** Parties successives jusqu'à la fin exacte du fichier ; null dès qu'une partie est illisible. */
function chunks(bytes: Uint8Array, from: number, limit: number, readAt: (at: number) => Chunk | null): Chunk[] | null {
  const parts: Chunk[] = []
  for (let at = from; at < bytes.length; at += parts.at(-1)?.size ?? 0) {
    const part = readAt(at)
    if (part === null || parts.length >= limit) return null
    parts.push(part)
  }
  return parts
}

const countOf = (types: readonly string[], type: string): number => types.filter((one) => one === type).length

// ---- PNG

const PNG_MAX_CHUNKS = 4096
/** Profondeurs permises par type de couleur (PNG § 11.2.2). */
const PNG_DEPTHS: Readonly<Record<number, readonly number[]>> = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] }
const PNG_ONCE = ["IHDR", "PLTE", "tRNS", "gAMA", "cHRM", "sRGB", "IEND"]
/** Avant le premier IDAT (PNG § 5.6). */
const PNG_BEFORE_IMAGE = ["PLTE", "tRNS", "gAMA", "cHRM", "sRGB"]
/** Longueur fixe des chunks sans tableau. */
const PNG_LENGTHS = new Map([
  ["IEND", 0],
  ["gAMA", 4],
  ["cHRM", 32],
  ["sRGB", 1],
])
const PNG_PALETTE = 3
/** tRNS d'une image en gris (une valeur) ou en couleurs (trois) : des échantillons de 16 bits ; ailleurs, interdit. */
const PNG_TRANSPARENCY = new Map([
  [0, 2],
  [2, 6],
])

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let crc = index
  for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1
  return crc
})

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) crc = (crc >>> 8) ^ (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0)
  return (crc ^ 0xffffffff) >>> 0
}

function png(bytes: Uint8Array): Reading | null {
  const parts = pngParts(bytes)
  const header = parts?.[0]
  if (!parts || !header) return null
  const view = viewOf(bytes)
  return result(bytes, "png", [view.getUint32(header.data), view.getUint32(header.data + 4)], parts, (part) =>
    isPngKept(bytes, part) ? bytes.subarray(part.at, part.at + part.size) : null,
  )
}

/**
 * Liste blanche. cHRM part (ses 32 octets sont libres et inutiles sans profil) ; PLTE seulement en mode indexé (en couleurs, c'est
 * une palette suggérée) ; gAMA seulement dans une plage plausible (gamma de 0,01 à 10). Le type de couleur est l'octet 25 du
 * fichier (IHDR vient en premier, déjà vérifié).
 */
function isPngKept(bytes: Uint8Array, part: Chunk): boolean {
  if (part.type === "PLTE") return bytes[25] === PNG_PALETTE
  if (part.type === "gAMA") {
    const gamma = viewOf(bytes).getUint32(part.data)
    return gamma >= 1_000 && gamma <= 1_000_000
  }
  return ["IHDR", "IDAT", "IEND", "tRNS", "sRGB"].includes(part.type)
}

/** Chunks PNG (longueur, type, données, CRC) : IHDR d'abord, IDAT au moins, IEND à la toute fin, une seule fois. */
function pngParts(bytes: Uint8Array): Chunk[] | null {
  const view = viewOf(bytes)
  const parts = chunks(bytes, 8, PNG_MAX_CHUNKS, (at) => {
    if (at + 12 > bytes.length) return null
    const length = view.getUint32(at)
    const type = ascii(bytes, at + 4, 4)
    if (!/^[A-Za-z]{4}$/.test(type) || at + 12 + length > bytes.length) return null
    if (view.getUint32(at + 8 + length) !== crc32(bytes.subarray(at + 4, at + 8 + length))) return null
    return { type, at, size: 12 + length, data: at + 8 }
  })
  const header = parts?.[0]
  if (!parts || header?.type !== "IHDR" || header.size !== 25 || parts.at(-1)?.type !== "IEND") return null
  return isPngExact(bytes, parts, header) ? parts : null
}

/**
 * IHDR selon la norme (profondeur permise, compression et filtre 0, entrelacement 0 ou 1) ; chunks uniques ; chaque chunk gardé à
 * sa longueur exacte.
 */
function isPngExact(bytes: Uint8Array, parts: readonly Chunk[], header: Chunk): boolean {
  const [depth = 0, color = 0, compression = 0, filter = 0, interlace = 0] = bytes.subarray(header.data + 8, header.data + 13)
  const types = parts.map((part) => part.type)
  const palette = parts.find((part) => part.type === "PLTE")
  const entries = palette ? Math.floor((palette.size - 12) / 3) : 0
  return (
    (PNG_DEPTHS[color]?.includes(depth) ?? false) &&
    (compression | filter) === 0 &&
    interlace <= 1 &&
    PNG_ONCE.every((type) => countOf(types, type) <= 1) &&
    // Palette exigée en mode indexé, interdite en gris, permise en couleurs.
    (color === PNG_PALETTE ? palette !== undefined : color === 2 || color === 6 || palette === undefined) &&
    isPngOrdered(types) &&
    parts.every((part) => isPngChunk(bytes, part, color, depth, entries))
  )
}

/** IDAT au moins une fois, consécutifs ; PLTE, tRNS, gAMA, cHRM, sRGB avant eux ; tRNS après PLTE. */
function isPngOrdered(types: readonly string[]): boolean {
  const first = types.indexOf("IDAT")
  if (first < 0 || !types.slice(first, types.lastIndexOf("IDAT") + 1).every((type) => type === "IDAT")) return false
  const transparency = types.indexOf("tRNS")
  return PNG_BEFORE_IMAGE.every((type) => types.indexOf(type) < first) && (transparency < 0 || transparency > types.indexOf("PLTE"))
}

/**
 * PLTE : des triplets, pas plus que la profondeur n'en adresse ; tRNS : selon le type ; sRGB : une intention de 0 à 3 ; IEND, gAMA,
 * cHRM : leur longueur fixe.
 */
function isPngChunk(bytes: Uint8Array, part: Chunk, color: number, depth: number, entries: number): boolean {
  const data = bytes.subarray(part.data, part.at + part.size - 4)
  switch (part.type) {
    case "PLTE":
      return data.length % 3 === 0 && entries >= 1 && entries <= (color === PNG_PALETTE ? 2 ** depth : 256)
    case "tRNS":
      return isPngTransparency(data, color, depth, entries)
    case "sRGB":
      return data.length === 1 && (data[0] ?? 255) <= 3
    default:
      return (PNG_LENGTHS.get(part.type) ?? data.length) === data.length
  }
}

/** Indexé : une opacité par entrée de la palette au plus ; gris ou couleurs : des échantillons dans la profondeur. */
function isPngTransparency(data: Uint8Array, color: number, depth: number, entries: number): boolean {
  if (color === PNG_PALETTE) return data.length >= 1 && data.length <= entries
  if (data.length !== PNG_TRANSPARENCY.get(color)) return false
  const view = viewOf(data)
  for (let at = 0; at < data.length; at += 2) if (view.getUint16(at) >= 2 ** depth) return false
  return true
}

// ---- WebP

const WEBP_MAX_CHUNKS = 64
const WEBP_IMAGES = ["VP8 ", "VP8L"]
/**
 * Seul le drapeau de transparence de l'en-tête étendu VP8X reste : ni ICC, ni Exif, ni XMP, ni animation ; ses trois octets
 * réservés sont remis à zéro.
 */
const WEBP_ALPHA_FLAG = 0x10
/** En-tête ALPH : bits réservés (7-6), pré-traitement 2 ou 3 (bit 5) et compression 2 ou 3 (bit 1) interdits. */
const WEBP_ALPHA_FORBIDDEN = 0xe2

/**
 * Une seule image (VP8 ou VP8L) : une animation n'est pas une photo. Elle donne la taille ; l'en-tête étendu, s'il existe, vient en
 * premier, une seule fois, et annonce la même taille.
 */
function webp(bytes: Uint8Array): Reading | null {
  const parts = webpParts(bytes)
  const images = parts?.filter((part) => WEBP_IMAGES.includes(part.type)) ?? []
  const image = images[0]
  if (!parts || !image || images.length !== 1) return null
  const types = parts.map((part) => part.type)
  if (!isWebpLayout(types, image.type)) return null

  const size = webpSize(bytes, image)
  if (size === null || !isWebpExtension(bytes, parts, size)) return null
  return result(bytes, "webp", size, parts, (part) => webpKept(bytes, part))
}

function webpKept(bytes: Uint8Array, part: Chunk): Uint8Array | null {
  const raw = bytes.subarray(part.at, part.at + part.size)
  if (part.type === "VP8X") {
    return concat([raw.subarray(0, 8), Uint8Array.of((raw[8] ?? 0) & WEBP_ALPHA_FLAG, 0, 0, 0), raw.subarray(12, 18)])
  }
  return part.type === "ALPH" || WEBP_IMAGES.includes(part.type) ? raw : null
}

/** VP8X seulement en premier ; ALPH au plus une fois, dans un fichier étendu, avant une image avec perte. */
function isWebpLayout(types: readonly string[], image: string): boolean {
  const alpha = types.indexOf("ALPH")
  const extended = types[0] === "VP8X"
  if (countOf(types, "VP8X") !== (extended ? 1 : 0) || countOf(types, "ALPH") > 1) return false
  return alpha < 0 || (extended && alpha < types.indexOf(image) && image === "VP8 ")
}

/** VP8X de 10 octets exactement, dont la taille est celle du bitstream ; ALPH bien formé. */
function isWebpExtension(bytes: Uint8Array, parts: readonly Chunk[], [width, height]: Size): boolean {
  const extended = parts.find((part) => part.type === "VP8X")
  if (extended) {
    if (viewOf(bytes).getUint32(extended.at + 4, true) !== 10) return false
    const canvas = webpSize(bytes, extended)
    if (canvas?.[0] !== width || canvas[1] !== height) return false
  }
  const alpha = parts.find((part) => part.type === "ALPH")
  return !alpha || isWebpAlpha(bytes, alpha, width * height)
}

/**
 * Compression 0 : un octet par pixel, rien de plus ; compression 1 : un flux VP8L sans en-tête, non vérifiable sans décodage
 * (limite documentée dans l'ADR-0060).
 */
function isWebpAlpha(bytes: Uint8Array, part: Chunk, pixels: number): boolean {
  const length = viewOf(bytes).getUint32(part.at + 4, true)
  const header = bytes[part.data] ?? 0
  return length > 0 && (header & WEBP_ALPHA_FORBIDDEN) === 0 && ((header & 1) !== 0 || length === 1 + pixels)
}

/**
 * Taille lue dans l'en-tête étendu (VP8X, déjà vérifié de 10 octets), sans perte (VP8L, version 0) ou avec perte (VP8 ), toujours
 * dans le chunk lui-même.
 */
function webpSize(bytes: Uint8Array, part: Chunk): Size | null {
  const payload = bytes.subarray(part.data, part.at + part.size)
  const view = viewOf(payload)
  if (part.type === "VP8 ") return vp8Size(payload, view)
  if (part.type === "VP8X") {
    return [view.getUint16(4, true) + (view.getUint8(6) << 16) + 1, view.getUint16(7, true) + (view.getUint8(9) << 16) + 1]
  }
  if (payload.length < 5 || payload[0] !== 0x2f) return null
  const bits = view.getUint32(1, true)
  return bits >>> 29 === 0 ? [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1] : null
}

/** Image clé seulement, dont la première partition tient dans le chunk. */
function vp8Size(payload: Uint8Array, view: DataView): Size | null {
  if (payload.length < 10) return null
  const tag = view.getUint16(0, true) | (view.getUint8(2) << 16)
  if ((tag & 1) !== 0 || 10 + (tag >> 5) > payload.length || ascii(payload, 3, 3) !== "\x9d\x01\x2a") return null
  return [view.getUint16(6, true) & 0x3fff, view.getUint16(8, true) & 0x3fff]
}

/** Chunks RIFF (type, longueur, données, octet de bourrage nul après une longueur impaire), exactement dans la longueur annoncée. */
function webpParts(bytes: Uint8Array): Chunk[] | null {
  const view = viewOf(bytes)
  if (view.getUint32(4, true) !== bytes.length - 8) return null
  return chunks(bytes, 12, WEBP_MAX_CHUNKS, (at) => {
    if (at + 8 > bytes.length) return null
    const length = view.getUint32(at + 4, true)
    const size = 8 + length + (length % 2)
    if (at + size > bytes.length || (length % 2 === 1 && bytes[at + size - 1] !== 0)) return null
    return { type: ascii(bytes, at, 4), at, size, data: at + 8 }
  })
}
