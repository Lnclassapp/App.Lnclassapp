import { crc32 } from "node:zlib"
import { describe, expect, test } from "vitest"
import { ImageHeader } from "../../src/shared/image-header.ts"
import { fixture, latin1 } from "../communication/builders.ts"

// Les fichiers se construisent en chaînes latin1 (un caractère, un octet), depuis des images de vrais encodeurs (Pillow, libwebp).
const photo = (name: string): string => fixture(`photos/${name}`).toString("latin1")
const read = (text: string) => ImageHeader.read(latin1(text))
const strip = (text: string): string => Buffer.from(ImageHeader.strip(latin1(text))).toString("latin1")
const size = (text: string) => {
  const facts = read(text)
  return facts && [facts.width, facts.height]
}
const char = (...codes: number[]): string => String.fromCharCode(...codes)
const word = (value: number): string => char(value >> 8, value & 0xff)
const uint32 = (value: number): string => char(value >>> 24, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff)
const uint32le = (value: number): string => [...uint32(value)].reverse().join("")
const zeros = (count: number): string => "\0".repeat(count)
const insertAt = (text: string, at: number, added: string): string => text.slice(0, at) + added + text.slice(at)
const setByte = (text: string, at: number, change: (byte: number) => number): string =>
  text.slice(0, at) + char(change(text.charCodeAt(at))) + text.slice(at + 1)

const JPEG = photo("photo.jpg")
const PNG = photo("photo.png")
const PALETTE = photo("photo_palette.png")
const GRAY = photo("photo_gray_trns.png")
const LOSSY = photo("photo_lossy.webp")
const LOSSLESS = photo("photo_lossless.webp")
const ALPHA = photo("photo_alpha.webp")

const pngChunk = (type: string, data = ""): string => uint32(data.length) + type + data + uint32(crc32(latin1(type + data)))
const pngInsert = (type: string, data: string, png = PNG): string => insertAt(png, 33, pngChunk(type, data))
const pngLength = (png: string, at: number): number => 12 + latin1(png).readUInt32BE(at)
const pngPart = (png: string, type: string): string => png.slice(png.indexOf(type) - 4).slice(0, pngLength(png, png.indexOf(type) - 4))
const pngReplace = (png: string, type: string, data: string): string => png.replace(pngPart(png, type), () => pngChunk(type, data))
/** Recalcule le CRC d'un IHDR modifié. */
const fixIhdr = (png: string): string => png.slice(0, 8) + pngChunk("IHDR", png.slice(16, 29)) + png.slice(33)

const riff = (body: string): string => `RIFF${uint32le(body.length + 4)}WEBP${body}`
const webpChunk = (type: string, data: string): string => type + uint32le(data.length) + data + zeros(data.length % 2)

const segment = (marker: number, payload: string): string => char(0xff, marker) + word(payload.length + 2) + payload
/** Réécrit la charge d'un segment JPEG, sa longueur recalculée ; prefix : ses premiers octets, pour en choisir un. */
function withSegment(jpeg: string, marker: number, change: (payload: string) => string, prefix = ""): string {
  let at = jpeg.indexOf(char(0xff, marker), 2)
  while (!jpeg.startsWith(prefix, at + 4)) at = jpeg.indexOf(char(0xff, marker), at + 1)
  const length = latin1(jpeg).readUInt16BE(at + 2)
  return jpeg.slice(0, at) + segment(marker, change(jpeg.slice(at + 4, at + 2 + length))) + jpeg.slice(at + 2 + length)
}
const withoutHuffman = (jpeg: string): string => jpeg.replace(/\xff\xc4..(?:.(?!\xff[\xc4\xda]))*./gs, "")

/** Ni lus, ni réécrits. */
function expectRefused(variants: Record<string, string>): void {
  for (const [label, text] of Object.entries(variants)) {
    expect(read(text), label).toBeNull()
    expect(strip(text) === text, label).toBe(true)
  }
}
/** Soit ce n'est pas une image, soit rien de caché n'y survit. */
function expectRefusedOrClean(variants: Record<string, string>): void {
  for (const [label, text] of Object.entries(variants)) {
    const facts = read(text)
    if (facts === null) continue
    const stripped = strip(text)
    expect(stripped.includes("SECRET"), label).toBe(false)
    expect(read(stripped), label).toEqual({ ...facts, metadata: false })
  }
}

