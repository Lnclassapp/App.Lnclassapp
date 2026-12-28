import { deflateSync } from "node:zlib"
import { describe, expect, test } from "vitest"
import { MessageInput } from "../../../src/communication/dtos/message-input.ts"
import { Message } from "../../../src/communication/entities/message.ts"
import { ImageHeader } from "../../../src/shared/image-header.ts"
import { fileOf, fixture, latin1, pngChunk, uint32, unread, zeros } from "../builders.ts"

const at = (text: string) => new Date(`${text}Z`)
const NOW = at("2026-10-01T10:00:30")
const MEGABYTE = 1024 * 1024
const MP3 = fixture("audio/trame.mp3")
const M4A = fixture("audio/marque-m4a.m4a")
const WAV = latin1("RIFF\x24\x08\x00\x00WAVEfmt \x10\x00\x00\x00")

type Fields = NonNullable<ConstructorParameters<typeof MessageInput>[0]>
type Live = { now?: Date; liveSince?: Date; liveUntil?: Date }
const input = (fields: Fields = {}) =>
  new MessageInput({
    title: "Nouvelles fiches",
    body: "Les fiches du chapitre 3 sont en ligne.",
    illustration: "sheets",
    commit: "publish",
    ...fields,
  })
function checked(fields: Fields = {}, live: Live = {}) {
  const dto = input(fields)
  expect(dto.isValidAt({ now: NOW, ...live })).toBe(dto.errors.empty)
  return dto
}
const errors = (fields: Fields) => checked(fields).errors.toRecord()
const photo = (name: string) => fixture(`photos/${name}`)
const recording = (name: string) => fixture(`audio/${name}`)

describe("les textes", () => {
  test("un titre et un texte dans leurs longueurs, avec une illustration de la bibliothèque, sont valides", () => {
    expect(errors({})).toEqual({})
    expect(errors({ title: "a".repeat(60), body: "a".repeat(140) })).toEqual({})
    expect(input({ title: "  Nouvelles   fiches " }).title).toBe("Nouvelles fiches")
  })

  const TEN = "Un deux trois quatre cinq six sept huit neuf dix"
  test.each<[string, Fields, object]>([
    ["AN-20 — un titre de 61 caractères", { title: "a".repeat(61) }, { title: [{ code: "too_long", count: 60 }] }],
    ["AN-20 — un texte de 141 caractères", { body: "a".repeat(141) }, { body: [{ code: "too_long", count: 140 }] }],
    ["AN-20 — un texte vide", { body: " \n " }, { body: ["blank"] }],
    ["AN-20 — un titre absent", { title: null }, { title: ["blank"] }],
    ["onze mots", { body: `${TEN} onze` }, { body: [{ code: "too_many_words", count: 10 }] }],
    ["onze lignes", { body: `${TEN.replaceAll(" ", "\n")}\nonze` }, { body: [{ code: "too_many_words", count: 10 }] }],
    ["une illustration hors de la bibliothèque", { illustration: "skull" }, { illustration: ["inclusion"] }],
    ["sans illustration", { illustration: null }, { illustration: ["inclusion"] }],
    ["AV-07 — un thème inconnu", { theme: "rose" }, { theme: ["inclusion"] }],
    ["AV-07 — un thème vide", { theme: "" }, { theme: ["inclusion"] }],
    ["AV-07 — un thème en capitales", { theme: "CIEL" }, { theme: ["inclusion"] }],
  ])("refusé : %s", (_, fields, expected) => {
    expect(errors(fields)).toEqual(expected)
  })

  test("dix mots passent, quels que soient les espaces ; une espace insécable ne sépare pas deux mots", () => {
    expect(errors({ body: `  ${TEN.replaceAll(" ", "   ")}  ` })).toEqual({})
    expect(errors({ body: `${TEN}\u00a0!` })).toEqual({})
  })

  test("un saut de ligne compte un caractère, comme dans le navigateur", () => {
    const dto = checked({ body: `${"a".repeat(69)}\r\n${"b".repeat(70)}` })
    expect(dto.errors.empty).toBe(true)
    expect(dto.body).toHaveLength(140)
  })

  test("AV-10 — un dessin de l'équipe est désigné par son publicId : sa forme seule est vérifiée ici", () => {
    expect(checked({ illustration: "Bq7xK2mN9pR4sT" })).toMatchObject({ isLibraryIllustration: true, baseIllustration: null })
    expect(errors({ illustration: "Bq7xK2mN9pR4sT" })).toEqual({})
    expect(input()).toMatchObject({ isLibraryIllustration: false, baseIllustration: "sheets" })
    for (const forged of ["Bq7xK2mN9pR4s", "Bq7xK2mN9pR4sT5", "Bq7xK2mN9pR4s!", "Bq7xK2mN9pR4sT\n", "<svg onload=x>"]) {
      expect(errors({ illustration: forged }), forged).toEqual({ illustration: ["inclusion"] })
      expect(input({ illustration: forged }).isLibraryIllustration, forged).toBe(false)
    }
  })

  test("AV-07 — les dix thèmes sont admis, « Ciel » par défaut", () => {
    expect(Message.THEMES.filter((theme) => checked({ theme }).errors.empty)).toHaveLength(10)
    expect(input().theme).toBe("ciel")
  })
})

