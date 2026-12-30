// @vitest-environment happy-dom
import { act } from "react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { EditProfilePhoto } from "#web/screens/identity/profile-photos/edit.tsx"
import { mount, one, press, stubApi, texts } from "../communication/support.tsx"

const SIDE = 800
/** Le navigateur de l'essai : la taille décodée (null : illisible), l'opacité des pixels, le format que le canvas sait écrire. */
const browser = { side: SIDE as number | null, alpha: 255, writes: "image/webp" }
const drawn: number[][] = []

beforeEach(() => {
  Object.assign(browser, { side: SIDE, alpha: 255, writes: "image/webp" })
  drawn.length = 0
  vi.stubGlobal(
    "Image",
    class {
      src = ""
      naturalWidth = (browser.side ?? 0) * 2
      naturalHeight = browser.side ?? 0
      decode = () => (browser.side === null ? Promise.reject(new Error("illisible")) : Promise.resolve())
    },
  )
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:apercu")
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () =>
      ({
        drawImage: (_image: unknown, ...box: number[]) => drawn.push(box),
        getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, browser.alpha]) }),
        fillRect: () => {},
      }) as never,
  )
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done, type) =>
    done(new Blob(["photo"], { type: type === "image/webp" ? browser.writes : (type ?? "image/png") })),
  )
})
afterEach(() => void vi.restoreAllMocks())

async function pick(file: File) {
  const root = await mount(<EditProfilePhoto displayName="Aya Koné" photoUrl={null} />)
  const field = one(root, "input[type=file]") as HTMLInputElement
  const files = new DataTransfer()
  files.items.add(file)
  field.files = files.files
  await act(async () => {
    field.dispatchEvent(new Event("change", { bubbles: true }))
    await new Promise((resolve) => setTimeout(resolve, 10))
  })
  const refusal = one(root, "#profile_photo_photo_unreadable") as HTMLElement
  const preview = one(root, "#profile-photo-form img.object-cover") as HTMLImageElement
  return { field, refusal, preview, form: one(root, "#profile-photo-form") }
}
const photo = new File(["original"], "IMG_1.png", { type: "image/png" })

it("la photo choisie part en carré de 512 px, en WebP, et se montre avant l'envoi", async () => {
  const { field, refusal, preview, form } = await pick(photo)
  expect(field.files?.[0]).toMatchObject({ name: "photo.webp", type: "image/webp" })
  expect(drawn).toEqual([[400, 0, 800, 800, 0, 0, 512, 512]])
  expect([preview.hidden, preview.getAttribute("src"), refusal.hidden]).toEqual([false, "blob:apercu", true])
  expect(form.hasAttribute("aria-busy")).toBe(false)
})

it("un navigateur sans WebP envoie du JPEG ; une petite photo n'est pas agrandie", async () => {
  Object.assign(browser, { side: 100, writes: "image/png" })
  const { field } = await pick(photo)
  expect(field.files?.[0]).toMatchObject({ name: "photo.jpg", type: "image/jpeg" })
  expect(drawn).toEqual([[50, 0, 100, 100, 0, 0, 100, 100]])
})

it.each([{ side: 0 }, { alpha: 0 }])("une image vide (%o) est refusée ici, le champ se vide", async (empty) => {
  Object.assign(browser, empty)
  const { field, refusal, preview } = await pick(photo)
  expect([field.value, preview.hidden, refusal.hidden]).toEqual(["", true, false])
  expect(field.getAttribute("aria-invalid")).toBe("true")
  expect(field.getAttribute("aria-describedby")).toBe("profile_photo_photo_hint profile_photo_photo_unreadable")
  expect(field.validationMessage).toBe(refusal.textContent)
})

it("une image illisible ici part telle quelle : le serveur l'explique", async () => {
  browser.side = null
  const { field, refusal, preview } = await pick(photo)
  expect(field.files?.[0]?.name).toBe("IMG_1.png")
  expect([preview.hidden, refusal.hidden]).toEqual([true, true])
})

it("une photo trop lourde (413) dit pourquoi en tête du formulaire", async () => {
  const errors = { base: ["Le fichier est trop volumineux."] }
  stubApi({ "PATCH /api/profile/photo": { status: 413, body: { error: "too_large", errors } } })
  const { form } = await pick(photo)
  await press(one(document.body, "button[form=profile-photo-form]"))
  expect(texts(form, ":scope > [role=alert]")).toEqual(["Le fichier est trop volumineux."])
})
