// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type { ClassPickerModel } from "#contracts/classroom/class-picker.ts"
import type { JoinModel } from "#contracts/classroom/joins.ts"
import type { StudentRegistrationModel } from "#contracts/classroom/student-registrations.ts"
import { ClassroomCode } from "#web/screens/classroom/classroom-codes/show.tsx"
import { JoinPage } from "#web/screens/classroom/joins/new.tsx"
import { NewStudentRegistration } from "#web/screens/classroom/student-registrations/new.tsx"
import { liveScreen, served, textOf, textsOf } from "./signup-support.tsx"

const picker: ClassPickerModel = {
  search: { chosen: { publicId: "sch_1", name: "Lycée Moderne de Cocody", drenaName: "Abidjan 1" }, result: null, term: null },
  levels: [{ slug: "3eme", name: "3ème" }],
  levelSlug: "3eme",
  classrooms: [
    { publicId: "clsA", name: "3e 1", full: false },
    { publicId: "clsB", name: "3e 2", full: true },
  ],
  classroomPublicId: null,
}
const first: StudentRegistrationModel = {
  stage: "registration",
  isEntry: false,
  linkInvalid: false,
  rateLimited: false,
  link: null,
  recap: null,
  values: { last_name: null, first_name: null, gender: null, contact: null },
  picker,
  errors: {},
}
const recap = { classroomName: "3e 2", schoolName: "Lycée Moderne de Cocody" }
const byLink: StudentRegistrationModel = {
  ...first,
  isEntry: true,
  link: { token: "abcdef012345", arrivalSource: "qr", inviteCode: null },
  recap,
  picker: null,
}
const page = (model: Partial<StudentRegistrationModel> = {}, base = first) =>
  served(<NewStudentRegistration model={{ ...base, ...model }} />)

