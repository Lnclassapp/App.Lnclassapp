import { expect, test } from "vitest"
import { SignupSource } from "../../../src/classroom/entities/signup-source.ts"

test.each([
  ["un lien avec un invitant connu, sans QR", "student_invite", { via: "link", qr: false, inviterId: 7 }],
  ["un lien avec un invitant connu, même par QR", "student_invite", { via: "link", qr: true, inviterId: 7 }],
  ["un lien par QR", "qr", { via: "link", qr: true, inviterId: null }],
  ["un lien simple", "teacher_link", { via: "link", qr: false, inviterId: null }],
  ["le code, même avec un invitant ou un QR", "code", { via: "code", qr: true, inviterId: 7 }],
  ["une classe choisie, même avec un invitant ou un QR", "cold", { via: "standard", qr: true, inviterId: 7 }],
  ["aucune voie connue", "cold", { via: null, qr: false, inviterId: null }],
])("%s : %s", (_title, expected, input) => {
  expect(SignupSource.resolve(input)).toBe(expected)
})

test("les cinq origines et la marque du QR", () => {
  expect(SignupSource.ALL).toEqual(["qr", "student_invite", "teacher_link", "code", "cold"])
  expect(SignupSource.QR_TAG).toBe("qr")
})
