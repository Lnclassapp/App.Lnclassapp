import { describe, expect, it } from "vitest"
import { parseXml, XmlSyntaxError } from "#server/infrastructure/communication/gateways/xml-document.ts"

const nested = (depth: number) => `${"<g>".repeat(depth)}${"</g>".repeat(depth)}`
const prefixes = (count: number) => Array.from({ length: count }, (_, rank) => `xmlns:p${rank}="u"`).join(" ")
const char = (code: number) => String.fromCodePoint(code)
/** La raison du refus, ou null si le document est lu. */
const refusal = (source: string): string | null => {
  try {
    parseXml(source)
    return null
  } catch (error) {
    if (error instanceof XmlSyntaxError) return error.message
    throw error
  }
}

// Le lecteur ne récupère aucune erreur : un document qu'un navigateur lirait autrement que nous ne passe jamais.
describe("parseXml : un document mal formé est refusé, avec sa raison", () => {
  it.each<[string, string, string]>([
    ["un document vide", "", "document incomplet"],
    ["plus d'espaces de noms qu'aucun dessin n'en déclare", `<svg ${prefixes(65)}/>`, "trop d'espaces de noms"],
    [
      "les mêmes, répartis sur deux niveaux",
      `<svg ${prefixes(60)}><g xmlns:a="u" xmlns:b="u" xmlns:c="u" xmlns:d="u" xmlns:e="u"/></svg>`,
      "trop d'espaces de noms",
    ],
    ["des espaces seuls", " \n", "document incomplet"],
    ["une déclaration seule", '<?xml version="1.0"?>', "document incomplet"],
    ["une balise jamais fermée", "<svg><g></g>", "document incomplet"],
    ["une DTD", "<!DOCTYPE svg><svg/>", "balise inattendue"],
    ["une DTD et son entité", '<!DOCTYPE svg [<!ENTITY a "b">]><svg>&a;</svg>', "balise inattendue"],
    ["une DTD dans la racine", "<svg><!DOCTYPE svg></svg>", "balise inattendue"],
    ["deux racines", "<svg/><svg/>", "balise inattendue"],
    ["du texte avant la racine", "a<svg/>", "balise inattendue"],
    ["du texte après la racine", "<svg/>a", "balise inattendue"],
    ["un CDATA hors de la racine", "<![CDATA[a]]><svg/>", "balise inattendue"],
    ["une fermeture sans ouverture", "</svg>", "balise inattendue"],
    ["une fermeture de trop", "<svg/></svg>", "balise inattendue"],
    ["un nom de balise qui commence par un chiffre", "<1svg/>", "balise inattendue"],
    ["un espace avant le nom", "< svg/>", "balise inattendue"],
    ["un commentaire jamais fermé", "<svg><!-- a</svg>", "balise inattendue"],
    ["« -- » dans un commentaire", "<svg><!-- a -- b --></svg>", "balise inattendue"],
    ["un CDATA jamais fermé", "<svg><![CDATA[a</svg>", "balise inattendue"],
    ["une instruction jamais fermée", "<svg><?a b</svg>", "balise inattendue"],
    ["des balises croisées", "<svg><g><a></g></a></svg>", "balise fermante inattendue"],
    ["une fermeture d'une autre casse", "<svg></SVG>", "balise fermante inattendue"],
    ["une fermeture d'un autre préfixe", "<s:svg></svg>", "balise fermante inattendue"],
    ["« ]]> » dans un texte", "<svg>a]]>b</svg>", "]]> dans un texte"],
    ["une déclaration après un espace", ' <?xml version="1.0"?><svg/>', "déclaration XML mal placée"],
    ["une déclaration dans la racine", '<svg><?xml version="1.0"?></svg>', "déclaration XML mal placée"],
    ["une déclaration en majuscules", '<?XML version="1.0"?><svg/>', "déclaration XML mal placée"],
    ["une déclaration sans version", '<?xml encoding="UTF-8"?><svg/>', "déclaration XML mal placée"],
    ["un attribut répété", '<svg a="1" a="2"/>', "attribut répété"],
    ["un attribut répété sous l'autre guillemet", `<svg onload="1" onload='2'/>`, "attribut répété"],
    ["un attribut sans guillemets", "<svg a=1/>", "balise mal formée"],
    ["un attribut sans valeur", "<svg a/>", "balise mal formée"],
    ["un guillemet jamais fermé", '<svg a="1/>', "balise mal formée"],
    ["« < » dans un attribut", '<svg a="<"/>', "balise mal formée"],
    ["deux attributs collés", '<svg a="1"b="2"/>', "balise mal formée"],
    ["une balise coupée", "<svg", "balise mal formée"],
    ["une balise dans une balise", "<svg <g/>>", "balise mal formée"],
    ["une esperluette seule", "<svg>a & b</svg>", "référence invalide"],
    ["une esperluette seule dans un attribut", '<svg a="b&c"/>', "référence invalide"],
    ["une entité inconnue", "<svg>&nbsp;</svg>", "référence invalide"],
    ["une entité sans point-virgule", "<svg>&lt</svg>", "référence invalide"],
    ["le caractère 0 par référence", "<svg>&#0;</svg>", "référence invalide"],
    ["un caractère de commande par référence", '<svg a="&#x8;"/>', "référence invalide"],
    ["un code au-delà d'Unicode", "<svg>&#x110000;</svg>", "référence invalide"],
    ["un code immense", `<svg>&#${"9".repeat(400)};</svg>`, "référence invalide"],
    ["une moitié de paire par référence", "<svg>&#xD800;</svg>", "référence invalide"],
    ["U+FFFE par référence", "<svg>&#xFFFE;</svg>", "référence invalide"],
    ["le caractère 0", `<svg>${char(0)}</svg>`, "caractère interdit"],
    ["un caractère de commande", `<svg a="${char(8)}"/>`, "caractère interdit"],
    ["U+FFFE", `<svg>${char(0xfffe)}</svg>`, "caractère interdit"],
    ["une moitié de paire", "<svg>\uD800</svg>", "caractère interdit"],
    ["258 niveaux", nested(258), "trop de niveaux"],
  ])("%s", (_, source, reason) => {
    expect(refusal(source)).toBe(reason)
  })
})