describe("rendue par le serveur", () => {
  it("CA-C1, CA-C7 : étape 1 sur 3, l'accueil, trois étapes visibles sans JavaScript, aucun code de classe", () => {
    const html = page()
    expect(textOf(html, "#signup-step-counter")).toBe("Étape 1 sur 3")
    expect(html.querySelectorAll("#signup-progress li")).toHaveLength(3)
    expect(html.querySelectorAll("#signup-progress li.bg-brand")).toHaveLength(1)
    expect(html.querySelector("#signup-live")?.getAttribute("aria-live")).toBe("polite")
    expect(textOf(html, "#signup-welcome")).toContain("Bienvenue sur Lnclass")
    expect(textsOf(html, "h1")).toEqual(["Bienvenue sur Lnclass", "Créer ton compte élève"])
    expect(html.querySelector("#signup-back")?.hasAttribute("hidden")).toBe(true)
    expect(textsOf(html, "fieldset[data-step]:not([hidden]) > legend[tabindex='-1']")).toEqual(["Ta classe", "Toi", "Ton code secret"])
    expect(html.querySelector("[name*=join_code], [name*=link_token], #signup-cascade select, aside")).toBeNull()
  })

  it("sans JavaScript, « Chercher » part de son propre formulaire GET, jamais avec le code secret", () => {
    const html = page()
    const search = html.querySelector("form#student-signup-school")
    expect([search?.getAttribute("action"), search?.getAttribute("method")]).toEqual(["/student-signup", "get"])
    expect(html.querySelector("#school_q")?.getAttribute("form")).toBe("student-signup-school")
    const button = [...html.querySelectorAll("noscript button")].find((node) => node.textContent?.includes("Chercher"))
    expect([button?.getAttribute("form"), button?.hasAttribute("formmethod")]).toEqual(["student-signup-school", false])
  })

  it("l'aide, le logo, la connexion et les conditions sous le bouton", () => {
    const html = page()
    expect(html.querySelector("#signup-header a[href='/']")?.getAttribute("aria-label")).toBe("Lnclass, accueil")
    expect(textOf(html, "#auth-help [aria-controls=help-sheet]")).toBe("Besoin d'aide ?")
    expect(textOf(html, "#signup-signin")).toBe("Déjà un compte ? Se connecter")
    expect(textOf(html, "#student-registration-submit")).toBe("Créer mon compte")
    expect(textOf(html, "#student-registration-submit + p")).toBe(
      "En créant ton compte, tu acceptes les conditions d'utilisation et la protection des données.",
    )
    expect([...html.querySelectorAll("#student-registration-submit + p a")].map((link) => link.getAttribute("href"))).toEqual([
      "/conditions-utilisation",
      "/confidentialite",
    ])
  })

  it("le genre : deux pastilles de 44 px, de vrais radios obligatoires, relus après un refus", () => {
    const html = page({ values: { ...first.values, gender: "female" } })
    const radios = [
      ...html.querySelectorAll(
        "#student-registration-gender label.h-11 > input[type=radio][name='student_registration[gender]'][required]",
      ),
    ]
    expect(radios.map((radio) => [radio.getAttribute("value"), radio.hasAttribute("checked")])).toEqual([
      ["male", false],
      ["female", true],
    ])
    expect(textsOf(html, "#student-registration-gender label")).toEqual(["Masculin", "Féminin"])
  })

  it("CA-C8, CA-C9 : le panneau marque l'étape en cours ; sans classe trouvée, son rappel est caché", () => {
    const html = page()
    const items = [...html.querySelectorAll("#signup-panel-steps li")]
    expect(items.map((item) => item.getAttribute("aria-current"))).toEqual(["step", null, null])
    expect(items[0]?.textContent).toContain("Ta classe")
    for (const id of ["signup-panel-recap", "signup-classroom-recap"]) expect(html.getElementById(id)?.hasAttribute("hidden")).toBe(true)
    expect(textOf(html, "#signup-panel > p:last-child")).toBe("Déjà un compte ? Se connecter")
  })

  it("CA-C3 : un lien après l'entrée ouvre l'étape 2 sur 2, la classe rappelée, sans étape 1, numéro ni code", () => {
    const html = page({}, byLink)
    expect(textOf(html, "#signup-step-counter")).toBe("Étape 2 sur 2")
    expect([...html.querySelectorAll("fieldset[data-step]")].map((step) => step.getAttribute("data-step"))).toEqual(["2"])
    for (const id of ["signup-panel-recap", "signup-classroom-recap"]) {
      expect(html.getElementById(id)?.hasAttribute("hidden")).toBe(false)
      expect(textOf(html, `#${id}`)).toContain("3e 2 · Lycée Moderne de Cocody")
    }
    for (const id of ["other-classroom", "panel-other-classroom"])
      expect(html.getElementById(id)?.getAttribute("href")).toBe("/student-signup?other_classroom=1")
    expect(html.querySelector("#signup-back")?.hasAttribute("hidden")).toBe(true)
    expect(html.querySelector("#signup-welcome")?.hasAttribute("hidden")).toBe(false)
    expect(html.querySelector("#signup-signin, #signup-entry-number, input[type=tel], input[type=password]")).toBeNull()
    expect(textOf(html, "#signup-panel-steps li:first-child .sr-only:not([hidden])")).toBe("faite")
    const hidden = [...html.querySelectorAll("#student-registration-form input[type=hidden]")]
    expect(hidden.map((input) => [input.getAttribute("name"), input.getAttribute("value")])).toEqual([
      ["student_registration[link_token]", "abcdef012345"],
      ["student_registration[arrival_source]", "qr"],
      ["student_registration[invite_code]", ""],
      ["entry_mode", "1"],
    ])
  })

  it("CA-C6 : l'étape ouverte est la première qui porte une erreur ; un refus général s'y dit", () => {
    const cases: [Record<string, string[]>, string][] = [
      [{ contact: ["Pris."], pin: ["Non."] }, "Étape 2 sur 3"],
      [{ pin_confirmation: ["Différents."] }, "Étape 3 sur 3"],
      [{ classroom_public_id: ["Choisis ta classe."], pin: ["Non."] }, "Étape 1 sur 3"],
      [{ base: ["Cette classe est complète."] }, "Étape 1 sur 3"],
    ]
    for (const [errors, counter] of cases) expect(textOf(page({ errors }), "#signup-step-counter")).toBe(counter)
    const refused = page({ errors: { base: ["Cette classe est complète."], contact: ["Pris."] } })
    expect(textOf(refused, "fieldset[data-step='2'] #student-registration-refusal[role=alert][data-autofocus]")).toBe(
      "Cette classe est complète.",
    )
  })

  it("débit dépassé, à la première étape qui existe ; lien mort, à l'étape 1", () => {
    expect(textOf(page({ rateLimited: true }), "fieldset[data-step='1'] #signup-rate-limited[role=alert]")).toBe(
      "Trop de tentatives. Attends une minute, ou choisis ta classe dans la liste.",
    )
    expect(textOf(page({ rateLimited: true }, byLink), "fieldset[data-step='2'] #signup-rate-limited")).toBe(
      "Trop de tentatives. Attends une minute, puis réessaie.",
    )
    expect(textOf(page({ linkInvalid: true }), "fieldset[data-step='1'] #classroom-link-invalid[role=alert]")).toBe(
      "Ce lien n'est plus valable. Choisis ta classe.",
    )
  })

  it("chaque erreur est sous son champ, reliée ; le numéro de l'entrée, pris entre-temps, rouvre l'entrée", () => {
    const html = page({ errors: { gender: ["Choisis ton genre."], contact: ["Ce numéro est déjà utilisé."] } })
    expect(html.querySelector("#student-registration-gender")?.getAttribute("aria-describedby")).toBe("student_registration_gender_error")
    expect(html.querySelectorAll("#student-registration-gender [aria-invalid=true]")).toHaveLength(2)
    expect(textOf(html, "#student_registration_contact_error")).toBe("Ce numéro est déjà utilisé.")

    const taken = page({ errors: { contact: ["Ce numéro est déjà utilisé."] } }, byLink)
    expect(textOf(taken, "#signup-entry-number-error[role=alert]")).toBe("Ce numéro est déjà utilisé.")
    expect(taken.querySelector("#signup-entry-fix-number")?.getAttribute("href")).toBe("/student?fresh=1")
  })
})

