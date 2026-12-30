// @vitest-environment happy-dom
import { act } from "react"
import { expect, it } from "vitest"
import type { ArticleFormImage } from "#contracts/teams/articles.ts"
import { useImageAlts } from "#web/screens/communication/use-image-alts.ts"
import { ImageAltRow } from "#web/screens/teams/articles/image-alt-row.tsx"
import { mount, one, texts } from "./support.tsx"

const saved = (id: string, alt: string | null): ArticleFormImage => ({ publicId: id, sgid: `s-${id}`, url: `/${id}.png`, alt })
const uploaded = (id: string) => ({ public_id: id, sgid: `s-${id}`, url: `/${id}.png`, width: 1, height: 1 })

/** Un texte de Trix réduit à l'ordre de ses images ; `cursor` : où l'éditeur place le curseur. */
const text = { order: [] as string[], cursor: -1 }
const editor = {
  getDocument: () => ({
    getAttachments: () => text.order.map((id) => ({ getAttribute: () => `s-${id}` })),
    getRangeOfAttachment: (each: { getAttribute(name: string): string }) => {
      const position = text.order.findIndex((id) => `s-${id}` === each.getAttribute("sgid"))
      return [position, position + 1] as const
    },
  }),
  setSelectedRange: (position: number) => {
    text.cursor = position
  },
}
type Alts = ReturnType<typeof useImageAlts>
const handle: { alts?: Alts } = {}
function Panel({ images }: { images: ArticleFormImage[] }) {
  const alts = useImageAlts(images, "Image %{number} ajoutée.")
  handle.alts = alts
  return (
    <div ref={alts.container}>
      <ul>
        {alts.rows.map((image, index) => (
          <ImageAltRow
            key={image.publicId}
            image={image}
            number={index + 1}
            onDescribe={(alt) => alts.describe(image.sgid, alt)}
            onEnter={() => alts.backToText(image.sgid)}
          />
        ))}
      </ul>
    </div>
  )
}
async function panel(images: ArticleFormImage[], order: string[]) {
  Object.assign(text, { order, cursor: -1 })
  const root = await mount(<Panel images={images} />)
  const trix = Object.assign(document.createElement("trix-editor"), { editor, tabIndex: 0 })
  one(root, "div:has(> ul)").append(trix)
  const on = async <T,>(step: (alts: Alts) => T): Promise<T> => {
    let result: T | undefined
    await act(async () => {
      if (handle.alts) result = step(handle.alts)
    })
    return result as T
  }
  return { root, on, trix, shown: () => texts(root, "li:not([hidden]) label") }
}
const LABEL = "Texte de remplacement de l'image"
const ids = (root: ParentNode) => [...root.querySelectorAll("li:not([hidden])")].map((line) => line.id.replace("article_image_", ""))

it("une image envoyée ajoute sa ligne à compléter, à son rang dans le texte, et l'annonce par son numéro", async () => {
  const { root, on, shown } = await panel([saved("a", "Une salle"), saved("b", null)], ["a", "n", "b"])
  expect(await on((alts) => alts.add(uploaded("n")))).toBe("Image 2 ajoutée.")
  expect(ids(root)).toEqual(["a", "n", "b"])
  expect(shown()).toEqual([`${LABEL} 1`, `${LABEL} 2`, `${LABEL} 3`])
  const missing = (id: string) => one(root, `#article_image_${id} .ui-badge`).parentElement?.hidden === false
  expect([missing("a"), missing("n"), missing("b")]).toEqual([false, true, true])
  await on((alts) => alts.describe("s-n", "  "))
  expect(missing("n")).toBe(true)
  await on((alts) => alts.describe("s-n", "Un tableau"))
  expect(missing("n")).toBe(false)
})

it("une image retirée n'est plus envoyée ; l'annulation la rend avec son texte ; un déplacement renumérote", async () => {
  const { root, on } = await panel([saved("a", "Une salle"), saved("b", "Un cahier")], ["a", "b"])
  text.order = ["b"]
  await on((alts) => alts.hide("s-a"))
  expect(ids(root)).toEqual(["b"])
  expect(one(root, "#article_image_b [data-number]").textContent).toBe("1")
  expect(one<HTMLInputElement>(root, "#article_image_alts_a").disabled).toBe(true)
  text.order = ["b", "a"]
  await on((alts) => alts.show("s-a"))
  expect(ids(root)).toEqual(["b", "a"])
  const field = one<HTMLInputElement>(root, "#article_image_alts_a")
  expect([field.disabled, field.value]).toEqual([false, "Une salle"])
  text.order = ["a", "b"]
  await on((alts) => alts.renumber())
  expect(ids(root)).toEqual(["a", "b"])
})

it("Entrée revient au texte, juste après l'image, sans envoyer le formulaire", async () => {
  const { root, trix } = await panel([saved("a", null), saved("b", null)], ["a", "b"])
  const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
  await act(async () => one(root, "#article_image_alts_b").dispatchEvent(enter))
  expect(enter.defaultPrevented).toBe(true)
  expect([text.cursor, document.activeElement === trix]).toEqual([2, true])
})
