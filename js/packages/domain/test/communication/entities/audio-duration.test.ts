import { describe, expect, test } from "vitest"
import { AudioDuration } from "../../../src/communication/entities/audio-duration.ts"
import { AudioHeader } from "../../../src/communication/entities/audio-header.ts"
import { fixture, latin1, uint32, zeros } from "../builders.ts"

const join = (...parts: Uint8Array[]) => Buffer.concat(parts)
const times = (count: number, bytes: Uint8Array) => join(...Array<Uint8Array>(count).fill(bytes))
const little = (...values: number[]) => join(...values.map((value) => uint32(value).reverse()))
const words = (...values: number[]) => join(...values.map(uint32))
const uint64 = (value: number) => words(0, value)

/** Une trame MPEG-2 couche III, 16 kHz, 32 kbit/s : 144 octets, 576 échantillons, 36 ms. */
type Options = { version?: number; layer?: number; bitrate?: number; rate?: number; padding?: number }
const header = ({ version = 2, layer = 3, bitrate = 4, rate = 2, padding = 0 }: Options = {}) =>
  uint32(((0x7ff << 21) | (version << 19) | ((4 - layer) << 17) | (1 << 16) | (bitrate << 12) | (rate << 10) | (padding << 9)) >>> 0)
const FRAME = join(header(), zeros(140))
const frames = (count: number) => times(count, FRAME)
const mp3 = (...parts: Uint8Array[]) => AudioDuration.secondsOf(join(...parts), { format: "mpeg" })
const mp4 = (...parts: Uint8Array[]) => AudioDuration.secondsOf(join(...parts), { format: "mp4" })
const syncsafe = (size: number) => Buffer.of((size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f)
const id3v1 = (size = 128) => join(latin1("TAG"), Buffer.alloc(size - 3, "a"))

test.each([
  ["duree-9s.mp3", 9],
  ["duree-11s.mp3", 11],
  ["duree-9s.m4a", 9],
  ["duree-11s.m4a", 11],
  ["trame.mp3", 1],
  ["remplissage.mp3", 1],
  ["marque-isom.m4a", 1],
  ["marque-3gp4.m4a", 1],
])("LA-2 — un vrai enregistrement est mesuré au délai d'encodeur près : %s, %d s", (name, expected) => {
  const recording = fixture(`audio/${name}`)
  const format = AudioHeader.formatOf(recording.subarray(0, 4096))
  const seconds = AudioDuration.secondsOf(recording, { format })
  expect(Math.abs((seconds ?? Number.NaN) - expected)).toBeLessThanOrEqual(0.2)
})

test("un format inconnu, ou aucun octet, n'est pas mesuré", () => {
  expect(AudioDuration.secondsOf(frames(3), { format: null })).toBeNull()
  expect(AudioDuration.secondsOf(null, { format: "mpeg" })).toBeNull()
  expect(AudioDuration.secondsOf(null, { format: "mp4" })).toBeNull()
})

describe("MP3", () => {
  const base = 0.036 * 3
  const ID3 = latin1("ID3\x04\x00\x00")

  test("les trames s'ajoutent une à une : 250 trames de 36 ms durent 9 s", () => {
    expect(mp3(frames(250))).toBeCloseTo(9, 4)
  })

  test.each(["Xing", "VBRI"])("M1 — un en-tête %s qui annonce 10 trames, devant 1000 vraies : il n'est pas cru", (tag) => {
    const lying = join(header(), zeros(32), latin1(tag), words(1, 10, 1440), zeros(92))
    expect(mp3(lying, frames(999))).toBeCloseTo(36, 4)
  })

  test("une étiquette ID3v2 est sautée par sa taille, plus 10 octets si elle a un pied", () => {
    const footer = join(latin1("ID3\x04\x00\x10"), syncsafe(5), latin1("xxxxx"), latin1("3DI\x04\x00\x10"), syncsafe(5))
    expect(mp3(ID3, syncsafe(300), zeros(300), frames(3))).toBeCloseTo(base, 4)
    expect(mp3(footer, frames(3))).toBeCloseTo(base, 4)
  })

  test("le remplissage nul devant la première trame est sauté", () => {
    expect(mp3(zeros(512), frames(2))).toBeCloseTo(0.036 * 2, 4)
  })

  test("les fins admises : la fin du fichier, des octets nuls, une étiquette ID3v1", () => {
    for (const end of [zeros(0), zeros(40), id3v1()]) expect(mp3(frames(3), end)).toBeCloseTo(base, 4)
  })

  test("une dernière trame coupée par la fin du fichier est comptée", () => {
    expect(mp3(frames(2), FRAME.subarray(0, 50))).toBeCloseTo(base, 4)
    expect(mp3(frames(2), header())).toBeCloseTo(base, 4)
  })

  /**
   * Étiquette APEv2 : éléments, pied de 32 octets (version, taille, nombre, drapeaux, réservé) ; l'en-tête optionnel a la même
   * forme (bits 31 et 29), et la taille l'exclut.
   */
  const HAS_HEADER = 2 ** 31
  const apePart = (size: number, flags: number) => join(latin1("APETAGEX"), little(2000, size, 1, flags, 0, 0))
  const ape = ({ withHeader = false, size = 52 } = {}) =>
    join(withHeader ? apePart(size, HAS_HEADER + 2 ** 29) : zeros(0), Buffer.alloc(20, "a"), apePart(size, withHeader ? HAS_HEADER : 0))
  const letters = (count: number) => Buffer.alloc(count, "a")
  const APE = latin1("APETAGEX")

  test.each([
    ["sans en-tête", ape()],
    ["avec en-tête", ape({ withHeader: true })],
  ])("une étiquette APEv2 %s va jusqu'à la fin, seule ou suivie d'une seule étiquette ID3v1", (_, tag) => {
    expect(mp3(frames(3), tag)).toBeCloseTo(base, 4)
    expect(mp3(frames(3), tag, id3v1())).toBeCloseTo(base, 4)
    for (const rest of [letters(1), id3v1(127), id3v1(129), frames(1000)]) expect(mp3(frames(3), tag, rest)).toBeNull()
  })

  test.each<[string, Uint8Array[]]>([
    ["M2 — des octets inconnus entre deux trames", [frames(2), Buffer.of(1, 2, 3), frames(2000)]],
    ["M2 — des nuls puis des octets inconnus", [frames(2), zeros(4), latin1("ab"), frames(2)]],
    ["ID3v2 coupée", [latin1("ID3\x04\x00")]],
    ["ID3v2 dont la taille a un bit 7", [ID3, Buffer.of(0, 0, 2, 0x80), frames(3)]],
    ["ID3v2 plus longue que le fichier", [ID3, syncsafe(5000), frames(3)]],
    ["du remplissage seul", [zeros(512)]],
    ["un fichier vide", []],
    ["une étiquette ID3v1 seule", [latin1("TAG"), zeros(125)]],
    ["une étiquette ID3v2 vide, seule", [ID3, syncsafe(0)]],
    ["un RIFF après les trames", [frames(3), latin1("RIFF"), zeros(40)]],
    ["des nuls puis un 0x01", [frames(3), zeros(4), Buffer.of(1)]],
    ["un 0xFF seul après les trames", [frames(3), Buffer.of(0xff)]],
    ["APEv2, taille du pied trop petite", [frames(3), ape({ size: 60 })]],
    ["APEv2, taille du pied trop grande", [frames(3), ape({ size: 90 })]],
    ["APEv2, taille de l'en-tête trop petite", [frames(3), ape({ withHeader: true, size: 60 })]],
    ["APEv2, taille de l'en-tête trop grande", [frames(3), ape({ withHeader: true, size: 90 })]],
    ["APEv2, un pied qui annonce un en-tête absent", [frames(3), apePart(32, HAS_HEADER)]],
    ["APEv2, 24 octets quelconques", [frames(3), APE, letters(24)]],
    ["APEv2, pied coupé", [frames(3), letters(40), APE, letters(24)]],
    ["APETAGEX + 2 octets", [frames(3), APE, Buffer.alloc(2, 1)]],
    ["APETAGEX + 5 octets", [frames(3), APE, Buffer.alloc(5, 1)]],
    ["APETAGEX + 7 octets", [frames(3), APE, Buffer.alloc(7, 1)]],
    ["M2 — TAG suivi de trames", [frames(3), latin1("TAG"), letters(125), frames(1000)]],
    ["M2 — APETAGEX suivi de trames", [frames(3), APE, letters(24), frames(1000)]],
    ["M2 — ID3v1 suivie de nuls", [frames(3), id3v1(), zeros(10)]],
    ["M5 — débit libre", [header({ bitrate: 0 }), zeros(400)]],
    ["M5 — débit réservé", [header({ bitrate: 15 }), zeros(400)]],
    ["M5 — version réservée", [header({ version: 1 }), zeros(400)]],
    ["M5 — fréquence réservée", [header({ rate: 3 }), zeros(400)]],
    ["M5 — couche réservée", [header({ layer: 4 }), zeros(400)]],
    ["M5 — une synchro sans rien d'autre", [Buffer.of(0xff, 0xe0, 0, 0)]],
  ])("illisible : %s", (_, parts) => {
    expect(mp3(...parts)).toBeNull()
  })

  test.each<[Options, number]>([
    [{ version: 3, layer: 1, bitrate: 1, rate: 1 }, 384 / 48_000],
    [{ version: 3, layer: 2, bitrate: 14, rate: 2 }, 1152 / 32_000],
    [{ version: 3, layer: 3, bitrate: 9, rate: 0 }, 1152 / 44_100],
    [{ version: 2, layer: 1, bitrate: 14, rate: 0 }, 384 / 22_050],
    [{ version: 2, layer: 2, bitrate: 3, rate: 1 }, 1152 / 24_000],
    [{ version: 2, layer: 3, bitrate: 1, rate: 2 }, 576 / 16_000],
    [{ version: 0, layer: 3, bitrate: 2, rate: 0 }, 576 / 11_025],
    [{ version: 0, layer: 3, bitrate: 2, rate: 1 }, 576 / 12_000],
    [{ version: 0, layer: 3, bitrate: 2, rate: 2 }, 576 / 8000],
  ])("chaque version et couche a sa table : %o", (options, seconds) => {
    expect(mp3(header(options))).toBeCloseTo(seconds, 6)
  })

  test("la longueur d'une trame suit sa couche, son débit, sa fréquence et son bit de remplissage", () => {
    // Couche III, 128 kbit/s, 44,1 kHz : 417 octets, 418 avec le bit ; couche I, 416 kbit/s, 48 kHz : 416 et 420.
    const l3 = { version: 3, layer: 3, bitrate: 9, rate: 0 }
    const l1 = { version: 3, layer: 1, bitrate: 13, rate: 1 }

    expect(mp3(header(l3), zeros(413), header({ ...l3, padding: 1 }), zeros(414), header(l3))).toBeCloseTo((1152 / 44_100) * 3, 6)
    expect(mp3(header(l3), zeros(412), header(l3))).toBeNull()
    expect(mp3(header(l1), zeros(412), header({ ...l1, padding: 1 }), zeros(416), header(l1))).toBeCloseTo((384 / 48_000) * 3, 6)
    expect(mp3(header({ ...l1, padding: 1 }), zeros(412), header(l1), Buffer.of(1))).toBeNull()
  })
})

describe("M4A", () => {
  const box = (type: string, ...payload: Uint8Array[]) => {
    const bytes = join(...payload)
    return join(uint32(bytes.length + 8), latin1(type), bytes)
  }
  type Times = { timescale: number; duration: number; version?: number }
  const headerBox = (type: string, { timescale, duration, version = 0 }: Times) =>
    version === 0
      ? box(type, words(0, 0, 0, timescale, duration))
      : box(type, uint32(1 << 24), zeros(16), uint32(timescale), uint64(duration))
  type Entry = [count: number, delta: number]
  const stts = (entries: Entry[], count = entries.length) => box("stts", words(0, count), words(...entries.flat()))
  /** stsz (taille par défaut, nombre) ou stz2 (champ de 16 bits, nombre) : le nombre d'échantillons de la piste. */
  const sizes = (samples: number, kind = "stsz") => box(kind, words(0, kind === "stsz" ? 0 : 16, samples))
  const track = (fields: Times & { entries: Entry[]; count?: number; samples?: number; sizeKind?: string }) => {
    const { entries, count, samples = entries.reduce((sum, [n]) => sum + n, 0), sizeKind } = fields
    return trak(headerBox("mdhd", fields), box("minf", box("stbl", stts(entries, count), sizes(samples, sizeKind))))
  }
  const trak = (...media: Uint8Array[]) => box("trak", box("mdia", ...media))
  const movie = (...children: Uint8Array[]) => box("moov", ...children)
  const file = (...boxes: Uint8Array[]) => mp4(box("ftyp", latin1("M4A \x00\x00\x02\x00")), ...boxes)
  const mvhd = (duration: number, version = 0) => headerBox("mvhd", { timescale: 1000, duration, version })

  test("la plus grande de mvhd, de chaque mdhd et de la somme de chaque stts sur l'échelle de sa piste", () => {
    const seven = { timescale: 100, duration: 700 }
    expect(file(movie(mvhd(5000)))).toBeCloseTo(5, 4)
    expect(file(movie(mvhd(5000, 1), track({ ...seven, version: 1, entries: [[10, 10]] })))).toBeCloseTo(7, 4)
    expect(file(movie(mvhd(5000), track({ ...seven, entries: [[90, 10]] })))).toBeCloseTo(9, 4)
    // biome-ignore format: une entrée par ligne n'apprend rien
    expect(file(movie(track({ ...seven, entries: [[40, 10], [50, 10]] })))).toBeCloseTo(9, 4)
  })

  test("M3 — un mvhd qui dit 1 s sur une piste de 60 s : la piste l'emporte", () => {
    expect(file(movie(mvhd(1000), track({ timescale: 1000, duration: 1000, entries: [[1000, 60]] })))).toBeCloseTo(60, 4)
    expect(file(movie(mvhd(1000), track({ timescale: 1000, duration: 60_000, entries: [[10, 10]] })))).toBeCloseTo(60, 4)
  })

  test("une boîte de taille 0 va jusqu'à la fin de son parent ; une taille de 1 se lit sur 64 bits", () => {
    const toEnd = join(uint32(0), latin1("mdat"), zeros(20))
    const wide = join(uint32(1), latin1("free"), uint64(20), zeros(4))
    expect(file(movie(mvhd(3000)), toEnd)).toBeCloseTo(3, 4)
    expect(file(wide, movie(mvhd(3000)))).toBeCloseTo(3, 4)
    expect(file(join(uint32(0), latin1("moov"), mvhd(4000)))).toBeCloseTo(4, 4)
  })

  const second = { timescale: 1000, duration: 1000 }
  const mdhd = headerBox("mdhd", { timescale: 1000, duration: 5000 })
  const stbl = box("stbl", stts([[600, 100]]), sizes(600))
  test.each<[string, Uint8Array[]]>([
    ["M4 — fragmenté : mvex dans moov", [movie(mvhd(1000), box("mvex", zeros(24)))]],
    ["M4 — fragmenté : moof", [movie(mvhd(1000)), box("moof", zeros(8))]],
    ["M5 — boîte de taille 2", [movie(mvhd(1000)), uint32(2), latin1("free"), zeros(8)]],
    ["M5 — boîte de taille 3", [movie(mvhd(1000)), uint32(3), latin1("free"), zeros(8)]],
    ["M5 — boîte de taille 7", [movie(mvhd(1000)), uint32(7), latin1("free"), zeros(8)]],
    ["M5 — boîte coupée dans son en-tête", [movie(mvhd(1000)), zeros(3)]],
    ["M5 — taille 64 bits coupée", [movie(mvhd(1000)), uint32(1), latin1("free"), zeros(2)]],
    ["M5 — taille 64 bits de 15", [movie(mvhd(1000)), uint32(1), latin1("free"), uint64(15)]],
    ["une boîte plus longue que le fichier", [movie(mvhd(1000)).subarray(0, 30)]],
    ["une boîte plus longue que son parent", [box("moov", uint32(400), latin1("mvhd"), zeros(24))]],
    ["pas de moov", [box("mdat", zeros(20))]],
    ["mvhd d'échelle nulle", [movie(headerBox("mvhd", { timescale: 0, duration: 1000 }))]],
    ["mdhd d'échelle nulle", [movie(trak(headerBox("mdhd", { timescale: 0, duration: 1000 }), box("minf")))]],
    ["mvhd trop court", [movie(box("mvhd", zeros(12)))]],
    ["mvhd de version 1 trop court", [movie(box("mvhd", Buffer.of(1, 0, 0, 0), zeros(20)))]],
    ["mvhd de version 2", [movie(box("mvhd", Buffer.of(2, 0, 0, 0), zeros(40)))]],
    ["M9 — trak sans mdhd", [movie(mvhd(5000), trak(box("minf", stbl)))]],
    ["M9 — stbl sous mdia, sans minf", [movie(mvhd(5000), trak(mdhd, stbl))]],
    ["M9 — sans stbl", [movie(mvhd(5000), trak(mdhd, box("minf")))]],
    ["M9 — sans stts", [movie(mvhd(5000), trak(mdhd, box("minf", box("stbl", sizes(600)))))]],
    ["M9 — tkhd seul", [movie(mvhd(5000), box("trak", box("tkhd", zeros(8))))]],
    ["M9 — une seconde trak, vide", [movie(mvhd(5000), track({ ...second, entries: [[10, 10]] }), box("trak"))]],
    ["M6 — un échantillon pour 500", [movie(track({ ...second, entries: [[1, 10]], samples: 500 }))]],
    ["M6 — 600 échantillons pour 500", [movie(track({ ...second, entries: [[600, 10]], samples: 500 }))]],
    ["M6 — un pour 500, stz2", [movie(track({ ...second, entries: [[1, 10]], samples: 500, sizeKind: "stz2" }))]],
    ["M6 — stts sans stsz", [movie(trak(headerBox("mdhd", second), box("minf", box("stbl", stts([[5, 10]])))))]],
    ["M6 — plus d'entrées annoncées que d'octets", [movie(track({ ...second, entries: [[5, 10]], count: 2 }))]],
    // biome-ignore format: une entrée par ligne n'apprend rien
    ["M6 — moins d'entrées annoncées que d'octets", [movie(track({ ...second, entries: [[5, 10], [5, 10]], count: 1 }))]],
    [
      "stsz coupée avant son nombre",
      [movie(trak(headerBox("mdhd", second), box("minf", box("stbl", stts([[5, 10]]), box("stsz", zeros(8))))))],
    ],
    ["stts sans son en-tête", [movie(trak(headerBox("mdhd", second), box("minf", box("stbl", box("stts", zeros(4)), sizes(10)))))]],
  ])("illisible : %s", (_, boxes) => {
    expect(file(...boxes)).toBeNull()
  })

  test("un fichier vide est illisible", () => {
    expect(mp4()).toBeNull()
  })

  test("M9 — la même piste, bien rangée, est mesurée : 60 s derrière 5 s déclarées", () => {
    expect(file(movie(mvhd(5000), trak(mdhd, box("minf", stbl))))).toBeCloseTo(60, 4)
  })

  test("M6 — les échantillons se comptent aussi dans une stz2", () => {
    // biome-ignore format: une entrée par ligne n'apprend rien
    const entries: Entry[] = [[5, 10], [5, 10]]
    expect(file(movie(track({ timescale: 1000, duration: 100, entries, sizeKind: "stz2" })))).toBeCloseTo(0.1, 4)
  })

  test("le premier mdhd d'une piste est son en-tête", () => {
    const [first, other] = [1500, 9000].map((duration) => headerBox("mdhd", { timescale: 1000, duration }))
    const double = trak(first ?? zeros(0), other ?? zeros(0), box("minf", box("stbl", stts([[10, 10]]), sizes(10))))
    expect(file(movie(mvhd(2000), double))).toBeCloseTo(2, 4)
  })

  test("M6 — une stts qui annonce 2³² entrées est bornée par les octets de sa boîte", () => {
    const started = performance.now()
    expect(file(movie(track({ ...second, entries: [[1000, 3]], count: 2 ** 32 - 1 })))).toBeNull()
    expect(performance.now() - started).toBeLessThan(1000)
  })
})