describe("vivante", () => {
  const { start, stop, show, click, type, enter, wait, openSteps, one, reply, sent } = liveScreen()
  beforeEach(start)
  afterEach(stop)
  const screen = (model: Partial<StudentRegistrationModel> = {}, base = first) =>
    show(<NewStudentRegistration model={{ ...base, ...model }} />)
  const FIELD = "#student_registration_"
  async function fillPerson(contact = "0701020304") {
    await type(`${FIELD}last_name`, "KOUASSI")
    await type(`${FIELD}first_name`, "Aya Marie")
    await click(`${FIELD}gender_female`)
    await type(`${FIELD}contact`, contact)
  }

  it("CA-6 : une classe touchée ouvre l'étape 2, titre focalisé et annoncé ; « Retour » revient", async () => {
    await screen()
    expect(openSteps()).toEqual(["1"])
    await click(`${FIELD}classroom_public_id_clsa`)
    expect(openSteps()).toEqual(["2"])
    expect([document.activeElement?.tagName, document.activeElement?.textContent]).toEqual(["LEGEND", "Toi"])
    expect(textOf(document, "#signup-live")).toBe("Étape 2 sur 3 : Toi")
    expect([textOf(document, "#signup-step-counter"), one("#signup-back").hidden, one("#signup-welcome").hidden]).toEqual([
      "Étape 2 sur 3",
      false,
      true,
    ])
    expect(document.querySelectorAll("#signup-progress li.bg-brand")).toHaveLength(2)
    await click("#signup-back")
    expect([openSteps(), one("#signup-back").hidden]).toEqual([["1"], true])
  })

  it("CA-C4, CA-C5 : l'étape 3 s'ouvre une seconde après la dernière frappe ; « Retour » garde tout et ne repart pas seul", async () => {
    await screen()
    await click(`${FIELD}classroom_public_id_clsa`)
    await fillPerson("(+225) 07 01 02 03 04")
    expect(one<HTMLInputElement>(`${FIELD}contact`).value).toBe("0701020304")
    await wait(900)
    expect(openSteps()).toEqual(["2"])
    await wait(100)
    expect(openSteps()).toEqual(["3"])
    await click("#signup-back")
    await wait(1500)
    expect([openSteps(), one<HTMLInputElement>(`${FIELD}last_name`).value]).toEqual([["2"], "KOUASSI"])
  })

  it("CA-C4 : un numéro incomplet n'avance pas ; « Entrée » n'envoie rien avant la dernière étape", async () => {
    await screen()
    expect(await enter(`${FIELD}last_name`)).toBe(true)
    await click(`${FIELD}classroom_public_id_clsa`)
    await fillPerson("070102030")
    await wait(1500)
    expect([await enter(`${FIELD}contact`), openSteps()]).toEqual([true, ["2"]])
    await type(`${FIELD}contact`, "0701020304")
    expect([await enter(`${FIELD}contact`), openSteps()]).toEqual([true, ["3"]])
    expect(await enter(`${FIELD}pin`)).toBe(false)
  })

  it("le code secret : la concordance se dit dès 4 chiffres, et suit le premier champ", async () => {
    await screen()
    const status = () => [one("#pin_match_status").hidden, textOf(document, "#pin_match_status")]
    await type(`${FIELD}pin`, "4821")
    await type(`${FIELD}pin_confirmation`, "135")
    expect(status()).toEqual([true, ""])
    await type(`${FIELD}pin_confirmation`, "1357")
    expect(status()).toEqual([false, "Les codes ne concordent pas."])
    const field = one(`${FIELD}pin_confirmation`)
    expect([field.getAttribute("aria-invalid"), field.classList.contains("border-error")]).toEqual(["true", true])
    expect(field.getAttribute("aria-describedby")).toBe("pin_match_status")
    await type(`${FIELD}pin`, "1357")
    expect(status()).toEqual([false, "Les codes concordent."])
    expect([field.hasAttribute("aria-invalid"), field.classList.contains("border-success")]).toEqual([false, true])
  })

  it("CA-C6 : un numéro refusé rouvre l'étape 2 avec son erreur, la saisie gardée, sans que le délai en attente ne passe outre", async () => {
    await screen()
    await click(`${FIELD}classroom_public_id_clsa`)
    await fillPerson()
    await wait(1000)
    await type(`${FIELD}pin`, "4821")
    await type(`${FIELD}pin_confirmation`, "4821")
    const values = { last_name: "KOUASSI", first_name: "Aya Marie", gender: "female", contact: "0701020304" }
    reply({ ...first, values, errors: { contact: ["Ce numéro est déjà utilisé."] } }, 422)
    await click("#student-registration-submit")
    expect(sent()).toMatchObject({ ...values, classroom_public_id: "clsA", school_public_id: "sch_1", level_slug: "3eme", pin: "4821" })
    await wait(1500)
    expect([openSteps(), textOf(document, `${FIELD}contact_error`)]).toEqual([["2"], "Ce numéro est déjà utilisé."])
    expect([one<HTMLInputElement>(`${FIELD}last_name`).value, one<HTMLInputElement>(`${FIELD}pin`).value]).toEqual(["KOUASSI", ""])
    expect(document.activeElement?.id).toBe("student_registration_contact")
  })

  it("IL-05 : une classe complète à l'envoi ramène à l'étape 1, le focus à l'alerte", async () => {
    await screen()
    await click(`${FIELD}classroom_public_id_clsa`)
    reply({ ...first, errors: { base: ["Cette classe est complète."] } }, 403)
    await click("#student-registration-submit")
    expect([openSteps(), document.activeElement?.id]).toEqual([["1"], "student-registration-refusal"])
  })

  it("« Ce n'est pas ta classe ? » : après un code, l'étape 1 rouverte et le rappel caché", async () => {
    await screen({ recap, errors: { contact: ["Non."] } })
    expect([openSteps(), one("#signup-classroom-recap").hidden]).toEqual([["2"], false])
    await click("#other-classroom")
    expect([openSteps(), one("#signup-classroom-recap").hidden, one("#signup-panel-recap").hidden]).toEqual([["1"], true, true])
  })
})

