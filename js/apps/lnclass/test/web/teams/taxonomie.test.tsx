import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import { EMPTY_SHELL } from "#web/lib/shell.ts"
import { ShellContext } from "#web/lib/shell-context.tsx"
import { EditClassroomPlanLine } from "#web/screens/teams/classroom-plans/edit.tsx"
import { ClassroomPlanScreen } from "#web/screens/teams/classroom-plans/show.tsx"
import { EditLevel } from "#web/screens/teams/levels/edit.tsx"
import { Levels } from "#web/screens/teams/levels/index.tsx"
import { NewLevel } from "#web/screens/teams/levels/new.tsx"
import { EditMaterial } from "#web/screens/teams/materials/edit.tsx"
import { Materials } from "#web/screens/teams/materials/index.tsx"
import { NewMaterial } from "#web/screens/teams/materials/new.tsx"
import { EditSeries } from "#web/screens/teams/series/edit.tsx"
import { SeriesScreen } from "#web/screens/teams/series/index.tsx"
import { NewSeries } from "#web/screens/teams/series/new.tsx"

// Remplacé par vite dans l'application.
vi.stubGlobal("__ASSETS_VERSION__", "test")

const user = { name: "Équipe", role: "team" as const, detail: null, avatarUrl: null, publicId: null, about: null }
const render = (screen: ReactNode): string =>
  renderToStaticMarkup(
    <ShellContext value={{ shell: { ...EMPTY_SHELL, user }, theme: null, path: "/teams/levels" }}>{screen}</ShellContext>,
  )