describe("parseXml : un document bien formé est lu", () => {
  it.each<[string, string]>([
    ["257 niveaux", nested(257)],
    ["une déclaration complète", `<?xml version="1.0" encoding='UTF-8' standalone="no" ?>\n<svg/>\n`],
    ["un commentaire avant et après", "<!-- a - b --><svg/><!-- c -->"],
    ["« ]]> » dans un attribut et « < » dans un CDATA", '<svg a="]]>"><![CDATA[<g> & </a>]]></svg>'],
    ["les cinq entités et deux références", "<svg>&amp;&lt;&gt;&quot;&apos;&#233;&#x1F333;</svg>"],
    ["soixante espaces de noms", `<svg ${prefixes(60)}/>`],
    [
      "le même espace redit par chaque élément, comme certains logiciels l'écrivent",
      `<svg xmlns="u">${'<g xmlns="u"/>'.repeat(500)}</svg>`,
    ],
    ["des frères de même nom", "<svg><g/><g></g ></svg>"],
  ])("%s", (_, source) => {
    expect(refusal(source)).toBeNull()
  })

  it("rend les éléments, les attributs décodés et leurs espaces de noms ; une instruction est signalée", () => {
    const { root, hasInstructions } = parseXml('<svg xmlns="urn:a" xmlns:x="urn:b" t="1&#10;2&amp;3"><x:use x:href="#p"/><y:g/><?i?></svg>')
    expect(hasInstructions).toBe(true)
    expect(root).toEqual({
      name: "svg",
      namespace: "urn:a",
      attributes: [{ name: "t", namespace: null, value: "1\n2&3" }],
      namespaces: ["urn:a", "urn:b"],
      children: [
        { name: "use", namespace: "urn:b", attributes: [{ name: "href", namespace: "urn:b", value: "#p" }], namespaces: [], children: [] },
        { name: "y:g", namespace: null, attributes: [], namespaces: [], children: [] },
      ],
    })
    expect(parseXml("<svg/>").hasInstructions).toBe(false)
  })

  it("un espace déclaré par un élément vaut pour ses enfants, jamais pour ses frères ni pour son parent", () => {
    const { root } = parseXml('<svg xmlns:x="urn:a"><g xmlns:x="urn:b" xmlns="urn:c"><x:p/><p/></g><x:p/><p/></svg>')
    const names = root.children.flatMap((child) => [child, ...child.children]).map(({ name, namespace }) => [name, namespace])
    expect(names).toEqual([
      ["g", "urn:c"],
      ["p", "urn:b"],
      ["p", "urn:c"],
      ["p", "urn:a"],
      ["p", null],
    ])
  })
})
