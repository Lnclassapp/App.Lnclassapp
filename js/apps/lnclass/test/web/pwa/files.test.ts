import { readFileSync } from "node:fs"
import { expect, it } from "vitest"

const file = (path: string): Buffer => readFileSync(new URL(`../../../public${path}`, import.meta.url))

it("la fiche d'application : Lnclass, en français, toute l'adresse, ouverte par /?source=app", () => {
  const { icons, ...manifest } = JSON.parse(file("/manifest.json").toString())
  expect(manifest).toMatchObject({
    name: "Lnclass",
    short_name: "Lnclass",
    lang: "fr",
    description: "Cours, exercices et suivi des classes.",
    display: "standalone",
    start_url: "/?source=app",
    scope: "/",
    id: "/",
    theme_color: "#0861e1",
    background_color: "#ffffff",
  })
  const sizes = icons.map(({ src, sizes, purpose, type }: Record<string, string>) => [src, sizes, purpose, type])
  expect(sizes).toEqual([
    ["/icon-192.png", "192x192", undefined, "image/png"],
    ["/icon.png", "512x512", undefined, "image/png"],
    ["/icon-maskable.png", "512x512", "maskable", "image/png"],
  ])
  // Largeur et hauteur d'un PNG : octets 16 à 24.
  for (const [src, declared] of sizes) expect(`${file(src).readUInt32BE(16)}x${file(src).readUInt32BE(20)}`, src).toBe(declared)
})

it("la page hors ligne : française, sans script ni adresse externe ; son style, sans police ni ressource", () => {
  const html = file("/offline.html").toString()
  for (const text of [
    '<html lang="fr"',
    "Pas de connexion · Lnclass",
    "Lnclass a besoin d'internet pour s'ouvrir. Vérifie ton réseau ou tes données mobiles, puis réessaie.",
    "Les leçons et exercices que tu as déjà ouverts restent lisibles sans connexion.",
  ])
    expect(html).toContain(text)
  expect(html).not.toMatch(/<script|https?:\/\//)
  const css = file("/offline.css").toString()
  expect(css).not.toMatch(/@font-face|@import|url\(/)
  expect(css).toMatch(/prefers-color-scheme: dark/)
})
