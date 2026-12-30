import { expect, it } from "vitest"
import type { PosterCard } from "#contracts/classroom/posters.ts"
import { Show as Poster } from "#web/screens/classroom/posters/show.tsx"
import { Show as SchoolPosters } from "#web/screens/classroom/school-posters/show.tsx"
import { page, user } from "../public-support.tsx"

const card = (index: number): PosterCard => ({
  classroomName: `Tle D ${index}`,
  schoolName: "Lycée moderne 2",
  joinUrl: `https://lnclass.test/c/jeton${index}`,
})
const teacher = { user: user("teacher") }

it("l'affiche d'une classe : son nom, l'établissement, l'adresse sans schéma, trois gestes, le retour", async () => {
  const { texts, links, count } = await page(<Poster classroomPublicId="c1" poster={card(1)} />, teacher)
  expect(texts("article h2")).toEqual(["Tle D 1"])
  expect(texts("article")[0]).toContain("Lycée moderne 2")
  expect(texts("article .font-mono")).toEqual(["lnclass.test/c/jeton1"])
  expect(count("article ol li")).toBe(3)
  expect(count("article figure[role=img][aria-label]")).toBe(1)
  expect(links('a[href="/classrooms/c1"]')).toHaveLength(1)
})

it("le kit d'un établissement : une feuille par classe, le bouton dit combien ; sans classe, ni feuille ni bouton", async () => {
  const kit = await page(<SchoolPosters schoolName="Lycée moderne 2" backHref="/schools/lm2" posters={[card(1), card(2)]} />, teacher)
  expect(kit.texts("article h2")).toEqual(["Tle D 1", "Tle D 2"])
  expect(kit.texts("button")[0]).toContain("2")
  const empty = await page(<SchoolPosters schoolName="Lycée moderne 2" backHref="/schools/lm2" posters={[]} />, teacher)
  expect(empty.count("article, button")).toBe(0)
  expect(empty.links('a[href="/schools/lm2"]')).toHaveLength(1)
})