describe("l'image", () => {
  test.each([
    ["photo.png", "image/png", "image.png"],
    ["photo.jpg", "image/jpeg", "image.jpg"],
    ["photo_lossy.webp", "image/webp", "image.webp"],
  ])("%s est admise, typée par son contenu et renommée", (name, contentType, filename) => {
    const dto = checked({ image: fileOf(photo(name)) })
    expect(dto.errors.empty).toBe(true)
    const upload = dto.upload("image")
    expect(upload).toMatchObject({ contentType, filename })
    expect(photo(name).equals(upload?.io ?? zeros(0))).toBe(true)
  })

  test.each(["photo_exif.jpg", "photo_exif.png", "photo_exif.webp", "hostile/gps.png", "hostile/gps.webp"])(
    "ADR-0060 — %s est gardée sans ses métadonnées",
    (name) => {
      const dto = checked({ image: fileOf(photo(name)) })
      expect(dto.errors.empty).toBe(true)
      const kept = dto.upload("image")?.io ?? zeros(0)
      expect(ImageHeader.read(kept)?.metadata).toBe(false)
      expect(kept.length).toBeLessThan(photo(name).length)
    },
  )

  /** Un vrai PNG gris de width × 1 pixels. */
  const pngWide = (width: number) =>
    Buffer.concat([
      latin1("\x89PNG\r\n\x1a\n"),
      pngChunk("IHDR", Buffer.concat([uint32(width), uint32(1), Buffer.of(8, 0, 0, 0, 0)])),
      pngChunk("IDAT", deflateSync(zeros(width + 1))),
      pngChunk("IEND"),
    ])

  test.each([
    ["AN-18 — un PDF renommé", fileOf(photo("document.pdf")), "unsupported"],
    ["AN-18 — un fichier vide", fileOf(zeros(0)), "unsupported"],
    ["AN-18 — 3 Mo, avant toute lecture", unread(3 * MEGABYTE), { code: "too_large", count: 2 }],
    ["ADR-0060 — les premiers octets seuls", fileOf(latin1("\xff\xd8<html><script>alert(1)</script>")), "unsupported"],
    ["ADR-0060 — une image tronquée", fileOf(photo("hostile/truncated.webp")), "unsupported"],
    ["4097 pixels de côté", fileOf(pngWide(4097)), { code: "too_wide", count: 4096 }],
  ])("refusée : %s", (_, image, expected) => {
    expect(errors({ image })).toEqual({ image: [expected] })
  })
  test("4096 pixels de côté passent", () => {
    expect(errors({ image: fileOf(pngWide(4096)) })).toEqual({})
  })
})