describe("la carte du lien", () => {
  const preview = { classroomName: "6ème 1", schoolName: "Lycée Classique", levelName: "6ème", full: false, archived: false }
  const join: JoinModel = { stage: "join", isStudent: true, linkToken: "abcdef012345", preview, errors: {} }
  const card = (model: Partial<JoinModel> = {}) => served(<JoinPage model={{ ...join, ...model }} />)

  it("l'élève sans classe : la classe, un bouton, l'assurance dans l'infobulle", () => {
    const html = card()
    expect([textOf(html, "h1"), textOf(html, "#classroom-preview")]).toEqual([
      "Rejoindre cette classe",
      "Ta classe6ème 1 — Lycée ClassiqueNiveau : 6ème",
    ])
    expect(html.querySelector("#join-form")?.getAttribute("action")).toBe("/c/abcdef012345")
    expect(textsOf(html, "#join-form button")).toEqual(["Rejoindre cette classe"])
    expect(textOf(html, "details")).toContain("Tu gardes ton compte, tes sessions et tes médailles.")
    expect(textOf(card({ errors: { base: ["Déjà inscrit."] } }), "#join-form #join-refusal[data-autofocus]")).toBe("Déjà inscrit.")
  })

  it("complète, archivée ou trop d'ouvertures : plus de bouton pour rejoindre", () => {
    const full = card({ isStudent: false, preview: { ...preview, full: true } })
    expect([textOf(full, "h1"), textOf(full, "#classroom-full")]).toEqual(["Créer un compte élève", "Cette classe est complète."])
    const archived = card({ preview: { ...preview, archived: true } })
    expect(textOf(archived, "#classroom-archived")).toContain("Cette classe est archivée")
    expect(archived.querySelector("#choose-classroom")?.getAttribute("href")).toBe("/students/classroom/new")
    const limited = card({ preview: null })
    expect(textOf(limited, "main [role=alert]")).toContain("Trop de tentatives")
    for (const html of [full, archived, limited]) expect(html.querySelector("#join-form")).toBeNull()
    expect(limited.querySelector("#classroom-preview")).toBeNull()
  })

  it("un visiteur y trouve l'entrée, puis l'inscription", () => {
    const entry = { stage: "contact", contact: null, known: null, linkToken: "abc", preview: recap, errors: {} } as const
    expect(textOf(served(<JoinPage model={entry} />), "#student-entry-classroom")).toContain("3e 2 · Lycée Moderne de Cocody")
    expect(textOf(served(<JoinPage model={byLink} />), "#signup-classroom-recap")).toContain("3e 2")
  })
})

it("l'aperçu d'un code : trouvée, complète, inconnue, trop de tentatives", () => {
  const preview = { classroomName: "3e 2", schoolLabel: "LMC", levelName: "3ème", full: false }
  const alerts = (failed: boolean, found: typeof preview | null) =>
    textsOf(served(<ClassroomCode failed={failed} preview={found} />), "[role]")
  expect(alerts(false, preview)).toEqual(["Ta classe3e 2 · LMCNiveau : 3ème"])
  expect(alerts(false, { ...preview, full: true })[1]).toBe("Cette classe est complète.")
  expect(alerts(false, null)).toEqual(["Ce code ne correspond à aucune classe. Vérifie-le avec ton enseignant."])
  expect(alerts(true, null)).toEqual(["Trop de tentatives. Attends une minute, ou coche « Je n'ai pas de code »."])
})
