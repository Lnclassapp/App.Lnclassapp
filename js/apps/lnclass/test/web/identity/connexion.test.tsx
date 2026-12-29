import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it, vi } from "vitest"
import type { SignInModel } from "#contracts/identity/sessions.ts"
import type { StudentEntryModel } from "#contracts/identity/student-entries.ts"
import studentEntries from "#i18n/generated/identity/student_entries.ts"
import { EMPTY_SHELL } from "#web/lib/shell.ts"
import { ShellContext } from "#web/lib/shell-context.tsx"
import { SignIn } from "#web/screens/identity/sessions/new.tsx"
import { StudentEntry } from "#web/screens/identity/student-entries/new.tsx"
import { phoneDigits } from "#web/screens/identity/use-phone-digits.ts"

// Remplacé par vite dans l'application.
vi.stubGlobal("__ASSETS_VERSION__", "test")

const render = (screen: ReactNode): string =>
  renderToStaticMarkup(<ShellContext value={{ shell: EMPTY_SHELL, theme: null, path: "/login" }}>{screen}</ShellContext>).replaceAll(
    "&#x27;",
    "'",
  )
const has = (html: string, id: string): boolean => html.includes(`id="${id}"`)

const known = {
  account: { publicId: "aya", firstName: "Aya", initial: "A", maskedContact: "•• •• •• •• 04" },
  others: [{ publicId: "yao", firstName: "Yao", initial: "Y", maskedContact: "•• •• •• •• 05" }],
}
const signIn = (model: Partial<SignInModel>, teacher = false) =>
  render(<SignIn model={{ stage: "contact", contact: null, known: null, wrongApp: null, errors: {}, ...model }} teacher={teacher} />)
const entry = (model: Partial<StudentEntryModel>) =>
  render(<StudentEntry model={{ stage: "contact", contact: null, known: null, linkToken: null, preview: null, errors: {}, ...model }} />)

it("connexion : le numéro seul, puis le code, puis « pas de compte »", () => {
  const contact = signIn({})
  expect(contact).toContain('name="session[contact]"')
  expect(contact).not.toContain('name="session[pin]"')
  expect(has(contact, "session-forgot-pin")).toBe(false)

  const pin = signIn({ stage: "pin", contact: "0701020304" })
  for (const id of ["session-pin-form", "session-number", "session-fix-number", "session-forgot-pin", "session-submit"])
    expect(has(pin, id), id).toBe(true)
  expect(pin).toContain('href="/login?fresh=1"')

  const none = signIn({ stage: "new_account", contact: "0701020304" })
  expect(none).toContain('href="/student"')
  expect(none).toContain('href="/teacher-signup?confirmed=1"')
  expect(none).not.toContain("<form")
})

it("connexion : numéro et code refusés ensemble, l'alerte et l'app à ouvrir", () => {
  const html = signIn({
    stage: "both",
    contact: "0701020304",
    errors: { base: ["Numéro ou code secret incorrect."] },
    wrongApp: { shell: "android_student", app: "android_teacher", url: "https://example.test/app" },
  })
  expect(html).toContain("Numéro ou code secret incorrect.")
  expect(html).toContain('value="0701020304"')
  expect(html).toContain('name="session[pin]"')
  expect(has(html, "wrong-app")).toBe(true)
  expect(html).toMatch(/href="https:\/\/example\.test\/app"[^>]*target="_blank"|target="_blank"[^>]*href="https:\/\/example\.test\/app"/)
})

it("« Je suis enseignant(e) » : le même écran, envoyé à /teacher", () => {
  expect(signIn({}, true)).toContain('action="/teacher"')
  expect(signIn({ stage: "pin", contact: "0701020304" }, true)).toContain('href="/teacher?fresh=1"')
})

it("appareil reconnu : « Bonjour Aya », les autres comptes, l'oubli ; l'élève est tutoyé", () => {
  const adult = signIn({ stage: "known", known })
  expect(adult).toContain("Bonjour Aya")
  expect(adult).toContain('name="session[device_account]" value="aya"')
  expect(adult).toContain('name="account" value="yao"')
  expect(adult).toContain('href="/login?fresh=1"')
  const student = entry({ stage: "known", known })
  expect(student).toContain('action="/student"')
  expect(student).not.toMatch(/\b(vous|votre|vos)\b/i)
  expect(adult).toMatch(/\b(vous|votre|vos)\b/i)
})

it("entrée de l'élève : la classe du lien suit toutes les étapes, au « tu »", () => {
  const link = { linkToken: "jeton", preview: { classroomName: "3e B", schoolName: "Lycée A" } }
  for (const stage of ["contact", "pin", "new_account"] as const) {
    const html = entry({ stage, contact: stage === "contact" ? null : "0701020304", ...link })
    expect(html).toContain("3e B · Lycée A")
    expect(html).toContain('name="student_entry[link_token]" value="jeton"')
    expect(html).not.toMatch(/\b(vous|votre|vos)\b/i)
    if (stage !== "contact") expect(html).toContain('href="/student?fresh=1&amp;link=jeton"')
  }
  expect(has(entry({}), "student-entry-classroom")).toBe(false)
})

it("entrée de l'élève : « Code secret oublié ? » ne suit que le code faux", () => {
  const { wrong_pin } = studentEntries.activemodel.errors.models["dtos/identity/student_entry_input"].attributes.pin
  const pin = (errors: StudentEntryModel["errors"]) => entry({ stage: "pin", contact: "0701020304", errors })
  expect(has(pin({ pin: [wrong_pin] }), "student-entry-forgot-pin")).toBe(true)
  expect(has(pin({ pin: ["Autre refus."] }), "student-entry-forgot-pin")).toBe(false)
  expect(has(pin({}), "student-entry-forgot-pin")).toBe(false)
})

it.each([
  ["07 01 02 03 04", "0701020304"],
  ["+225 07 01 02 03 04", "0701020304"],
  ["00225 0701020304", "0701020304"],
  ["070102030499", "0701020304"],
  ["abc", ""],
])("numéro : « %s » devient « %s »", (raw, digits) => {
  expect(phoneDigits(raw)).toBe(digits)
})