describe("l'audio", () => {
  const MP3_TYPE = { contentType: "audio/mpeg", filename: "audio.mp3" }
  const M4A_TYPE = { contentType: "audio/mp4", filename: "audio.m4a" }
  test.each([
    ["un MP3", MP3, MP3_TYPE],
    ["un MP3 avec ID3", Buffer.concat([latin1("ID3\x04\0\0\0\0\0\0"), MP3]), MP3_TYPE],
    ["un M4A", M4A, M4A_TYPE],
    ["AV-12 — un MP3 dont la trame suit 512 octets nuls", recording("remplissage.mp3"), MP3_TYPE],
    ["AV-12 — un M4A 3GP", recording("marque-3gp4.m4a"), M4A_TYPE],
    ["LA-4 — 9 s de MP3", recording("duree-9s.mp3"), MP3_TYPE],
    ["LA-4 — 9 s de M4A", recording("duree-9s.m4a"), M4A_TYPE],
  ])("%s est admis et rendu entier", (_, bytes, type) => {
    const dto = checked({ audio: fileOf(bytes) })
    expect(dto.errors.toRecord()).toEqual({})
    const upload = dto.upload("audio")
    expect(upload).toMatchObject(type)
    expect(bytes.equals(upload?.io ?? zeros(0))).toBe(true)
  })
  test("la trame de remplissage.mp3 vient bien après 512 octets nuls", () => {
    expect(recording("remplissage.mp3").findIndex((byte) => byte !== 0)).toBeGreaterThanOrEqual(512)
  })

  /** Une trame MPEG-2 couche III (16 kHz, 32 kbit/s) : 144 octets, 36 ms. */
  const mp3Of = (frames: number) =>
    Buffer.concat(Array.from({ length: frames }, () => Buffer.concat([Buffer.of(0xff, 0xf3, 0x48, 0), zeros(140)])))
  const tooLong = (duration: string) => ({ code: "too_long", duration, count: 10 })

  test.each([
    ["AV-12 — un AMR", fileOf(recording("enregistrement.amr")), "unsupported"],
    ["AN-18 — un WAV : son format seul, sa durée n'est pas mesurée", fileOf(WAV), "unsupported"],
    ["AN-18 — une photo", fileOf(photo("photo.png")), "unsupported"],
    ["LA-5 — plus de 1 Mo : son poids seul, sans lecture", unread(MEGABYTE + 1), { code: "too_large", count: 1 }],
    ["LA-2 — 11 s de MP3", fileOf(recording("duree-11s.mp3")), tooLong("11,1")],
    ["LA-2 — 11 s de M4A", fileOf(recording("duree-11s.m4a")), tooLong("11,1")],
    ["LA-2 — 287 trames (10,332 s)", fileOf(mp3Of(287)), tooLong("10,3")],
    ["LA-2 — 395 trames", fileOf(mp3Of(395)), tooLong("14,2")],
    ["LA-3 — un en-tête seul", fileOf(Buffer.concat([latin1("ID3\x04\0\0\0\0\0\0"), zeros(64)])), "unreadable"],
    ["LA-3 — des octets inconnus entre deux trames", fileOf(Buffer.concat([mp3Of(3), Buffer.of(1, 2), mp3Of(3)])), "unreadable"],
    ["LA-3 — un M4A fragmenté", fileOf(Buffer.concat([M4A, uint32(8), latin1("moof")])), "unreadable"],
    ["LA-3 — un pied APE coupé", fileOf(Buffer.concat([mp3Of(3), latin1("APETAGEX"), Buffer.alloc(5, 1)])), "unreadable"],
  ])("refusé : %s", (_, audio, expected) => {
    expect(errors({ audio })).toEqual({ audio: [expected] })
  })
  test("LA-2 — 286 trames (10,296 s) passent, sous 10 s et 0,3 s de marge", () => {
    expect(errors({ audio: fileOf(mp3Of(286)) })).toEqual({})
  })

  /** Un vrai PNG porté à size octets par un commentaire (tEXt) avant IEND : une métadonnée que l'envoi retire. */
  function pngOf(size: number): Buffer {
    const bytes = photo("photo.png")
    const end = bytes.lastIndexOf("IEND") - 4
    const comment = Buffer.concat([latin1("Comment\0"), Buffer.alloc(size - bytes.length - 12 - 8, "a")])
    return Buffer.concat([bytes.subarray(0, end), pngChunk("tEXt", comment), bytes.subarray(end)])
  }
  test("les plafonds sont inclus : 2 Mo de PNG et 1 Mo de MP3 passent", () => {
    const [image, audio] = [pngOf(2 * MEGABYTE), Buffer.concat([MP3, zeros(MEGABYTE - MP3.length)])]
    expect([image.length, audio.length]).toEqual([2 * MEGABYTE, MEGABYTE])
    expect(errors({ image: fileOf(image), audio: fileOf(audio) })).toEqual({})
  })
})

