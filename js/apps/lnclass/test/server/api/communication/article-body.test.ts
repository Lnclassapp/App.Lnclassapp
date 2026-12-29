import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import { renderedArticleBody, trixHtml } from "#server/api/communication/article-body.ts"
import { withDatabase } from "../../../support/index.ts"

withDatabase()

it(
  "un article sans texte n'a pas de corps",
  inRollback(async () => {
    expect(await renderedArticleBody(null)).toBeNull()
  }),
)

const described = async (attributes: string): Promise<unknown> => {
  const html = await trixHtml(`<action-text-attachment ${attributes}></action-text-attachment>`)
  return JSON.parse(/data-trix-attachment="([^"]*)"/.exec(html)?.[1]?.replaceAll("&quot;", '"') ?? "null")
}

it(
  "une pièce jointe sans image connue garde ses attributs, typés comme Action Text",
  inRollback(async () => {
    const link = 'content-type="image/png" url="https://exemple.test/a.png" filename="2026"'
    expect(await described(`${link} filesize="12" width="640" height="480" previewable="true"`)).toEqual({
      contentType: "image/png",
      url: "https://exemple.test/a.png",
      filename: "2026",
      filesize: 12,
      width: 640,
      height: 480,
      previewable: true,
    })
    expect(await described(`${link} filesize="12 ko" width="auto" height="-1" previewable="non"`)).toEqual({
      contentType: "image/png",
      url: "https://exemple.test/a.png",
      filename: "2026",
      filesize: "12 ko",
      width: null,
      height: null,
      previewable: false,
    })
  }),
)