describe("lire", () => {
  test.each([
    ["photo.jpg", "jpeg", false],
    ["photo_exif.jpg", "jpeg", true],
    ["photo.png", "png", false],
    ["photo_exif.png", "png", true],
    ["photo_lossy.webp", "webp", false],
    ["photo_lossless.webp", "webp", false],
    ["photo_alpha.webp", "webp", false],
    ["photo_exif.webp", "webp", true],
  ])("%s : format, taille et métadonnées", (name, format, metadata) => {
    expect(read(photo(name))).toEqual({ format, width: 64, height: 48, metadata })
  })
  test("la taille d'un PNG vient d'IHDR", () => {
    expect(size(photo("too_wide.png"))).toEqual([1100, 8])
  })

  test("XMP et IPTC d'un JPEG, iTXt d'un PNG sont aussi des métadonnées", () => {
    const xmp = `\xff\xe1${word(2 + 29)}http://ns.adobe.com/xap/1.0/\0`
    const iptc = `\xff\xed${word(2 + 14)}Photoshop 3.0\0`
    for (const text of [insertAt(JPEG, 2, xmp), insertAt(JPEG, 2, iptc), pngInsert("iTXt", "XMP\0\0")]) {
      expect(read(text)?.metadata).toBe(true)
    }
  })

  test("un PDF, un texte, un fichier vide ou coupé n'est pas une image", () => {
    expect(ImageHeader.read(null)).toBeNull()
    expectRefused({
      pdf: photo("document.pdf"),
      texte: "hello",
      vide: "",
      jpeg_coupé: JPEG.slice(0, 40),
      marqueur_nul: "\xff\xd8\xff\x00",
      png_coupé: PNG.slice(0, 20),
      ihdx: `${PNG.slice(0, 8)}${uint32(13)}IHDX${zeros(17)}`,
      webp_coupé: LOSSY.slice(0, 22),
      webp_inconnu: `${LOSSY.slice(0, 12)}ABCD${uint32le(0)}`,
      jpeg_sans_marqueur: "\xff\xd8\x00\x01\x02\x03",
      sof_coupé: "\xff\xd8\xff\xc0\x00\x11\x08",
      vp8l_vide: "RIFF\0\0\0\0WEBPVP8L\x05\0\0\0\0\0\0\0\0",
    })
  })

  test.each([
    "photo.jpg",
    "photo.png",
    "photo_alpha.webp",
    "photo_color.png",
    "photo_exif.jpg",
    "photo_exif.png",
    "photo_exif.webp",
    "photo_exif_lossless.webp",
    "photo_gray_trns.png",
    "photo_lossless.webp",
    "photo_lossy.webp",
    "photo_palette.png",
    "photo_progressive.jpg",
  ])("aucun début strict de %s n'est une image, et sa lecture ne lève rien", (name) => {
    const bytes = fixture(`photos/${name}`)
    expect(ImageHeader.read(bytes)).not.toBeNull()
    for (let length = 0; length < bytes.length; length++) {
      const prefix = bytes.subarray(0, length)
      if (ImageHeader.read(prefix) !== null || ImageHeader.strip(prefix) !== prefix) expect.fail(`${name}[0, ${length}]`)
    }
  })

  test("WebP hostiles : coupé, en-tête seul ou corrompu", () => {
    expectRefused({ a: photo("hostile/truncated.webp"), b: photo("hostile/bomb_header.webp"), c: photo("hostile/corrupt.webp") })
  })

  test("un JPEG sans trame avant son scan n'est pas une image", () => {
    const sof = JPEG.indexOf("\xff\xc0")
    expect(read(JPEG.slice(0, sof) + JPEG.slice(sof + 2 + latin1(JPEG).readUInt16BE(sof + 2)))).toBeNull()
  })

  test("un WebP lit sa taille après un chunk étranger ; VP8X ou VP8 trop court, signature VP8L fausse : refusés", () => {
    const image = LOSSY.slice(12)
    expect(size(riff(webpChunk("ICCP", "abc") + image))).toEqual([64, 48])
    expectRefused({
      vp8x_court: riff(webpChunk("VP8X", zeros(4)) + image),
      vp8_court: riff(webpChunk("VP8 ", zeros(2))),
      vp8l_signature: setByte(LOSSLESS, 20, () => 0x2e),
      octets_en_trop: riff(`${image}abc`),
      vp8x_après_image: riff(image + ALPHA.slice(12, 30)),
    })
  })

  test("un PNG avec un octet étranger, une suite, un CRC faux ou sans données n'est pas une image", () => {
    const idat = PNG.indexOf("IDAT") - 4
    expectRefused({
      octet: insertAt(PNG, idat, "\0"),
      suite: `${PNG}tail`,
      crc: setByte(PNG, idat - 1, (byte) => byte ^ 0xff),
      sans_idat: PNG.slice(0, idat) + PNG.slice(PNG.indexOf("IEND") - 4),
    })
  })

  test("un WebP au chunk hors de sa longueur, avec une suite, sans image, à trame non clé ou à deux images : refusé", () => {
    const image = LOSSY.slice(12)
    expectRefused({
      suite: `${LOSSY}\0\0`,
      chunk_trop_long: riff(`${image}EXIF${uint32le(99)}`),
      sans_image: riff(ALPHA.slice(12, 30)),
      trame_non_clé: setByte(LOSSY, 20, (byte) => byte | 1),
      deux_images: riff(image + image),
    })
  })
})

