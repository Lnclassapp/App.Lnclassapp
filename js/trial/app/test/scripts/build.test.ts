import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import { isKept, listFiles, manifest } from "../../scripts/pwa.ts"
import { extractTheme, onlyWoff2, rewriteFonts } from "../../scripts/styles.ts"

const RAILS = join(import.meta.dirname, "../../../../..")
const rails = (path: string) => readFileSync(join(RAILS, path), "utf8")

describe("la fiche de l'app", () => {
  it("s'installe : nom, adresse, icônes de 192, 512 et masquable, couleurs de Rails", () => {
    const sheet = manifest(rails("config/application.rb"))
    expect(sheet).toMatchObject({ name: "Lnclass essai", id: "/", scope: "/", display: "standalone" })
    expect(sheet.start_url.startsWith(sheet.scope)).toBe(true)
    expect(sheet.icons.map(({ sizes, purpose }) => `${sizes} ${purpose ?? ""}`.trim())).toEqual(["192x192", "512x512", "512x512 maskable"])
    // Largeur et hauteur d'un PNG : octets 16 à 23.
    for (const { src, sizes } of sheet.icons) {
      const png = readFileSync(join(RAILS, "public", src))
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(sizes)
    }
  })
  it("une couleur disparue de Rails arrête le build", () => {
    expect(() => manifest("")).toThrow("theme_color")
  })
})

describe("la liste des fichiers gardés", () => {
  const directory = mkdtempSync(join(tmpdir(), "pwa-"))
  afterAll(() => rmSync(directory, { recursive: true }))

  it("la page à « / », l'empreinte exacte, sans ce que l'élève ne lit pas", () => {
    mkdirSync(join(directory, "assets"))
    for (const name of ["index.html", "sw.js", "favicon.ico", "assets/a-1.js", "assets/KaTeX_Fraktur-Bold-x.woff2"])
      writeFileSync(join(directory, name), "abc")
    const integrity = "sha256-ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0="
    expect(listFiles(directory)).toEqual([
      { url: "/", integrity, hashed: false },
      { url: "/assets/a-1.js", integrity, hashed: true },
    ])
    expect(isKept("/assets/KaTeX_Main-Regular-x.woff2")).toBe(true)
  })
})

describe("la charte vient de Rails", () => {
  it("reprend @theme en entier et laisse le reste", () => {
    const css = rails("app/assets/stylesheets/application.tailwind.css")
    const theme = extractTheme(css)
    const block = /^@theme[^{]*\{/m.exec(css)?.[0] ?? expect.fail("pas de @theme chez Rails")
    expect(theme).toContain(block)
    const colors = (text: string) => new Set(text.match(/--color-[\w-]+(?=\s*:)/g))
    expect(colors(theme).size).toBeGreaterThan(20)
    expect(theme).toContain("@utility ui-button")
    expect(theme.length).toBeLessThan(css.length / 2)
  })
  it("sans @theme, le build s'arrête", () => {
    expect(() => extractTheme(".a { color: red }")).toThrow("@theme")
  })
  it("les polices : prises chez Rails et chez KaTeX, en woff2 seulement", () => {
    expect(rewriteFonts('src: url("/dm-sans.woff2")', "../fonts")).toBe('src: url("../fonts/dm-sans.woff2")')
    const katex = 'src:url(fonts/K-R.woff2) format("woff2"),url(fonts/K-R.woff) format("woff"),url(fonts/K-R.ttf) format("truetype")}'
    expect(onlyWoff2(katex, "f")).toBe('src:url("f/K-R.woff2") format("woff2")}')
  })
})
