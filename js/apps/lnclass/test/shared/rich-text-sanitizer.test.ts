import { readdirSync, readFileSync } from "node:fs"
import { keyGenerator, messageVerifier } from "@lnclass/rails-compat"
import { describe, expect, it } from "vitest"
import { actionTextHtml, RichTextSanitizer } from "#server/infrastructure/shared/rich-text-sanitizer.ts"

// Produits par Rails 8.1 (Nokogiri 1.19, Loofah 2.25) : RichTextSanitizer.call(input), puis ActionText::Content.new(output).to_html
// quand « body » diffère. « article » : image_ids: Set[12, 13]. Des entrées écrites à la main, puis du HTML tiré au hasard.
type Vector = { input: string; article?: true; raises?: true; output?: string; body?: string }
const vectors: { secret: string; imageIds: number[]; cases: Vector[] } = JSON.parse(
  readFileSync(new URL("./rich-text-sanitizer.vectors.json", import.meta.url), "utf8"),
)
const signedGlobalIdKey = await keyGenerator(vectors.secret).generateKey("signed_global_ids")
const images = (...ids: number[]) => ({ imageIds: new Set(ids), signedGlobalIdKey })

const sgid = (id: number, { model = "Orm::ArticleImage", purpose = "attachable" } = {}): string =>
  messageVerifier(signedGlobalIdKey, { encoding: "base64url-padded" }).generate(`gid://app-lnclassapp/${model}/${id}?expires_in`, {
    purpose,
  })
const attachment = (id: number, extra = "", content = ""): string =>
  `<action-text-attachment sgid="${sgid(id)}" content-type="image/webp" width="1600" height="900"${extra}>${content}</action-text-attachment>`

describe("égalité avec Ruby", () => {
  it.each(vectors.cases.map((vector, index) => ({ index, title: vector.input.slice(0, 60), ...vector })))("$index : $title", (vector) => {
    const call = () => RichTextSanitizer.call(vector.input, vector.article ? images(...vectors.imageIds) : undefined)
    if (vector.raises) return expect(call).toThrow(RangeError)
    expect(call()).toBe(vector.output)
    expect(actionTextHtml(vector.output ?? "")).toBe(vector.body ?? vector.output)
  })
})

describe("RichTextSanitizer", () => {
  const dirty = `<p onclick="x()">A<script>alert(1)</script></p><a href="javascript:alert(1)">lien</a><style>p{}</style>`

  it("retire scripts, styles, iframes, attributs on*, liens javascript: et pièces jointes", () => {
    const html = `${dirty}<iframe src="https://x.test"></iframe><action-text-attachment sgid="x"></action-text-attachment>`
    expect(RichTextSanitizer.call(html)).toBe("<p>A</p><a>lien</a>")
  })

  it("BL-15 : sans images admises, une image d'article part, un h1 reste un h1", () => {
    expect(RichTextSanitizer.call(`<h1>Titre</h1><p>a</p>${attachment(12)}`)).toBe("<h1>Titre</h1><p>a</p>")
  })

  it("garde ce que Trix produit, les liens https et le texte des formules", () => {
    const html =
      "<h1>Titre</h1><div><strong>gras</strong> <em>italique</em> $x^2$<br></div><ul><li>un</li></ul><ol><li>deux</li></ol>" +
      `<blockquote>cite</blockquote><pre>code</pre><a href="https://lnclass.test">lien</a>`
    expect(RichTextSanitizer.call(html)).toBe(html)
    expect(RichTextSanitizer.call(null)).toBeNull()
    expect(RichTextSanitizer.call("")).toBe("")
  })

  it("BL-02 : une image admise reste sans url ni href, un h1 devient un h2", () => {
    const image = attachment(12, ` url="https://ailleurs.test/x.png" href="https://x.test" onclick="x()" caption="Au tableau"`)
    expect(RichTextSanitizer.call(`<h1>Partie 1</h1><div>Texte</div>${image}`, images(12))).toBe(
      `<h2>Partie 1</h2><div>Texte</div>${attachment(12, ' caption="Au tableau"')}`,
    )
  })

  it("BL-16 : image d'un autre article, autre modèle, image distante, sgid illisible ou d'un autre usage partent", () => {
    const refused = [sgid(12, { model: "Orm::User" }), "faux", sgid(12, { purpose: "autre" })]
      .map((value) => `<action-text-attachment sgid="${value}"></action-text-attachment>`)
      .join("")
    const remote = `<action-text-attachment url="https://x.test/a.png" content-type="image/png"></action-text-attachment><img src="https://x.test/b.png"><img src="data:image/png;base64,AAAA">`
    expect(RichTextSanitizer.call(attachment(12) + attachment(99) + refused + remote, images(12))).toBe(attachment(12))
  })

  it("BL-16 : en mode article aussi, scripts et contenu glissé dans une pièce jointe partent", () => {
    const html = `${dirty}${attachment(12, "", "<script>alert(2)</script><b>b</b>")}<a href="https://lnclass.test">ok</a>`
    expect(RichTextSanitizer.call(html, images(12))).toBe(`<p>A</p><a>lien</a>${attachment(12)}<a href="https://lnclass.test">ok</a>`)
    expect(RichTextSanitizer.call(null, images())).toBeNull()
  })

  it("seuls le dépôt et le rendu des articles donnent des images admises (ADR-0105)", () => {
    const root = new URL("../../src/server/", import.meta.url)
    const callers = readdirSync(root, { recursive: true, encoding: "utf8" }).filter(
      (file) => file.endsWith(".ts") && /RichTextSanitizer\.call\([^)]*(?:imageIds|,)/.test(readFileSync(new URL(file, root), "utf8")),
    )
    // À l'écriture (dépôt) et à la lecture (rendu, qu'Action Text faisait dans Rails).
    expect(callers.toSorted()).toEqual([
      "api/communication/article-body.ts",
      "infrastructure/communication/repositories/article-repository.ts",
    ])
  })
})

describe("actionTextHtml", () => {
  it("retire les blancs des deux bouts, comme String#strip, et eux seuls", () => {
    expect(actionTextHtml(" \0\t\r\n a  b\u00a0\v\f ")).toBe("a  b&nbsp;")
    expect(actionTextHtml(" \n ")).toBe("")
  })

  it("100 000 espaces au milieu d'un texte ne bloquent pas le serveur", () => {
    const html = `<p>a${" ".repeat(100_000)}b</p>`
    const start = performance.now()
    expect(actionTextHtml(html)).toBe(html)
    expect(performance.now() - start).toBeLessThan(1000)
  })
})
