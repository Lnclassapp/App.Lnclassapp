import type { AudioFormat } from "./audio-header.ts"

/** Le fichier ne se lit pas : seconds rend null, jamais une durée courte. */
class Unreadable extends Error {}

const viewOf = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
const ascii = (bytes: Uint8Array, at: number, length: number): string => String.fromCharCode(...bytes.subarray(at, at + length))

/**
 * Mesure la durée d'un MP3 ou d'un M4A dans ses octets. Un fichier téléversé est une entrée hostile : on ne croit aucune durée
 * déclarée (Xing, VBRI, mvhd seul). Parcours linéaire, borné par le poids du fichier (vérifié avant toute lecture).
 */
export const AudioDuration = {
  secondsOf(bytes: Uint8Array | null, { format }: { format: AudioFormat | null }): number | null {
    try {
      if (format === "mpeg") return mpegSeconds(bytes ?? new Uint8Array())
      return format === "mp4" ? mp4Seconds(bytes ?? new Uint8Array()) : null
    } catch (error) {
      if (error instanceof Unreadable) return null
      throw error
    }
  },
}

// ---- MPEG audio, couches I à III, versions 1, 2 et 2,5

const ID3V1_BYTES = 128
const APE_MARK = "APETAGEX"
const APE_PART_BYTES = 32
const LOW_RATES = [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
/** Famille de version (1 : MPEG-1, 2 : MPEG-2 et 2,5), puis couche → débits en kbit/s des index 1 à 14. */
const BITRATES: Readonly<Record<string, readonly number[]>> = {
  "1-1": [32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
  "1-2": [32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
  "1-3": [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  "2-1": [32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
  "2-2": LOW_RATES,
  "2-3": LOW_RATES,
}
/** Bits de version (3 : MPEG-1, 2 : MPEG-2, 0 : MPEG-2,5 ; 1, réservé, absent) → fréquences en Hz (la quatrième, réservée, absente). */
const SAMPLE_RATES: Readonly<Record<number, readonly number[]>> = {
  3: [44_100, 48_000, 32_000],
  2: [22_050, 24_000, 16_000],
  0: [11_025, 12_000, 8000],
}

type Frame = { readonly length: number; readonly seconds: number }

const firstNotNull = (bytes: Uint8Array, from: number): number => {
  let at = from
  while (at < bytes.length && bytes[at] === 0) at++
  return at
}

function mpegSeconds(bytes: Uint8Array): number | null {
  const view = viewOf(bytes)
  let pos = firstNotNull(bytes, afterId3v2(bytes))
  if (pos >= bytes.length) return null

  let total = 0
  for (let frames = 0; pos < bytes.length; frames++) {
    const frame = frameAt(view, pos)
    if (frame === null) return frames > 0 && isCleanEnd(bytes.subarray(pos)) ? total : null
    total += frame.seconds
    pos += frame.length
  }
  return total
}

/** Après l'étiquette ID3v2 : taille en 4 octets « syncsafe » (7 bits chacun), + 10 si elle a un pied. */
function afterId3v2(bytes: Uint8Array): number {
  if (ascii(bytes, 0, 3) !== "ID3") return 0
  const size = [...bytes.subarray(6, 10)]
  if (size.length < 4 || size.some((byte) => byte >= 0x80)) throw new Unreadable()
  const footer = ((bytes[5] ?? 0) & 0x10) !== 0 ? 10 : 0
  return 10 + size.reduce((sum, byte) => (sum << 7) | byte, 0) + footer
}

/** La trame qui commence à pos, ou null. Une trame tronquée par la fin du fichier compte. */
function frameAt(view: DataView, pos: number): Frame | null {
  if (pos + 4 > view.byteLength) return null
  const word = view.getUint32(pos)
  const version = (word >>> 19) & 0b11
  const layer = 4 - ((word >>> 17) & 0b11)
  const family = version === 3 ? 1 : 2
  const hertz = SAMPLE_RATES[version]?.[(word >>> 10) & 0b11]
  // Débit 0 (« libre ») et 15 (réservé), couche 4 (réservée) : hors des tables.
  const kilobits = BITRATES[`${family}-${layer}`]?.[((word >>> 12) & 0b1111) - 1]
  if (word >>> 21 !== 0x7ff || hertz === undefined || kilobits === undefined) return null

  const padding = (word >>> 9) & 1
  const bits = kilobits * 1000
  const samples = layer === 1 ? 384 : layer === 3 && family === 2 ? 576 : 1152
  const length = layer === 1 ? (Math.floor((12 * bits) / hertz) + padding) * 4 : Math.floor(((samples / 8) * bits) / hertz) + padding
  return { length, seconds: samples / hertz }
}

/** Ce qui suit la dernière trame : des octets nuls jusqu'au bout, ou [APEv2] puis [ID3v1], rien d'autre. */
function isCleanEnd(end: Uint8Array): boolean {
  if (firstNotNull(end, 0) === end.length) return true
  const id3v1 = end.length >= ID3V1_BYTES && ascii(end, end.length - ID3V1_BYTES, 3) === "TAG"
  const rest = id3v1 ? end.subarray(0, end.length - ID3V1_BYTES) : end
  return rest.length === 0 || isApeToEnd(rest)
}

/**
 * rest est exactement une étiquette APEv2 : avec en-tête (il ouvre rest) ou sans (le pied la ferme). La taille (petit-boutiste)
 * inclut le pied mais pas l'en-tête optionnel.
 */
function isApeToEnd(rest: Uint8Array): boolean {
  if (rest.length < APE_PART_BYTES) return false
  const view = viewOf(rest)
  if (ascii(rest, 0, 8) === APE_MARK) {
    const size = view.getUint32(12, true)
    return size >= APE_PART_BYTES && rest.length === APE_PART_BYTES + size
  }
  const footer = rest.length - APE_PART_BYTES
  const announcesHeader = view.getUint32(footer + 20, true) >>> 31 === 1
  return ascii(rest, footer, 8) === APE_MARK && !announcesHeader && view.getUint32(footer + 12, true) === rest.length
}

// ---- MP4 : les boîtes de premier niveau, puis moov → mvhd, trak/mdia/mdhd, trak/mdia/minf/stbl/stts

type Box = { readonly type: string; readonly from: number; readonly to: number }
type Span = Pick<Box, "from" | "to">

/** Le plus grand de mvhd, de chaque mdhd et de la somme de chaque stts (sur l'échelle de sa piste) ; null sans moov. */
function mp4Seconds(bytes: Uint8Array): number | null {
  const top = boxes(bytes, { from: 0, to: bytes.length })
  if (top.some((box) => box.type === "moof")) throw new Unreadable()
  const seconds = top.filter((box) => box.type === "moov").flatMap((movie) => movieSeconds(bytes, movie))
  return seconds.length === 0 ? null : seconds.reduce((longest, one) => Math.max(longest, one))
}

/** Chaque boîte avance d'au moins 8 octets ou rend le fichier illisible (taille < 8, au-delà du parent, en-tête coupé). */
function boxes(bytes: Uint8Array, { from, to }: Span): Box[] {
  const view = viewOf(bytes)
  const found: Box[] = []
  let pos = from
  while (pos < to) {
    if (to - pos < 8) throw new Unreadable()
    let size = view.getUint32(pos)
    let header = 8
    if (size === 1) {
      if (to - pos < 16) throw new Unreadable()
      size = Number(view.getBigUint64(pos + 8))
      header = 16
    } else if (size === 0) size = to - pos
    if (size < header || size > to - pos) throw new Unreadable()

    found.push({ type: ascii(bytes, pos + 4, 4), from: pos + header, to: pos + size })
    pos += size
  }
  return found
}

function movieSeconds(bytes: Uint8Array, movie: Span): number[] {
  return boxes(bytes, movie).flatMap((box) => {
    if (box.type === "mvex") throw new Unreadable()
    if (box.type === "trak") return trackSeconds(bytes, box)
    if (box.type !== "mvhd") return []
    const { timescale, duration } = headerOf(bytes, box)
    return [duration / timescale]
  })
}

/** Une piste sans mdhd ou sans mdia/minf/stbl/stts n'a qu'une durée déclarée, invérifiable : illisible. */
function trackSeconds(bytes: Uint8Array, track: Span): number[] {
  const mdhd = descend(bytes, track, ["mdia", "mdhd"])
  const stbl = descend(bytes, track, ["mdia", "minf", "stbl"])
  const stts = stbl && descend(bytes, stbl, ["stts"])
  if (!mdhd || !stbl || !stts) throw new Unreadable()

  const { timescale, duration } = headerOf(bytes, mdhd)
  return [duration / timescale, ticks(bytes, stts, sampleCount(bytes, stbl)) / timescale]
}

/** Le nombre d'échantillons de la piste : stsz ou stz2. Sans l'un des deux, la table stts n'est pas vérifiable : illisible. */
function sampleCount(bytes: Uint8Array, stbl: Span): number {
  const sizes = descend(bytes, stbl, ["stsz"]) ?? descend(bytes, stbl, ["stz2"])
  if (!sizes || sizes.to - sizes.from < 12) throw new Unreadable()
  return viewOf(bytes).getUint32(sizes.from + 8)
}

/** La première boîte qui a tout le chemin sous elle (type par type), ou null. */
function descend(bytes: Uint8Array, parent: Span, [type, ...path]: readonly string[]): Span | null {
  for (const box of boxes(bytes, parent)) {
    if (box.type !== type) continue
    const found = path.length === 0 ? box : descend(bytes, box, path)
    if (found) return found
  }
  return null
}

/** mvhd et mdhd : version et drapeaux (4), dates, échelle de temps, durée ; dates et durée en 64 bits si version 1. */
function headerOf(bytes: Uint8Array, { from, to }: Span): { timescale: number; duration: number } {
  const version = bytes[from]
  if (version !== 0 && version !== 1) throw new Unreadable()
  if (to - from < (version === 0 ? 20 : 32)) throw new Unreadable()

  const view = viewOf(bytes)
  const timescale = view.getUint32(from + (version === 0 ? 12 : 20))
  const duration = version === 0 ? view.getUint32(from + 16) : Number(view.getBigUint64(from + 24))
  if (timescale === 0) throw new Unreadable()
  return { timescale, duration }
}

/**
 * La somme (échantillons × durée) de la table stts. Le nombre d'entrées annoncé doit correspondre exactement aux octets de la
 * boîte, et les échantillons comptés doivent être ceux de la piste : sinon illisible.
 */
function ticks(bytes: Uint8Array, { from, to }: Span, expectedSamples: number): number {
  const view = viewOf(bytes)
  if (to - from < 8 || view.getUint32(from + 4) * 8 !== to - from - 8) throw new Unreadable()

  let samples = 0
  let sum = 0
  for (let at = from + 8; at < to; at += 8) {
    const count = view.getUint32(at)
    samples += count
    sum += count * view.getUint32(at + 4)
  }
  if (samples !== expectedSamples) throw new Unreadable()
  return sum
}