describe("retirer les métadonnées", () => {
  test.each(["photo_exif.jpg", "photo_exif.png", "photo_exif.webp", "photo_exif_lossless.webp"])(
    "%s perd son Exif et garde son image",
    (name) => {
      const original = photo(name)
      const stripped = strip(original)
      expect(stripped.length).toBeLessThan(original.length)
      expect(read(stripped)).toEqual({ ...read(original), metadata: false })
      expect(stripped.includes("PhoneMaker")).toBe(false)
    },
  )
  test("un WebP annonce sa nouvelle longueur, sans drapeau Exif ni XMP", () => {
    const webp = latin1(strip(photo("photo_exif.webp")))
    expect(webp.readUInt32LE(4)).toBe(webp.length - 8)
    expect(webp.readUInt8(20) & 0x0c).toBe(0)
  })
  test.each([
    "photo.jpg",
    "photo_progressive.jpg",
    "photo.png",
    "photo_palette.png",
    "photo_gray_trns.png",
    "photo_lossy.webp",
    "photo_lossless.webp",
    "photo_alpha.webp",
    "document.pdf",
  ])("%s, sans métadonnées, reste octet pour octet", (name) => {
    expect(strip(photo(name)) === photo(name)).toBe(true)
  })
  test("un début de JPEG reste tel quel", () => {
    expect(strip("\xff\xd8")).toBe("\xff\xd8")
  })

  test("un JPEG au remplissage avant son Exif le perd ; un octet étranger en fait autre chose qu'une image", () => {
    const filled = photo("hostile/bypass_fill.jpg")
    const stripped = strip(filled)
    expect(read(filled)?.metadata).toBe(true)
    expect(stripped).not.toMatch(/Exif|SECRETCAM/)
    expect(read(stripped)).toEqual({ ...read(filled), metadata: false })
    expect(read(photo("hostile/bypass_exif.jpg"))).toBeNull()
  })

  test.each(["app2_secret.jpg", "app14_secret.jpg", "jfxx_thumb_app0.jpg", "png_private_chunk.png"])(
    "%s : ni segment ICC, Adobe ou JFXX, ni chunk privé ou tIME ne laisse un secret",
    (name) => {
      const original = photo(`hostile/${name}`)
      const stripped = strip(original)
      expect(read(original)?.metadata).toBe(true)
      expect(stripped).not.toMatch(/SECRET|GPS|JFXX|gpSx|tIME|ICC_PROFILE/)
      expect(read(stripped)).toEqual({ ...read(original), metadata: false })
    },
  )

  test("JFIF réécrit dans sa forme standard, sans vignette ; un segment Adobe standard est gardé", () => {
    const thumbnail = `\xff\xe0${word(16 + 3)}JFIF\0\x01\x02\x01\x00\x48\x00\x48\x01\x01SEC`
    const withThumbnail = JPEG.slice(0, 2) + thumbnail + JPEG.slice(20)
    const withAdobe = insertAt(JPEG, 20, "\xff\xee\x00\x0eAdobe\x00\x64\x00\x00\x00\x00\x01")
    expect(read(withThumbnail)?.metadata).toBe(true)
    expect(strip(withThumbnail) === JPEG).toBe(true)
    expect(read(withAdobe)?.metadata).toBe(false)
    expect(strip(withAdobe) === withAdobe).toBe(true)
  })

  test.each(["gps.png", "gps.webp"])("la position de %s part avec ses chunks", (name) => {
    const stripped = strip(photo(`hostile/${name}`))
    expect(stripped.includes("SECRETCAM")).toBe(false)
    expect(read(stripped)?.metadata).toBe(false)
  })

  test("aucun remplissage, octet étranger ou Exif à une frontière de segment ne laisse passer de métadonnées", () => {
    const source = photo("photo_exif.jpg")
    const at = source.indexOf("\xff\xe1")
    const exif = source.slice(at, at + 2 + latin1(source).readUInt16BE(at + 2))
    const inserts = ["\xff", "\xff\xff\xff", "\0", "A", "\xff\0", exif, `\xff\xff${exif}`, `\0${exif}`]
    let accepted = 0
    for (const name of ["photo.jpg", "photo_exif.jpg", "portrait.jpg"]) {
      const text = photo(name)
      for (const { index } of text.matchAll(/(?<=^.{2,})\xff(?=[^\0\xff])/gs)) {
        for (const insert of inserts) {
          const candidate = insertAt(text, index, insert)
          if (read(candidate) === null) continue
          accepted++
          const stripped = strip(candidate)
          if (/Exif|PhoneMaker/.test(stripped) || read(stripped)?.metadata !== false) expect.fail(`${name} @${index} ${insert.length}`)
        }
      }
    }
    expect(accepted).toBeGreaterThan(50)
  })

  test("M1 — les drapeaux et octets réservés de VP8X sont remis à zéro, la transparence exceptée", () => {
    const hidden = `${ALPHA.slice(0, 20)}\xffSSS${ALPHA.slice(24)}`
    expect(read(hidden)?.metadata).toBe(true)
    expect(strip(hidden) === ALPHA).toBe(true)
  })

  test("M4 — un JPEG de téléphone perd l'index MPF et l'image secondaire qui suivent son premier EOI", () => {
    const motion = photo("hostile/motion_photo_trailer.jpg")
    expect(read(motion)).toEqual({ format: "jpeg", width: 64, height: 48, metadata: true })
    expect(strip(motion) === JPEG).toBe(true)
    expect(strip(`${JPEG}tail`) === JPEG).toBe(true)
    expectRefusedOrClean({ motion, tail: `${JPEG}SECRET` })
  })

  test("palette suggérée, cHRM et gAMA invraisemblable partent d'un PNG ; un gAMA plausible reste", () => {
    const gamma = pngInsert("gAMA", uint32(45_455))
    expect(strip(gamma) === gamma).toBe(true)
    for (const [label, text] of Object.entries({
      plte: pngInsert("PLTE", "SECRET".repeat(12)),
      gama: pngInsert("gAMA", "SECR"),
      gama_bas: pngInsert("gAMA", uint32(999)),
      chrm: pngInsert("cHRM", "SECRET".repeat(6).slice(0, 32)),
    })) {
      expect(read(text)?.metadata, label).toBe(true)
      expect(strip(text) === PNG, label).toBe(true)
    }
    const color = photo("photo_color.png")
    const stripped = strip(color)
    expect(read(color)?.metadata).toBe(true)
    expect(["cHRM", "gAMA", "sRGB"].map((type) => stripped.includes(type))).toEqual([false, true, true])
    expect(read(stripped)?.metadata).toBe(false)
  })
})

