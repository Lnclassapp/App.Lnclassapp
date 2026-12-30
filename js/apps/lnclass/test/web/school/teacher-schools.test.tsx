// @vitest-environment happy-dom
import type { AnyRouter } from "@tanstack/react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { PendingAccountModel } from "#contracts/identity/pending-accounts.ts"
import type { TeacherSchoolJoinModel } from "#contracts/school/teacher-school-joins.ts"
import type { TeacherSchoolsModel } from "#contracts/school/teacher-schools.ts"
import { FrameContext } from "#web/lib/frame.ts"
import type { Role } from "#web/lib/shell.ts"
import { PendingAccount } from "#web/screens/identity/pending-accounts/show.tsx"
import { TeacherSchoolJoin } from "#web/screens/school/teacher-school-joins/new.tsx"
import { TeacherSchools } from "#web/screens/school/teacher-schools/index.tsx"
import { liveScreen, served, textOf, textsOf } from "../classroom/signup-support.tsx"

const person = (role: Role = "teacher") => ({ name: "Aya Koné", role, detail: null, avatarUrl: null, publicId: null, about: null })
const search = { chosen: null, result: null, term: null }
const lca = { publicId: "sch_a", name: "Lycée Classique d'Abidjan", sigle: "LCA", current: true }
const moderne = { publicId: "sch_b", name: "Collège Moderne", sigle: null, current: false }
const third = { publicId: "sch_c", name: "Lycée de Bouaké", sigle: "", current: false }
const schools = (rows: TeacherSchoolsModel["schools"], given: Partial<TeacherSchoolsModel> = {}): TeacherSchoolsModel => ({
  stage: "schools",
  schools: rows,
  search,
  rateLimited: false,
  errors: {},
  ...given,
})
const LIMIT = "Vous avez atteint 3 établissements."
const REFUSED = {
  title: "Votre demande n'a pas été acceptée",
  text: "Contactez l'équipe Lnclass si vous pensez qu'il s'agit d'une erreur.",
}

