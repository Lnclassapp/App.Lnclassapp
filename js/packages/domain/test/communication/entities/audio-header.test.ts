import { expect, test } from "vitest"
import { AudioHeader } from "../../../src/communication/entities/audio-header.ts"
import { fixture, latin1, zeros } from "../builders.ts"

/** Un enregistrement réel par variante, lu comme la saisie d'une annonce le lit : ses premiers octets. */
const HEADER_BYTES = 4096
const headerOf = (name: string) => Buffer.from(fixture(`audio/${name}`).subarray(0, HEADER_BYTES))
/** Une trame MPEG-1 couche III, 128 kbit/s, 44,1 kHz. */
const FRAME = Buffer.of(0xff, 0xfb, 0x90, 0x64)
const PNG = latin1("\x89PNG\r\n\x1a\n")
const ftyp = (brand: string) => Buffer.concat([Buffer.of(0, 0, 0, 0x20), latin1(`ftyp${brand}\x00\x00\x02\x00`)])

test("AV-12 — un MP3 qui commence par une trame, sans étiquette ID3", () => {
  expect(AudioHeader.formatOf(headerOf("trame.mp3"))).toBe("mpeg")
})

test("AV-12 — un MP3 précédé de 512 octets nuls de remplissage", () => {
  const header = headerOf("remplissage.mp3")
  expect(header.subarray(0, 512)).toEqual(zeros(512))
  expect(AudioHeader.formatOf(header)).toBe("mpeg")
})

test.each([
  ["marque-m4a.m4a", "M4A "],
  ["marque-m4b.m4a", "M4B "],
  ["marque-mp41.m4a", "mp41"],
  ["marque-mp42.m4a", "mp42"],
  ["marque-isom.m4a", "isom"],
  ["marque-3gp4.m4a", "3gp4"],
  ["marque-3gp5.m4a", "3gp5"],
])("AV-12 — un enregistrement AAC, %s, de marque « %s »", (name, brand) => {
  const header = headerOf(name)
  expect(header.toString("latin1", 4, 12)).toBe(`ftyp${brand}`)
  expect(AudioHeader.formatOf(header)).toBe("mp4")
})

test.each([
  ["enregistrement.amr", "#!AMR"],
  ["enregistrement.ogg", "OggS"],
  ["enregistrement.wav", "RIFF"],
])("AV-12 — %s (%s) est refusé", (name, magic) => {
  const header = headerOf(name)
  expect(header.toString("latin1", 0, magic.length)).toBe(magic)
  expect(AudioHeader.formatOf(header)).toBeNull()
})

test.each([
  ["trame.mp3", 2],
  ["remplissage.mp3", 514],
])("AV-12 — une trame à débit 15 (réservé) est refusée : %s", (name, at) => {
  const header = headerOf(name)
  header.writeUInt8(header.readUInt8(at) | 0xf0, at)
  expect(AudioHeader.formatOf(header)).toBeNull()
})

test("AV-12 — une trame qui finit au dernier octet lu est comptée ; coupée par la fin, elle est refusée", () => {
  expect(AudioHeader.formatOf(Buffer.concat([zeros(HEADER_BYTES - 4), FRAME]))).toBe("mpeg")
  expect(AudioHeader.formatOf(Buffer.concat([zeros(HEADER_BYTES - 2), FRAME.subarray(0, 2)]))).toBeNull()
})

test.each<[string, Uint8Array | null]>([
  ["remplissage nul jusqu'au bout, sans trame", zeros(HEADER_BYTES)],
  ["remplissage suivi d'un PNG", Buffer.concat([zeros(16), PNG])],
  ["remplissage suivi d'un OGG", Buffer.concat([zeros(16), latin1("OggS")])],
  ["version réservée (01)", Buffer.of(0xff, 0xeb, 0x90, 0x64)],
  ["couche réservée (00)", Buffer.of(0xff, 0xf9, 0x90, 0x64)],
  ["débit libre (0)", Buffer.of(0xff, 0xfb, 0x00, 0x64)],
  ["débit réservé (15)", Buffer.of(0xff, 0xfb, 0xf0, 0x64)],
  ["fréquence réservée (11)", Buffer.of(0xff, 0xfb, 0x9c, 0x64)],
  ["marque inconnue (qt)", ftyp("qt  ")],
  ["ftyp hors de l'octet 4", Buffer.concat([zeros(1), ftyp("M4A ")])],
  ["0xFF sans les trois bits de synchro qui suivent", Buffer.of(0xff, 0xd8, 0xff, 0xe0)],
  ["0xFF seul", Buffer.of(0xff)],
  ["PDF", latin1("%PDF-1.7\n%")],
  ["PNG", PNG],
  ["rien", zeros(0)],
  ["null", null],
])("refusé : %s", (_, bytes) => {
  expect(AudioHeader.formatOf(bytes)).toBeNull()
})

test.each(["M4A ", "M4B ", "mp41", "mp42", "isom", "iso2", "3gp4", "3gp5", "3gp6", "3g2a", "MSNV", "dash", "f4a "])(
  "AV-12 — la marque majeure « %s » est un M4A",
  (brand) => {
    expect(AudioHeader.formatOf(ftyp(brand))).toBe("mp4")
  },
)

test.each<[string, Uint8Array]>([
  ["une étiquette ID3", Buffer.concat([latin1("ID3"), Buffer.of(4, 0, 0), zeros(16)])],
  ["une étiquette ID3 suivie de texte", Buffer.from("ID3 étiquette")],
  ["une synchro de trame", FRAME],
  ["une synchro MPEG-2.5", Buffer.of(0xff, 0xe3, 0x18, 0xc4)],
])("un MP3 qui commence par %s", (_, bytes) => {
  expect(AudioHeader.formatOf(bytes)).toBe("mpeg")
})

test("la lecture ne modifie pas les octets reçus", () => {
  const header = headerOf("remplissage.mp3")
  const copy = Buffer.from(header)
  AudioHeader.formatOf(header)
  expect(header).toEqual(copy)
})
