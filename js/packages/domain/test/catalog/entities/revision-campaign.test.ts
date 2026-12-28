import { describe, expect, it } from "vitest"
import { RevisionCampaign } from "../../../src/catalog/entities/revision-campaign.ts"
import { RevisionShortPath } from "../../../src/catalog/entities/revision-short-path.ts"
import { WhatsappInvite } from "../../../src/catalog/entities/whatsapp-invite.ts"

describe("RevisionShortPath", () => {
  it("normalise en minuscules, sans espace ni barre au début", () => {
    expect(RevisionShortPath.normalize("  /Revision-Fractions ")).toBe("revision-fractions")
    expect(RevisionShortPath.normalize(null)).toBe("")
  })

  it.each([
    ...["r1", "r12", "revision-fractions", "bac2027", "a"].map((path) => [path, null]),
    ...["-r1", "r1-", "r_1", "révision", "r.1", "r/1", "a--b"].map((path) => [path, "invalid"]),
    ["a".repeat(RevisionShortPath.MAX + 1), "invalid"],
    ["", "blank"],
    ...["login", "student", "teams", "r", "i", "blog", "assets", "android", "admin"].map((path) => [path, "reserved"]),
  ] as [string, string | null][])("%j : %s", (path, error) => expect(RevisionShortPath.error(path)).toBe(error))

  it.each([
    [[], "r1"],
    [["r2", "revision-fractions", "r1"], "r3"],
    [["r10", "r9", "r01x"], "r11"],
  ])("après %j, la prochaine adresse est %s", (taken, next) => expect(RevisionShortPath.nextAuto(taken)).toBe(next))
})

describe("WhatsappInvite.normalize", () => {
  const CODE = "AbCdEfGhIjKlMnOpQr1234"
  const INVITE = `https://chat.whatsapp.com/${CODE}`

  it.each([` ${INVITE} `, `https://CHAT.whatsapp.com/${CODE}?mode=r_c`])("garde %j, dans sa forme canonique", (url) =>
    expect(WhatsappInvite.normalize(url)).toBe(INVITE),
  )

  it.each([
    ...[`http://chat.whatsapp.com/${CODE}`, `https://chat.whatsapp.com.evil.com/${CODE}`, `https://evil.com/chat.whatsapp.com/${CODE}`],
    ...["https://wa.me/2250700000000", `https://user@chat.whatsapp.com/${CODE}`, `https://chat.whatsapp.com:8443/${CODE}`],
    ...[
      "https://chat.whatsapp.com/",
      "https://chat.whatsapp.com/ab",
      `${INVITE}/extra`,
      "javascript:alert(1)",
      `chat.whatsapp.com/${CODE}`,
    ],
    ...["https://chat.whatsapp.com/[invalid]", "https://chat.whatsapp.com/a b", `https:/${CODE}`, `https:${CODE}`, "", null],
  ])("refuse %j", (url) => expect(WhatsappInvite.normalize(url)).toBeNull())
})

describe("RevisionCampaign", () => {
  const campaign = (changes: Partial<ConstructorParameters<typeof RevisionCampaign>[0]>) =>
    new RevisionCampaign({
      ...{ id: 1, publicId: "c", shortPath: "r1", status: "draft", publishedAt: null, essentialId: 2, notionName: "Mitose" },
      ...{ courseName: "Génétique", levelName: "Tle", available: true, destinationId: null, destinationUrl: null },
      ...changes,
    })

  it("ouverte au public : active, notion et leçon publiées", () => {
    expect(campaign({ status: "active" }).isOpenToGuests).toBe(true)
    expect(campaign({ status: "active", available: false }).isOpenToGuests).toBe(false)
    for (const status of ["draft", "closed"] as const) expect(campaign({ status }).isOpenToGuests, status).toBe(false)
  })

  it("une adresse publiée une fois reste celle de la campagne", () =>
    expect([null, new Date(0)].map((publishedAt) => campaign({ publishedAt }).isPathEditable)).toEqual([true, false]))
})