describe("Mes établissements", () => {
  const page = (model: TeacherSchoolsModel) => served(<TeacherSchools model={model} />, person())

  it("un seul établissement : « 1 sur 3. », en cours, sans « Retirer » ; l'ajout par la recherche", () => {
    const html = page(schools([lca]))
    expect(textOf(html, "h1 + p")).toBe("1 sur 3.")
    expect(textsOf(html, "#teacher_schools li")).toEqual(["LCAEn coursLycée Classique d'Abidjan"])
    expect(html.querySelector("#teacher_schools button, #schools_limit")).toBeNull()
    expect(textsOf(html, "#add_school h2")).toEqual(["Ajouter un établissement"])
    expect(html.querySelector("form#school-join-search")?.getAttribute("action")).toBe("/teachers/schools")
    expect(html.querySelector("#school-join-form #school_q")?.getAttribute("form")).toBe("school-join-search")
    expect(textOf(html, "#school-join-form > button")).toBe("Rejoindre l'établissement")
  })

  it("deux : « Retirer » sur chacun, confirmé, avec le nom lu et les conséquences", () => {
    const html = page(schools([lca, moderne]))
    expect(textsOf(html, "#teacher_schools button[aria-haspopup=dialog]")).toEqual([
      "Retirer Lycée Classique d'Abidjan",
      "Retirer Collège Moderne",
    ])
    expect(textOf(html, "#teacher_school_sch_b p")).toBe("Collège Moderne")
    expect(textOf(html, "#leave-school-sch_b-title")).toBe("Retirer Collège Moderne ?")
    expect(textOf(html, "#leave-school-sch_b-description")).toContain("Vos devoirs encore actifs dans ses classes seront archivés")
    expect(html.querySelector("#leave-school-sch_b")?.getAttribute("aria-describedby")).toBe("leave-school-sch_b-description")
    expect(html.querySelector("#leave-school-sch_b button[type=submit]")?.getAttribute("form")).toBe("leave-school-sch_b-form")
  })

  it("trois : le plafond se dit, l'ajout disparaît ; un ajout forcé garde son erreur", () => {
    const html = page(schools([lca, moderne, third], { search: null, errors: { base: [LIMIT] } }))
    expect(textOf(html, "#schools_limit")).toBe("3 sur 3. Retirez-en un pour en ajouter un autre.")
    expect(textOf(html, "#schools_limit_error[role=alert]")).toBe(LIMIT)
    expect(textOf(html, "#teacher_school_sch_c span[title]")).toBe("Lycée de Bouaké")
    expect(html.querySelector("#add_school, form#school-join-search")).toBeNull()
    expect(page(schools([lca, moderne, third], { search: null })).querySelector("#schools_limit_error")).toBeNull()
  })

  it("les refus de l'ajout : en tête du formulaire, sous le champ, ou trop de tentatives", () => {
    const refused = page(
      schools([lca], { errors: { base: ["Vous êtes déjà dans cet établissement."], school_public_id: ["Choisissez."] } }),
    )
    expect(textOf(refused, "#school-join-form [role=alert]")).toBe("Vous êtes déjà dans cet établissement.")
    expect(textOf(refused, "#school_join_school_public_id_error")).toBe("Choisissez.")
    const limited = page(schools([lca], { search: null, rateLimited: true }))
    expect(textOf(limited, "#add_school [role=alert]")).toBe("Trop de tentativesRéessayez dans une minute.")
    expect(limited.querySelector("#school-join-form")).toBeNull()
  })

  describe("vivante", () => {
    const screen = liveScreen()
    beforeEach(screen.start)
    afterEach(screen.stop)
    const leave = async () => {
      await screen.click("#teacher_school_sch_b button[aria-haspopup=dialog]")
      await screen.click("#leave-school-sch_b button[type=submit]")
    }
    const inPanel = (outer: Pick<AnyRouter, "invalidate">) => (
      <FrameContext value={{ outer: outer as AnyRouter, close: vi.fn(), go: vi.fn(), keeps: () => true }}>
        <TeacherSchools model={schools([lca, moderne])} />
      </FrameContext>
    )

    it.each([
      ["notice", "Vous avez quitté Collège Moderne.", "status"],
      ["alert", "Vous ne pouvez pas quitter votre seul établissement.", "alert"],
    ])("dans le panneau, le message de l'envoi se lit en tête : %s", async (kind, message, role) => {
      const invalidate = vi.fn(async () => undefined)
      await screen.show(inPanel({ invalidate }), person())
      screen.reply({ flash: { kind, message } })
      await leave()
      const [path, init] = screen.fetched.mock.lastCall ?? []
      expect([path, init.method]).toEqual(["/api/teachers/schools/sch_b", "DELETE"])
      expect(textOf(document, `p[role=${role}].rounded-ln`)).toBe(message)
      expect(invalidate).toHaveBeenCalled()
      expect(document.querySelector("dialog[open]")).toBeNull()
    })

    it("pleine page, une coupure se dit en tête et referme la confirmation ; le message d'un envoi n'y est pas répété", async () => {
      await screen.show(<TeacherSchools model={schools([lca, moderne])} />, person())
      screen.fetched.mockRejectedValueOnce(new TypeError("Failed to fetch"))
      await leave()
      expect(document.querySelector("dialog[open]")).toBeNull()
      expect(document.querySelector("p[role=alert].bg-error-soft")?.previousElementSibling).toBeNull()
      screen.reply({ flash: { kind: "notice", message: "Vous avez quitté Collège Moderne." } })
      await leave()
      expect(document.querySelector("p[role=alert].bg-error-soft, p[role=status].bg-success-soft")).toBeNull()
    })

    it("un ajout refusé redessine l'écran avec son erreur", async () => {
      await screen.show(<TeacherSchools model={schools([lca])} />, person())
      screen.reply(schools([lca], { errors: { school_public_id: ["Choisissez votre établissement."] } }), 422)
      await screen.click("#school-join-form > button")
      expect(textOf(document, "#school_join_school_public_id_error")).toBe("Choisissez votre établissement.")
    })
  })
})

describe("un lien d'invitation, déjà connecté", () => {
  const page = (model: TeacherSchoolJoinModel) => served(<TeacherSchoolJoin model={model} />, person())
  const base = { token: "tok123", errors: {} }
  const confirm = { ...base, stage: "confirm", schoolName: "Lycée de Bouaké", drenaName: "Bouaké 1", inviter: null } as const

  it.each([
    [{ ...confirm, channel: "colleague", inviter: "M. KOFFI" }, "Bouaké 1 · invité par M. KOFFI"],
    [{ ...confirm, channel: "colleague" }, "Bouaké 1 · invité par un collègue"],
    [{ ...confirm, channel: "direction" }, "Bouaké 1 · invité par la direction"],
    [{ ...confirm, channel: "team" }, "Bouaké 1 · invité par l'équipe Lnclass"],
  ] as const)("à confirmer : qui invite %#", (model, origin) => {
    const html = page(model)
    expect(textOf(html, "#join_school h1")).toBe("Rejoindre Lycée de Bouaké ?")
    expect(textOf(html, "#join_school h1 + p")).toBe(origin)
    expect(html.querySelector("#join-school-form")?.getAttribute("action")).toBe("/teachers/schools/join/tok123")
    expect(textOf(html, "#join-school-form button")).toBe("Rejoindre l'établissement")
    expect(html.querySelector("#join_school a")?.getAttribute("href")).toBe("/teachers")
  })

  it("déjà dedans : y aller", () => {
    const html = page({ ...base, stage: "already", schoolName: "Lycée de Bouaké", schoolPublicId: "sch_c" })
    expect(textOf(html, "h1")).toBe("Vous êtes déjà dans Lycée de Bouaké")
    expect(html.querySelector("#go-school-form")?.getAttribute("action")).toBe("/teachers/current-school")
    expect(html.querySelector("#go-school-form [name=school_public_id]")?.getAttribute("value")).toBe("sch_c")
  })

  it.each([
    ["limit", "Vous avez déjà 3 établissements"],
    ["sponsor", "Ce lien sert à inscrire un nouveau collègue"],
    ["invalid", "Ce lien n'est plus valable"],
  ] as const)("%s : pourquoi, et « Mes établissements »", (stage, title) => {
    const html = page({ ...base, stage })
    expect(textOf(html, "h1")).toBe(title)
    expect([...html.querySelectorAll("main a, #content a, h1 ~ div a")].map((link) => link.getAttribute("href"))).toContain(
      "/teachers/schools",
    )
    expect(html.querySelector("#join-school-form")).toBeNull()
  })
})