test("sans fichier, rien à envoyer", () => {
  expect(checked().upload("image")).toBeNull()
  expect(checked().upload("audio")).toBeNull()
})

test.each([
  ["1", true],
  ["on", true],
  [true, true],
  ["0", false],
  ["false", false],
  ["off", false],
  ["", false],
  [null, false],
])("une case envoyée %j se lit %j", (sent, expected) => {
  const dto = input({ removeImage: sent, pushRequested: sent })
  expect([dto.isRemoved("image"), dto.isPushRequested, dto.isRemoved("audio")]).toEqual([expected, expected, false])
})

test("les classes cochées : la valeur vide du groupe retirée, chacune une fois", () => {
  expect(input({ classroomPublicIds: ["", "a", "b", "a"] }).classroomPublicIds).toEqual(["a", "b"])
  expect(input({ classroomPublicIds: "a" }).classroomPublicIds).toEqual(["a"])
  expect(input().classroomPublicIds).toEqual([])
})

describe("la parution", () => {
  test("sans date, l'annonce paraît maintenant, pour 30 jours", () => {
    expect(checked()).toMatchObject({ status: "published", publicationTime: NOW, endsAt: at("2026-10-31T10:00:30") })
  })
  test("AV-02 — parue le 6 octobre, elle finit le 5 novembre", () => {
    expect(checked({}, { now: at("2026-10-06T10:15:00") }).endsAt).toEqual(at("2026-11-05T10:15:00"))
  })
  test("AV-02 — une date à venir la programme ; sa fin court depuis sa parution", () => {
    const dto = checked({ publishedAt: "2026-10-05T10:00" })
    expect(dto.errors.empty).toBe(true)
    expect(dto).toMatchObject({
      status: "scheduled",
      publicationTime: at("2026-10-05T10:00:00"),
      endsAt: at("2026-11-04T10:00:00"),
    })
  })
  test("une date dans la minute courante paraît maintenant", () => {
    const dto = checked({ publishedAt: "2026-10-01T10:00" })
    expect(dto.errors.empty).toBe(true)
    expect(dto).toMatchObject({ status: "published", publicationTime: NOW })
  })
  test.each<[string, Fields, string]>([
    ["une date passée", { publishedAt: "2026-10-01T09:59" }, "past"],
    ["une date illisible", { publishedAt: "2026-13-45T99:00" }, "invalid"],
    ["une année à cinq chiffres", { publishedAt: "99999-01-01T00:00" }, "invalid"],
    ["une année démesurée, brouillon", { commit: "draft", publishedAt: "99999999-01-01T00:00" }, "invalid"],
    ["un mot, brouillon", { commit: "draft", publishedAt: "demain" }, "invalid"],
  ])("refusée : %s", (_, fields, code) => {
    expect(errors(fields)).toEqual({ published_at: [code] })
  })
  test("AV-02 — un brouillon garde sa date, n'a pas de fin et n'est pas confronté à l'horloge", () => {
    const dto = checked({ commit: "draft", publishedAt: "2026-09-01T08:00" })
    expect(dto.errors.empty).toBe(true)
    expect(dto).toMatchObject({ status: "draft", publicationTime: at("2026-09-01T08:00:00"), endsAt: null })
    expect(checked({ commit: "draft" }).publicationTime).toBeNull()
  })
  test("AV-02 — une annonce déjà publiée garde sa date et sa fin, et reste publiée", () => {
    const [liveSince, liveUntil] = [at("2026-09-20T08:00:00"), at("2026-10-20T08:00:00")]
    const dto = checked({ commit: "draft", publishedAt: "n'importe quoi" }, { liveSince, liveUntil })
    expect(dto.errors.empty).toBe(true)
    expect(dto).toMatchObject({ status: "published", publicationTime: liveSince, endsAt: liveUntil })
  })

  // Les réponses du vrai Ruby (Time.zone.iso8601) ; null : date illisible.
  test.each([
    ["2026-10-05", "2026-10-05T00:00:00.000"],
    ["2026-10-05T10:00:15.0259", "2026-10-05T10:00:15.025"],
    ["2026-10-05T10:00+01:30", "2026-10-05T08:30:00.000"],
    ["2026-10-05T10:00+24:00", "2026-10-05T10:00:00.000"],
    ["2026-10-05T10:00+24", null],
    ["20261005T1000", "2026-10-05T10:00:00.000"],
    ["26-10-05", "2026-10-05T00:00:00.000"],
    ["69-10-05", "1969-10-05T00:00:00.000"],
    ["2026-278", "2026-10-05T00:00:00.000"],
    ["2026-366", null],
    ["2024-366", "2024-12-31T00:00:00.000"],
    ["2027-02-30T08:00", "2027-03-02T08:00:00.000"],
    ["2026-10-05T24:00", "2026-10-06T00:00:00.000"],
    ["2026-10-05T24:01", null],
    ["2026-10-05T23:59:60", "2026-10-06T00:00:00.000"],
    ["2026-W41-1", null],
    ["2026-10-05 10:00", null],
    ["2026-10-32", null],
  ])("la date %s se lit comme en Ruby", (sent, expected) => {
    const dto = checked({ commit: "draft", publishedAt: sent })
    expect(dto.errors.has("published_at") ? null : dto.publicationTime).toEqual(expected === null ? null : at(expected))
  })
})