describe("PNG : aucun octet libre", () => {
  test("M1 — gAMA, sRGB ou cHRM hors de sa longueur, intention sRGB inconnue", () => {
    expectRefused({
      gama: pngInsert("gAMA", `${uint32(45_455)}SECRET`),
      srgb: pngInsert("sRGB", "\0SECRET"),
      srgb_intention: pngInsert("sRGB", "\x04"),
      chrm: pngInsert("cHRM", `${zeros(32)}SECRET`),
      chrm_court: pngInsert("cHRM", zeros(31)),
    })
  })

  test("M1 — PLTE ou tRNS hors des bornes du type de couleur", () => {
    expect(read(pngInsert("tRNS", "\0\x01\0\x02\0\x03"))).not.toBeNull()
    expect(read(pngInsert("PLTE", zeros(6)))).not.toBeNull()
    expectRefused({
      plte_sans_triplet: pngReplace(PALETTE, "PLTE", zeros(47)),
      plte_trop_long: pngReplace(PALETTE, "PLTE", zeros(771)),
      plte_au_delà_de_la_profondeur: pngReplace(PALETTE, "PLTE", zeros(3 * 17)),
      plte_vide: pngReplace(PALETTE, "PLTE", ""),
      plte_en_gris: pngInsert("PLTE", zeros(3), GRAY),
      sans_plte: PALETTE.replace(pngPart(PALETTE, "PLTE"), ""),
      trns_plus_long_que_la_palette: pngReplace(PALETTE, "tRNS", zeros(17)),
      trns_gris: pngReplace(GRAY, "tRNS", "\0\x11SECRET"),
      trns_rvb: pngInsert("tRNS", "\0\x01\0\x02\0\x03SECRET"),
      trns_gris_octet_haut: pngReplace(GRAY, "tRNS", "\x53\x11"),
      trns_rvb_octet_haut: pngInsert("tRNS", "\0\x01\x53\x02\0\x03"),
      trns_avec_alpha: pngInsert("tRNS", "\0", fixIhdr(setByte(PNG, 25, () => 6))),
    })
  })

  test("M1 — un chunk après IEND, un second IHDR, un IEND non vide", () => {
    expectRefused({
      idat_après_iend: PNG + pngPart(PNG, "IDAT") + pngChunk("IEND"),
      deux_iend: PNG + pngChunk("IEND"),
      secret_après_iend: PNG + pngChunk("IDAT", "SECRET") + pngChunk("IEND"),
      iend_plein: PNG.slice(0, -12) + pngChunk("IEND", "SECRET"),
      deux_ihdr: insertAt(PNG, 33, PNG.slice(8, 33)),
    })
  })

  test("M1 — IHDR : profondeur, couleur, compression, filtre ou entrelacement hors norme", () => {
    const fields = { depth: [24, 4], color: [25, 5], compression: [26, 1], filter: [27, 1], interlace: [28, 2] } as const
    expectRefused(Object.fromEntries(Object.entries(fields).map(([label, [at, value]]) => [label, fixIhdr(setByte(PNG, at, () => value))])))
  })

  test("des chunks hors de l'ordre de la norme", () => {
    const [plte, trns] = [pngPart(PALETTE, "PLTE"), pngPart(PALETTE, "tRNS")]
    const [before, image] = [PALETTE.slice(0, PALETTE.indexOf("PLTE") - 4), PALETTE.slice(PALETTE.indexOf("IDAT") - 4)]
    const beforeEnd = (added: string) => PNG.slice(0, -12) + added + PNG.slice(-12)
    expect(read(before + plte + trns + image)).not.toBeNull()
    expect(read(insertAt(PNG, PNG.indexOf("IDAT") - 4, pngChunk("tEXt", "a\0b")))).not.toBeNull()
    expectRefused({
      gama_après_idat: beforeEnd(pngChunk("gAMA", uint32(45_455))),
      srgb_après_idat: beforeEnd(pngChunk("sRGB", "\0")),
      idat_coupé: beforeEnd(pngChunk("tEXt", "a\0SECRET") + pngChunk("IDAT")),
      trns_avant_plte: before + trns + plte + image,
      plte_après_idat: before + image.slice(0, -12) + plte + image.slice(-12),
      trns_après_idat: beforeEnd(pngChunk("tRNS", "\0\x01\0\x02\0\x03")),
    })
  })
})