describe("le compte sans accueil", () => {
  const page = (model: PendingAccountModel, role: Role = "teacher") => served(<PendingAccount model={model} />, person(role))
  const actions = (html: Document) => textsOf(html, "#pending_account a, #pending_account button")

  it.each([
    ["student", "student", "Tu n'as pas encore de classe", ["Choisir ma classe", "Se déconnecter"]],
    ["former_student", "student", "Tu n'as plus de classe active", ["Choisir ma classe", "Voir mon historique", "Se déconnecter"]],
    ["teacher", "teacher", "Votre compte attend son école", ["Se déconnecter"]],
    ["other", "school_admin", "Votre compte est en attente", ["Se déconnecter"]],
  ] as const)("%s : son titre et ses issues", (who, role, title, buttons) => {
    const html = page({ stage: "waiting", who, errors: {} }, role)
    expect(textOf(html, "#pending_account h1")).toBe(title)
    expect(actions(html)).toEqual(buttons)
  })

  it.each([
    ["pending", { pendingAt: "Lycée de Bouaké" }, "Votre demande est en cours de validation"],
    ["rejected", { rejectedBy: "Lycée de Bouaké" }, REFUSED.title],
  ] as const)("demande %s : l'établissement nommé, et la recherche reste ouverte", (status, asked, title) => {
    const html = page({ stage: "school_join", rejectedBy: null, pendingAt: null, search, errors: {}, ...asked })
    expect(textOf(html, `#join_request_${status}`)).toContain(`${title}Établissement : Lycée de Bouaké.`)
    expect(actions(html)).toContain("Rejoindre cet établissement")
    expect(actions(html)).toContain("Se déconnecter")
  })

  it("une demande en attente ne fait attendre personne : son texte dit de rejoindre un établissement dès maintenant", () => {
    const html = page({ stage: "school_join", rejectedBy: null, pendingAt: "Lycée de Bouaké", search, errors: {} })
    expect(textOf(html, "#join_request_pending")).toContain("Vous pouvez aussi rejoindre un établissement dès maintenant, ci-dessous.")
    expect(textOf(html, "#join_request_pending")).not.toContain("attendez")
  })

  it("sans établissement : il cherche le sien ; un refus passé se dit au-dessus ; trop de tentatives ferme la recherche", () => {
    const join = { stage: "school_join", rejectedBy: null, pendingAt: null, search, errors: {} } as const
    const html = page(join)
    expect(textOf(html, "#pending_account h1")).toBe("Vous n'êtes rattaché à aucun établissement")
    expect(html.querySelector("form#school-join-search")?.getAttribute("action")).toBe("/account/pending")
    expect(html.querySelector("#school-join-form")?.getAttribute("action")).toBe("/account/pending/school")
    expect(textOf(html, "#school-join-form > button")).toBe("Rejoindre cet établissement")
    expect(html.querySelector("#join_request_rejected")).toBeNull()
    expect(html.querySelector("#join_request_pending")).toBeNull()
    const waiting = page({ ...join, pendingAt: "Lycée de Bouaké" })
    expect(textOf(waiting, "#join_request_pending")).toContain("Établissement : Lycée de Bouaké.")
    expect(waiting.querySelector("#school-join-form")).not.toBeNull()
    expect(textOf(page({ ...join, rejectedBy: "Lycée de Bouaké" }), "#join_request_rejected")).toBe(
      `${REFUSED.title}Établissement : Lycée de Bouaké. ${REFUSED.text}`,
    )
    const limited = page({ ...join, search: null })
    expect(textOf(limited, "[role=alert]")).toBe("Trop de tentativesRéessayez dans une minute.")
    expect(limited.querySelector("#school-join-form")).toBeNull()
  })
})
