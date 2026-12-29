import { readFileSync } from "node:fs"
import { createContext, runInContext } from "node:vm"
import { expect, it, vi } from "vitest"
import { withRetry } from "../../../scripts/assets.ts"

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

it("la page hors ligne : française, sans adresse externe, un seul script, et rien dans la page que le CSP refuserait ; son style, sans police ni ressource", () => {
  const html = file("/offline.html").toString()
  for (const text of [
    '<html lang="fr"',
    "Pas de connexion · Lnclass",
    "Lnclass a besoin d'internet pour s'ouvrir. Vérifie ton réseau ou tes données mobiles, puis réessaie.",
    "Les leçons et exercices que tu as déjà ouverts restent lisibles sans connexion.",
  ])
    expect(html).toContain(text)
  expect(html).not.toMatch(/https?:\/\/| on\w+=|<style/)
  expect(html.match(/<script.*/g)).toEqual(['<script src="/offline.js" defer></script>'])
  const css = file("/offline.css").toString()
  expect(css).not.toMatch(/@font-face|@import|url\(/)
  expect(css).toMatch(/prefers-color-scheme: dark/)
})

it("la page hors ligne est celle de Rails, avec son script en plus", () => {
  const rails = readFileSync(new URL("../../../../../../public/offline.html", import.meta.url), "utf8")
  expect(file("/offline.html").toString()).toBe(withRetry(rails))
  expect(() => withRetry("<html></html>")).toThrow(/a changé de forme/)
})

it("« Retour » depuis la page hors ligne relit l'adresse : l'écran gardé s'affiche au lieu de « Pas de connexion »", () => {
  const listeners = new Map<string, () => void>()
  const reload = vi.fn()
  const addEventListener = (name: string, listener: () => void) => void listeners.set(name, listener)
  runInContext(file("/offline.js").toString(), createContext({ addEventListener, location: { reload } }))
  expect(reload).not.toHaveBeenCalled()
  listeners.get("popstate")?.()
  expect(reload).toHaveBeenCalledOnce()
})