describe("les formulaires", () => {
  test("une nouvelle annonce : la première illustration, « Ciel »", () => {
    expect(MessageInput.blank()).toMatchObject({ illustration: "info", theme: "ciel", scope: null, schoolPublicId: null })
    expect(MessageInput.blank({ schoolPublicId: "lauriers" })).toMatchObject({ scope: "school", schoolPublicId: "lauriers" })
  })
  test("une annonce existante montre ses valeurs, sa date au format du champ", () => {
    const message = new Message({
      id: 1,
      authorId: 2,
      title: "Devoirs communs",
      body: "Lundi.",
      audience: "students",
      illustration: "exam",
      status: "scheduled",
      schoolId: 10,
      publishedAt: at("2026-10-05T10:00:00"),
      endsAt: at("2026-11-04T10:00:00"),
      theme: "mangue",
      pushRequested: true,
    })
    expect(MessageInput.for(message, { schoolPublicId: "lauriers", classroomPublicIds: [], illustrationPublicId: null })).toMatchObject({
      title: "Devoirs communs",
      body: "Lundi.",
      scope: "school",
      schoolPublicId: "lauriers",
      audience: "students",
      illustration: "exam",
      theme: "mangue",
      publishedAt: "2026-10-05T10:00",
      isPushRequested: true,
    })
  })
  test("un brouillon national sans date, avec un dessin de l'équipe : son publicId est la valeur de l'illustration", () => {
    const draft = new Message({
      authorId: 2,
      title: "Rentrée",
      body: "Bientôt.",
      audience: "all",
      illustration: null,
      illustrationId: 7,
      status: "draft",
      classroomIds: [3],
    })
    const dto = MessageInput.for(draft, { schoolPublicId: null, classroomPublicIds: ["b3"], illustrationPublicId: "Bq7xK2mN9pR4sT" })
    expect(dto).toMatchObject({
      scope: "national",
      publishedAt: null,
      classroomPublicIds: ["b3"],
      illustration: "Bq7xK2mN9pR4sT",
      theme: "ciel",
    })
  })
})