/** Le morceau de page d'un élément, de son identifiant à la balise fermante donnée. */
const part = (html: string, id: string, tag: string): string => {
  const start = html.indexOf(`id="${id}"`)
  expect(start, id).toBeGreaterThan(-1)
  return html.slice(start, html.indexOf(`</${tag}>`, start))
}
/** La balise <input> qui porte cet identifiant. */
const input = (html: string, id: string): string => html.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`))?.[0] ?? ""

describe("niveaux", () => {
  const level = { slug: "6eme", name: "6ème", position: 1, cycle: "first", seriesNames: [], classroomsCount: 1, coursesCount: 2 }

  it("la liste : « hors plan » pour le seul niveau sans nombre, suppression confirmée dans la page", () => {
    const html = render(
      <Levels
        levels={[
          { ...level, generatesClassrooms: true },
          { ...level, slug: "tle", name: "Tle", cycle: "second", seriesNames: ["D"], generatesClassrooms: false },
        ]}
      />,
    )
    const [sixth, tle] = [part(html, "level_6eme", "tr"), part(html, "level_tle", "tr")]
    expect(sixth).toContain("Premier cycle")
    expect(sixth).toContain("Aucune")
    expect(sixth).not.toContain("data-generation")
    expect(tle).toContain("Second cycle")
    expect(tle).toContain("Aide : Hors plan")
    expect(tle).toContain('id="delete-level-tle-form"')
    expect(tle).toContain('href="/teams/levels/tle/edit"')
    expect(html).toContain('href="/teams/classroom-plan"')
    expect(html).not.toContain("levels_empty")
    expect(render(<Levels levels={[]} />)).toContain("levels_empty")
  })

  it("les fiches : cycle coché, limites des champs, code figé", () => {
    const created = render(<NewLevel values={{ name: null, position: "2", cycle: "first" }} />)
    expect(input(created, "level_name")).toContain('maxLength="20"')
    expect(input(created, "level_position")).toContain('value="2"')
    expect(input(created, "level_position")).toContain('max="999"')
    expect(input(created, "level_cycle_first")).toContain("checked")
    expect(input(created, "level_cycle_second")).not.toContain("checked")
    expect(created).toMatch(/<button[^>]*form="level-form"/)

    const edited = render(<EditLevel slug="6eme" values={{ name: "6ème", position: "1", cycle: "first" }} />)
    expect(part(edited, "level-code", "p")).toContain("6eme</code>")
    expect(edited).toContain('action="/teams/levels/6eme"')
  })
})

describe("matières", () => {
  it("la liste : la catégorie donne le badge ; l'état vide", () => {
    const counts = { coursesCount: 1, teachersCount: 0 }
    const row = { slug: "svt", name: "SVT", shortname: "SVT", category: "science", ...counts }
    const html = render(<Materials materials={[row]} />)
    expect(part(html, "material_svt", "tr")).toContain("Sciences")
    expect(html).toContain('<div id="materials_empty"></div>')
    expect(render(<Materials materials={[]} />)).toContain("Aucune matière")
  })

  it("les fiches : aucune catégorie choisie d'avance, ni obligatoire pour le navigateur", () => {
    const html = render(<NewMaterial values={{ name: "", shortname: "", category: null }} />)
    for (const category of ["literature", "science", "other"]) {
      const radio = input(html, `material_category_${category}`)
      expect(radio).toContain('name="material[category]"')
      expect(radio).toContain('aria-describedby="material_category_hint"')
      expect(radio).not.toMatch(/checked=|required/)
    }
    const edited = render(<EditMaterial slug="svt" values={{ name: "SVT", shortname: "SVT", category: "science" }} />)
    expect(input(edited, "material_category_science")).toContain("checked=")
    expect(input(edited, "material_shortname")).toContain('maxLength="10"')
  })
})

describe("séries", () => {
  const cell = { levelSlug: "tle", levelName: "Tle", seriesSlug: "d", seriesName: "D" }
  const matrix = (linked: boolean, used: boolean) => ({
    series: [{ slug: "d", name: "D" }],
    levels: [{ slug: "tle", name: "Tle", cells: [{ ...cell, linked, used }] }],
  })
  const row = { slug: "d", name: "D", levelNames: [], classroomsCount: 0, coursesCount: 0 }

  it.each([
    [false, false, "/teams/levels/tle/series", 'aria-label="Tle × D"'],
    [true, false, "/teams/levels/tle/series/d", 'aria-label="Tle × D"'],
    [true, true, "/teams/levels/tle/series/d", 'aria-label="Tle × D, utilisé par une classe ou une fiche de cours"'],
  ])("une case (cochée %s, utilisée %s) mène à %s", (linked, used, action, label) => {
    const html = part(render(<SeriesScreen series={[row]} matrix={matrix(linked, used)} />), "level_series_tle_d", "td")
    expect(html).toContain(`action="${action}"`)
    expect(html).toContain(`aria-pressed="${linked}"`)
    expect(html).toContain(label)
    expect(html.includes('name="series_slug" value="d"')).toBe(!linked)
  })

  it("sans niveau ni série, la liste et la matrice le disent", () => {
    const html = render(<SeriesScreen series={[]} matrix={{ series: [], levels: [] }} />)
    expect(html).toContain("series_empty")
    expect(part(html, "level_series_matrix", "section")).toContain("Créez d&#x27;abord des niveaux et des séries")
  })

  it("les fiches", () => {
    expect(input(render(<NewSeries values={{ name: "" }} />), "series_name")).toContain('maxLength="10"')
    const edited = render(<EditSeries slug="d" name="D" values={{ name: "D" }} />)
    expect(edited).toContain("Modifier la série D")
    expect(edited).toContain('action="/teams/series/d"')
  })
})

describe("plan des classes", () => {
  const totals = { public: { first: 28, both: 77 }, private: { first: 12, both: 38 } }
  const line = { levelName: "Tle", levelSlug: "tle", unlinked: false }
  const d = { ...line, key: "tle_d", name: "Tle D", seriesName: "D", seriesSlug: "d", counts: { public: 6, private: 0 } }
  const a = { ...d, key: "tle_a", name: "Tle A", seriesName: "A", seriesSlug: "a", counts: { public: null, private: null } }
  const alone = { ...line, key: "1ere", name: "1ère", seriesName: null, seriesSlug: null, unlinked: true, counts: a.counts }

  it("un zéro se lit « aucune classe », un couple non défini est signalé, un niveau sans série n'a pas de menu", () => {
    const html = render(<ClassroomPlanScreen lines={[d, a, alone]} totals={totals} undefinedCount={1} />)
    expect(part(html, "classroom_plan_line_tle_d", "tr")).toContain('<span class="sr-only">aucune classe</span>')
    expect(part(html, "classroom_plan_line_tle_d", "tr")).toContain('href="/teams/classroom-plan/tle/d/edit"')
    expect(part(html, "classroom_plan_line_tle_a", "tr").match(/data-plan="undefined"/g)).toHaveLength(2)
    expect(part(html, "classroom_plan_line_1ere", "tr")).toContain('href="/teams/series"')
    expect(part(html, "classroom_plan_line_1ere", "tr")).not.toContain('role="menu"')
    expect(part(html, "classroom_plan_undefined", "div")).toContain("1 ligne")
    expect(part(html, "classroom_plan_total_public_both", "li")).toContain("77")
  })

  it("rien à signaler, ou aucun niveau", () => {
    const html = render(<ClassroomPlanScreen lines={[]} totals={totals} undefinedCount={0} />)
    expect(html).toContain('<div id="classroom_plan_undefined"></div>')
    expect(part(html, "classroom_plan_empty", "a")).toContain('href="/teams/levels"')
  })

  it("la fiche d'une ligne : bornes 0 à 30, champs vides si non définie", () => {
    const filled = render(
      <EditClassroomPlanLine name="Tle D" levelSlug="tle" seriesSlug="d" values={{ public_count: "6", private_count: "3" }} />,
    )
    const field = input(filled, "classroom_plan_line_public_count")
    for (const attribute of ['type="number"', 'value="6"', 'min="0"', 'max="30"']) expect(field).toContain(attribute)
    expect(filled).toContain('action="/teams/classroom-plan/tle/d"')
    const empty = render(
      <EditClassroomPlanLine name="6ème" levelSlug="6eme" seriesSlug={null} values={{ public_count: null, private_count: null }} />,
    )
    expect(input(empty, "classroom_plan_line_public_count")).not.toMatch(/value="[^"]/)
    expect(empty).toContain('action="/teams/classroom-plan/6eme"')
  })
})
