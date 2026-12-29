import { expect, it } from "vitest"
import { sheetText } from "#web/screens/catalog/sheet-text-helper.ts"

it.each<[title: string, given: string | null, expected: string]>([
  [
    "tout est échappé, les scripts aussi",
    '<script>alert("x")</script> & <b>b</b>',
    "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &lt;b&gt;b&lt;/b&gt;",
  ],
  ["une marque du lexique ne laisse que son mot", "Deux droites [[secantes|sécantes]] en A.", "Deux droites sécantes en A."],
  ["le mot du lexique est échappé", "[[secantes|<img src=x onerror=1>]]", "&lt;img src=x onerror=1&gt;"],
  ["gras et italique", "un **gras** et un *italique*.", "un <b>gras</b> et un <i>italique</i>."],
  [
    "une formule reste à KaTeX, sans gras ni italique",
    "Si $a*b*c$ et $\\frac{AM}{AB} < 1$ alors **oui**.",
    "Si $a*b*c$ et $\\frac{AM}{AB} &lt; 1$ alors <b>oui</b>.",
  ],
  [
    "un gras autour d'une formule",
    "est **le nombre positif dont le carré est $a*b$**. Donc",
    "est <b>le nombre positif dont le carré est $a*b$</b>. Donc",
  ],
  [
    "une formule centrée ne décale pas les dollars suivants",
    "Elle vaut $$E = m*c^2.$$ Elle se mesure en **joules** (J), avec $m$ en kg.",
    "Elle vaut $$E = m*c^2.$$ Elle se mesure en <b>joules</b> (J), avec $m$ en kg.",
  ],
  ["un dollar seul est du texte", "Prix : 5 $ et **gras**.", "Prix : 5 $ et <b>gras</b>."],
  ["rien donne une chaîne vide", null, ""],
])("%s", (_, given, expected) => {
  expect(sheetText(given)).toBe(expected)
})
