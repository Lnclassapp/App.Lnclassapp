// @vitest-environment happy-dom
import { expect, it } from "vitest"
import { StudentMenu } from "#web/screens/classroom/student-menus/show.tsx"
import { one, texts } from "../communication/support.tsx"
import { renderFor } from "./student-support.tsx"

const user = {
  name: "Aya Kouassi",
  role: "student" as const,
  detail: "Tle D 1 · Lycée moderne 2",
  avatarUrl: null,
  publicId: null,
  about: null,
}
const show = (avatarUrl: string | null = null) =>
  renderFor(<StudentMenu />, { shell: { user: { ...user, avatarUrl } }, path: "/students/menu" })

it("CA-E1 : « Mon compte » en page : qui il est, ses quatre entrées et rien d'autre", async () => {
  const page = await show()
  expect(one(page, "h1").textContent).toBe("Mon compte")
  const menu = one(page, "main #student_menu")
  expect(page.querySelector("main dialog")).toBeNull()
  expect(one(menu, "[role=img][aria-label='Aya Kouassi']").textContent).toBe("AK")
  expect(texts(menu, "p")).toEqual(expect.arrayContaining(["Aya Kouassi", "Tle D 1 · Lycée moderne 2"]))
  expect(one(menu, "p.lg\\:hidden").textContent).toBe("Tle D 1 · Lycée moderne 2")
  expect([...menu.querySelectorAll("nav a.min-h-tap")].map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
    ["Mon profil", "/profile"],
    ["Mon établissement", "/students/school"],
    ["Modifier mon code secret", "/profile/pin/edit"],
  ])
  // « Mon établissement » n'est là que sur ordinateur.
  expect(one(menu, "nav li.hidden.lg\\:block a").getAttribute("href")).toBe("/students/school")
  expect(one(menu, "button[role=switch][aria-checked=false]").textContent).toContain("Mode sombre")
  const signOut = one(menu, "form[action='/session'] button[type=submit]:not(.text-error)")
  expect(signOut.textContent).toBe("Se déconnecter")
})

it("CA-E1 : avec une photo, elle se montre, et rien de plus", async () => {
  const menu = one(await show("/photo.jpg"), "main #student_menu")
  expect(one(menu, "img.ui-avatar").getAttribute("alt")).toBe("Aya Kouassi")
  expect(menu.querySelectorAll("nav li a")).toHaveLength(3)
})