describe("JPEG : aucun octet libre", () => {
  const dri = insertAt(JPEG, 20, segment(0xdd, "\0\x10"))
  const dac = insertAt(JPEG, 20, segment(0xcc, "\0\x10"))
  const sof = JPEG.indexOf("\xff\xc0")
  const eoi = JPEG.lastIndexOf("\xff\xd9")
  const secret = (payload: string) => `${payload}SECRET`

  test("M2 — DQT, DHT, SOF, SOS, DRI ou DAC plus long que ses tables, ou une seconde trame", () => {
    expect(read(dri)).not.toBeNull()
    expectRefused({
      dqt_long: withSegment(JPEG, 0xdb, secret),
      dqt_précision: withSegment(JPEG, 0xdb, (payload) => `\x20${payload.slice(1)}`),
      dqt_table: withSegment(JPEG, 0xdb, (payload) => `\x04${payload.slice(1)}`),
      dqt_vide: withSegment(JPEG, 0xdb, () => ""),
      dht_long: withSegment(JPEG, 0xc4, secret),
      dht_classe: withSegment(JPEG, 0xc4, (payload) => `\x20${payload.slice(1)}`),
      dht_table: withSegment(JPEG, 0xc4, (payload) => `\x04${payload.slice(1)}`),
      dht_effectifs: withSegment(JPEG, 0xc4, (payload) => payload.slice(0, 10)),
      sof_long: withSegment(JPEG, 0xc0, secret),
      sos_long: withSegment(JPEG, 0xda, secret),
      sof_court: withSegment(JPEG, 0xc0, (payload) => payload.slice(0, 4)),
      hauteur_nulle: withSegment(JPEG, 0xc0, (payload) => `${payload.slice(0, 1)}\0\0${payload.slice(3)}`),
      dri_long: withSegment(dri, 0xdd, secret),
      dac_impair: withSegment(dac, 0xcc, (payload) => `${payload}S`),
      dac_vide: withSegment(dac, 0xcc, () => ""),
      dac_en_huffman: dac,
      deux_trames: insertAt(JPEG, sof, JPEG.slice(sof, sof + 19)),
    })
  })

  test("DAC : seulement en codage arithmétique, valeurs bornées, chaque table une fois et utilisée", () => {
    const plain = withoutHuffman(JPEG)
    const frame = plain.indexOf("\xff\xc0")
    const coded = `${plain.slice(0, frame)}${segment(0xcc, "\x00\x10\x10\x05\x01\x21\x11\x3f")}\xff\xc9${plain.slice(frame + 2)}`
    const withDac = (payload: string) => withSegment(coded, 0xcc, () => payload)
    expect(size(coded)).toEqual([64, 48])
    expect(strip(coded) === coded).toBe(true)
    expectRefused({
      classe: withDac("\x20\x10"),
      table: withDac("\x04\x10"),
      bornes_dc: withDac("\x00\x01"),
      ac_nul: withDac("\x10\x00"),
      ac_haut: withDac("\x10\x40"),
      deux_fois: withDac("\x00\x10\x00\x10"),
      inutilisée: withSegment(coded, 0xcc, (payload) => `${payload}\x03\x10`),
      secret: withDac("SECRET-PAYLOAD"),
      dht_en_arithmétique: coded.replace("\xff\xc9", (marker) => segment(0xc4, `\0${zeros(15)}\x01\0`) + marker),
    })
  })

  test("une table DQT ou DHT que rien n'utilise, ou redéfinie avant d'avoir servi", () => {
    const progressive = photo("photo_progressive.jpg")
    const dqt = segment(0xdb, `\x03${"SECRET-PAYLOAD".repeat(5).slice(0, 64)}`)
    const dht = segment(0xc4, `\x13${zeros(7)}\x0e${zeros(8)}SECRET-PAYLOAD`)
    const firstDqt = JPEG.slice(JPEG.indexOf("\xff\xdb")).slice(0, 69)
    const afterFrame = JPEG.indexOf("\xff\xc4")
    const foreign = (payload: string) => `${payload.slice(0, 1)}\x09${payload.slice(2)}`
    expect(read(progressive)).not.toBeNull()
    expectRefused({
      dqt_inutile: insertAt(JPEG, sof, dqt),
      dqt_nombreuses: insertAt(JPEG, sof, dqt.repeat(50)),
      dqt_redéfinie: insertAt(JPEG, sof, firstDqt),
      dqt_après_la_trame: insertAt(JPEG, afterFrame, firstDqt.replace("\xff\xdb\x00\x43\x00", "\xff\xdb\x00\x43\x03")),
      dht_inutile: insertAt(JPEG, sof, dht),
      dht_redéfinie: insertAt(JPEG, afterFrame, JPEG.slice(afterFrame, afterFrame + 33)),
      dri_inutile: insertAt(JPEG, eoi, segment(0xdd, "\0\x10")),
      composante_étrangère: withSegment(JPEG, 0xda, foreign),
      composante_étrangère_progressif: withSegment(progressive, 0xda, foreign),
      scan_sans_composante: withSegment(progressive, 0xda, () => zeros(4)),
      scan_en_trop: `${JPEG.slice(0, eoi)}${segment(0xda, "\x01\x01\x00\x00\x3f\x00")}SECRET-PAYLOAD\xff\xd9`,
    })
  })

  test("un seul segment Adobe, de transformée 0 à 2", () => {
    const adobe = (transform: number) => segment(0xee, `Adobe\0\x64\0\0\0\0${char(transform)}`)
    const withAdobe = (...transforms: number[]) => insertAt(JPEG, 20, transforms.map(adobe).join(""))
    expect(read(withAdobe(2))).not.toBeNull()
    expect(read(photo("hostile/app14_secret.jpg"))).not.toBeNull()
    expectRefused({ transformée: withAdobe(3), deux: withAdobe(1, 1), secret: withAdobe(...latin1("SECRET")) })
  })

  test("une table de Huffman irréalisable : trop de codes, longueurs impossibles, code tout à 1, symboles invalides", () => {
    const table = (spec: number, counts: number[], symbols: number[]) =>
      withSegment(JPEG, 0xc4, () => char(spec, ...counts, ...Array<number>(16 - counts.length).fill(0), ...symbols), char(spec))
    const sizes = Array.from({ length: 10 }, (_, index) => index + 1)
    const acSymbols = [0x00, 0xf0, ...sizes.flatMap((bits) => [bits, 0x10 | bits])]
    const ones = (count: number) => Array<number>(count).fill(1)
    expect(read(table(0x10, ones(16), acSymbols.slice(0, 16)))).not.toBeNull()
    expect(read(table(0x00, [0, 1, 5, 1, 1, 1, 1, 1, 1], [0, ...sizes, 11]))).not.toBeNull()
    expectRefused({
      trop_de_codes: table(0x10, [...Array<number>(14).fill(0), 255, 255], [...latin1("SECRET-PAYLOAD".repeat(40).slice(0, 510))]),
      kraft: table(0x10, [3], [1, 2, 3]),
      tout_à_1: table(0x10, [...ones(15), 2], acSymbols.slice(0, 17)),
      vide: table(0x10, [], []),
      catégorie_dc: table(0x00, [0, 1], [12]),
      dc_deux_fois: table(0x00, [0, 2], [3, 3]),
      taille_ac: table(0x10, [0, 1], [0x0b]),
      taille_ac_nulle: table(0x10, [0, 1], [0x10]),
      ac_deux_fois: table(0x10, [0, 2], [1, 1]),
    })
  })

  test("un segment DNL, une trame sans perte", () => {
    expectRefused({
      dnl_après_le_scan: insertAt(JPEG, eoi, segment(0xdc, "\0\x30")),
      dnl_avant_la_trame: insertAt(JPEG, sof, segment(0xdc, "SE")),
      sans_perte_sans_huffman: withoutHuffman(JPEG).replace("\xff\xc0", "\xff\xc3"),
      sans_perte: JPEG.replace("\xff\xc0", "\xff\xc3"),
    })
  })

  test("8 bits par échantillon seulement", () => {
    expect(size(JPEG)).toEqual([64, 48])
    expectRefused(Object.fromEntries([0, 12, 16, 255].map((bits) => [`${bits} bits`, setByte(JPEG, sof + 4, () => bits)])))
  })
})

