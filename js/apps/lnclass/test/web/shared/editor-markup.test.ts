import { describe, expect, it } from "vitest"
import { hasBlocks, plainMarkup, safeHtml, unwrapParagraph } from "#web/lib/editor-markup.ts"
import { sheetText } from "#web/screens/catalog/sheet-text-helper.ts"

const inline = (text: string) => safeHtml(text, { inline: true })
const block = (text: string) => safeHtml(text, { inline: false })

describe("le HTML de l'éditeur", () => {
  it("un paragraphe seul est déballé ; gras et italique restent", () => {
    expect(inline("<p>Le <strong>narrateur</strong> est <em>absent</em>.</p>")).toBe("Le <strong>narrateur</strong> est <em>absent</em>.")
    expect(block("<p>Oui.</p><p></p>\n")).toBe("Oui.")
  })

  it("dans un bloc : paragraphes et listes gardés, sans les retours à la ligne entre les balises", () => {
    expect(block('<p>Un.</p>\n<ul class="x">\n<li>deux</li>\n</ul>')).toBe('<p>Un.</p><ul class="list-disc pl-5"><li>deux</li></ul>')
  })

  it("dans une ligne : rien que des balises de phrase, la liste garde ses puces et ses rangs", () => {
    expect(inline("<p>Un.</p><ul><li>deux</li></ul><ol><li>trois</li><li>quatre</li></ol>")).toBe(
      '<span class="block">Un.</span><span class="block pl-2"><span class="block">• deux</span></span>' +
        '<span class="block pl-2"><span class="block">1. trois</span><span class="block">2. quatre</span></span>',
    )
  })

  it("aucun attribut ne passe, et rien d'autre que les balises admises", () => {
    const html = block('<p onclick="x()">a</p><p><img src=x onerror=1><script>alert(1)</script><a href="javascript:1">b</a></p>')
    expect(html).toBe("<p>a</p><p>&lt;img src=x onerror=1&gt;&lt;script&gt;alert(1)&lt;/script&gt;<a>b</a></p>")
  })

  it("« a < b » et les entités se lisent, les formules restent à KaTeX", () => {
    expect(inline("<p>Si a < b, alors $a<b$ et $c &lt; d$&nbsp;!</p>")).toBe("Si a &lt; b, alors $a&lt;b$ et $c &lt; d$&nbsp;!")
  })

  it("une balise mal fermée reste dans sa case", () => {
    expect(inline("</p><strong>a</br>")).toBe("<strong>a</strong>")
    expect(block("<p><em>a</p>b")).toBe("<p><em>a</em></p>b")
  })

  it("un texte sans balise de l'éditeur est échappé tel quel", () => {
    expect(inline("a < b <script>x</script> &nbsp;")).toBe("a &lt; b &lt;script&gt;x&lt;/script&gt; &amp;nbsp;")
  })

  it("le texte seul, pour un nom accessible ou une option de menu", () => {
    expect(plainMarkup("<p>Le <strong>roi</strong>&nbsp;d&#39;Abomey</p><p>part &lt;tôt&gt;.</p>")).toBe("Le roi d'Abomey part <tôt>.")
    expect(plainMarkup("a < b")).toBe("a < b")
  })

  it("se déballe avant d'être découpé ou préfixé", () => {
    expect(unwrapParagraph("<p>La ___ est là.</p>")).toBe("La ___ est là.")
    expect(unwrapParagraph("<p>a</p><p>b</p>")).toBe("<p>a</p><p>b</p>")
    expect(hasBlocks("<p>a</p>")).toBe(false)
    expect(hasBlocks("<ul><li>a</li></ul>")).toBe(true)
  })

  it("la fiche garde son balisage dans le HTML", () => {
    expect(sheetText("<p>**Gras** et *italique*, [[cle|mot]], $x*y*z$.</p>")).toBe("<b>Gras</b> et <i>italique</i>, mot, $x*y*z$.")
  })
})
