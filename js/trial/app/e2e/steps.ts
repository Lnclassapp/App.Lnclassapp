import type { Page } from "playwright"
import { ACCOUNTS } from "../../api/src/seed/content.ts"

export const AWA = ACCOUNTS[0]
export const KOFFI = ACCOUNTS[1]
type Account = { contact: string; pin: string; first_name: string } | undefined

export async function signIn(page: Page, account: Account): Promise<void> {
  if (!account) throw new Error("compte absent")
  await page.locator("#contact").fill(account.contact)
  await page.getByRole("button", { name: "Continuer" }).click()
  await typePin(page, account.pin)
  await page.getByRole("heading", { name: `Bonjour ${account.first_name}` }).waitFor()
}

export async function typePin(page: Page, pin: string): Promise<void> {
  for (const digit of pin) await page.getByRole("button", { name: digit, exact: true }).click()
}

/** Le service worker tient toute l'app : à partir d'ici, elle s'ouvre sans réseau. */
export const shellReady = (page: Page) => page.evaluate(async () => void (await navigator.serviceWorker.ready))

export const openLesson = async (page: Page, title: RegExp) => {
  await page.getByRole("link", { name: title }).click()
  await page.locator(".lesson-html").waitFor()
}

export const openExercise = async (page: Page) => {
  await page.getByRole("link", { name: "Faire l'exercice" }).click()
  await page.locator("#copy-counter").waitFor()
}

/** Coche la première proposition de la première question à choix. */
export const answerOne = (page: Page) => page.locator("li[id^=question-] input[type=radio]").first().check()

export async function handIn(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Vérifier ma copie" }).click()
  await page.getByRole("button", { name: "Vérifier quand même" }).click()
  await page.locator("#copy-handed-in").waitFor()
}

/** Ce que le téléphone garde, lu dans la base elle-même. */
export const storedCopies = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ client_copy_id: string; status: string; student_public_id: string }[]>((resolve, reject) => {
        const open = indexedDB.open("lnclass-trial")
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const all = open.result.transaction("copies").objectStore("copies").getAll()
          all.onsuccess = () => {
            open.result.close()
            resolve(all.result)
          }
        }
      }),
  )

export async function until(what: string, check: () => boolean | Promise<boolean>, ms = 15_000): Promise<void> {
  const end = Date.now() + ms
  while (!(await check())) {
    if (Date.now() > end) throw new Error(`jamais arrivé : ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}