describe("WebP : aucun octet libre", () => {
  const [vp8x, alph, vp8] = [ALPHA.slice(12, 30), ALPHA.slice(30, 58), ALPHA.slice(58)]

  test("M1, M2 — VP8X trop long ou double, bourrage non nul, VP8L d'une autre version", () => {
    expectRefused({
      vp8x_long: riff(webpChunk("VP8X", `${vp8x.slice(8)}SECRET`) + alph + vp8),
      deux_vp8x: riff(vp8x + alph + vp8 + vp8x),
      bourrage: riff(`${LOSSY.slice(12)}${webpChunk("ICCP", "abc").slice(0, -1)}S`),
      version_vp8l: setByte(LOSSLESS, 24, (byte) => byte | 0x20),
    })
  })

  test("M2 — ALPH : en-tête faux, plan brut de mauvaise taille, double, mal placé ou avec une image sans perte", () => {
    const header = (byte: number) => webpChunk("ALPH", char(byte) + alph.slice(9))
    const raw = (count: number) => webpChunk("ALPH", `\0${"\x80".repeat(count)}`)
    expect(read(riff(vp8x + raw(64 * 48) + vp8))).not.toBeNull()
    expect(read(riff(vp8x + header(0x1d) + vp8))).not.toBeNull()
    expectRefused({
      compression: riff(vp8x + header(0x02) + vp8),
      prétraitement: riff(vp8x + header(0x21) + vp8),
      réservé: riff(vp8x + header(0x41) + vp8),
      brut_long: riff(vp8x + raw(64 * 48 + 6) + vp8),
      brut_court: riff(vp8x + raw(64 * 48 - 1) + vp8),
      vide: riff(vp8x + webpChunk("ALPH", "") + vp8),
      deux: riff(vp8x + alph + alph + vp8),
      après_image: riff(vp8x + vp8 + alph),
      sans_perte: riff(vp8x + alph + LOSSLESS.slice(12)),
      sans_vp8x: riff(alph + vp8),
    })
  })

  test("M3 — un canevas VP8X d'une autre taille que son image", () => {
    const lossless = strip(photo("photo_exif_lossless.webp"))
    expect(size(lossless)).toEqual([64, 48])
    for (const webp of [ALPHA, lossless]) {
      expectRefused({ largeur: setByte(webp, 24, (byte) => byte + 1), hauteur: setByte(webp, 27, (byte) => byte + 1) })
    }
  })
})

test("un fichier d'1 Mo fait de parties vides est jugé en moins d'une demi-seconde", () => {
  const eoi = JPEG.lastIndexOf("\xff\xd9")
  const hostile: [label: string, text: string, isRefused: boolean][] = [
    ["dri", insertAt(JPEG, 20, segment(0xdd, "\0\x10").repeat(174_000)), true],
    ["scans", insertAt(JPEG, eoi, "\xff\xda\x00\x08\x01\x01\x00\x00\x3f\x00".repeat(104_000)), true],
    ["idat", insertAt(PNG, PNG.indexOf("IDAT") - 4, pngChunk("IDAT").repeat(87_000)), true],
    ["remplissage", insertAt(JPEG, 2, "\xff".repeat(1_000_000)), false],
    ["bourrage", insertAt(JPEG, eoi, "\xff\0".repeat(500_000)), false],
  ]
  for (const [label, text, isRefused] of hostile) {
    const bytes = latin1(text)
    const started = performance.now()
    const facts = ImageHeader.read(bytes)
    ImageHeader.read(ImageHeader.strip(bytes))
    expect(performance.now() - started, label).toBeLessThan(500)
    expect(facts === null, label).toBe(isRefused)
  }
})
