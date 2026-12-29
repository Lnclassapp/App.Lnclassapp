// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type { TeacherRegistrationForm } from "#contracts/identity/teacher-registrations.ts"
import { NewTeacherRegistration } from "#web/screens/identity/teacher-registrations/new.tsx"
import { liveScreen, served, textOf, textsOf } from "../classroom/signup-support.tsx"

const first: TeacherRegistrationForm = {
  stage: "registration",
  entryContact: null,
  invite: null,
  inviteInvalid: false,
  values: { contact: null, material_slug: null, last_name: null, first_name: null, gender: null },
  materials: [
    { slug: "mathematiques", name: "Mathématiques" },
    { slug: "svt", name: "SVT" },
  ],
  search: { chosen: null, result: null, term: null },
  errors: {},
}
const byLink: TeacherRegistrationForm = {
  ...first,
  invite: { token: "tok123", preview: { schoolName: "Lycée Moderne de Cocody", drenaName: "Abidjan 1" } },
  search: null,
}
const page = (model: Partial<TeacherRegistrationForm> = {}, base = first) =>
  served(<NewTeacherRegistration model={{ ...base, ...model }} />)
const step = (html: ParentNode, id: string) => {
  const found = html.querySelector(`#teacher-registration-section-${id}`)
  if (!found) throw new Error(`étape absente : ${id}`)
  return found
}

describe("rendue par le serveur", () => {
  it("trois étapes visibles sans JavaScript : numéro, code secret, profil ; l'accueil et l'aide", () => {
    const html = page()
    expect(textOf(html, "#signup-step-counter")).toBe("Étape 1 sur 3")
    expect(html.querySelectorAll("#signup-progress li.bg-brand")).toHaveLength(1)
    expect(textsOf(html, "fieldset[data-step]:not([hidden]) > legend[tabindex='-1']")).toEqual([
      "Votre numéro",
      "Choisissez votre code secret",
      "Votre profil",
    ])
    expect(textsOf(html, "h1")).toEqual(["Créer votre compte enseignant"])
    expect(textOf(html, "#signup-panel")).toBe("Bienvenue sur LnclassAssignez un exercice, voyez ce que vos élèves ont compris.")
    expect(textOf(html, "#signup-header #auth-help [aria-controls=help-sheet]")).toBe("Besoin d'aide ?")
    expect(textOf(html, "#signup-signin")).toBe("Déjà un compte ? Se connecter")
    expect(html.querySelector("#signup-back")?.hasAttribute("hidden")).toBe(true)
    expect(html.querySelector("#invite-link-invalid, #teacher-registration-refusal, #sponsor-preview, #school-preview")).toBeNull()
  })

  it("les champs de chaque étape ; le numéro dit lui-même ce qui ne va pas ; ni confirmation, ni DRENA, ni code d'établissement", () => {
    const html = page()
    const contact = html.querySelector("#teacher_registration_contact")
    expect(["type", "maxlength", "inputmode", "autocomplete", "data-invalid-message"].map((name) => contact?.getAttribute(name))).toEqual([
      "tel",
      "20",
      "numeric",
      "tel-national",
      "Saisissez un numéro ivoirien à 10 chiffres, par exemple 05 01 02 03 04.",
    ])
    expect(step(html, "security").querySelector("[name='teacher_registration[pin]']")?.getAttribute("pattern")).toBe("[0-9]{4}")
    expect([...step(html, "you").querySelectorAll("input[name], select[name]")].map((field) => field.getAttribute("name"))).toEqual([
      "school_q",
      "teacher_registration[material_slug]",
      "teacher_registration[last_name]",
      "teacher_registration[first_name]",
      "teacher_registration[gender]",
      "teacher_registration[gender]",
    ])
    expect(textsOf(html, "#teacher_registration_material_slug option")).toEqual(["Choisissez votre matière", "Mathématiques", "SVT"])
    expect(textsOf(html, "#teacher-registration-gender label")).toEqual(["M.", "Mme"])
    expect(html.querySelector("[name*=pin_confirmation], [name*=drena], [name*=join_code]")).toBeNull()
  })

  it("les conditions sous le bouton", () => {
    const html = page()
    expect(textOf(html, "#teacher-registration-submit")).toBe("Créer mon compte")
    expect(textOf(html, "#teacher-registration-submit + p")).toBe(
      "En créant votre compte, vous acceptez les conditions d'utilisation et la protection des données.",
    )
    expect([...html.querySelectorAll("#teacher-registration-submit + p a")].map((link) => link.getAttribute("href"))).toEqual([
      "/conditions-utilisation",
      "/confidentialite",
    ])
  })

  it("sans JavaScript, seule la saisie de l'établissement part en GET, jamais le code secret", () => {
    const html = page()
    const search = html.querySelector("form#teacher-signup-school")
    expect([search?.getAttribute("action"), search?.getAttribute("method"), search?.children.length]).toEqual(["/teacher-signup", "get", 0])
    expect([...html.querySelectorAll("[name][form]")].map((field) => field.getAttribute("name"))).toEqual(["school_q"])
  })

  it.each([
    [{ contact: ["Ce numéro est déjà utilisé."] }, "1"],
    [{ invite_token: ["x"], pin: ["y"] }, "1"],
    [{ pin: ["Le code secret compte 4 chiffres."] }, "2"],
    [{ base: ["Refusé."], pin: ["y"] }, "2"],
    [{ first_name: ["Saisissez votre ou vos prénoms."] }, "3"],
    [{ drena_public_id: ["x"], school_public_id: ["y"] }, "3"],
    [{ material_slug: ["x"] }, "3"],
    [{ base: ["Trop de tentatives."] }, "1"],
  ])("l'étape qui porte la première erreur se rouvre : %j → %s", (errors, open) => {
    const html = page({ errors })
    expect(textOf(html, "#signup-step-counter")).toBe(`Étape ${open} sur 3`)
    expect(html.querySelector("#signup-welcome")?.hasAttribute("hidden")).toBe(open !== "1")
  })

  it("un refus : l'erreur sous son champ, les réponses gardées, jamais le code secret", () => {
    const html = page({
      values: { contact: "0501020304", material_slug: "svt", last_name: "KOUASSI", first_name: "Aya", gender: "female" },
      errors: {
        pin: ["Le code secret compte 4 chiffres."],
        school_public_id: ["Choisissez votre établissement."],
        gender: ["Choisissez."],
      },
    })
    expect(html.querySelector<HTMLInputElement>("#teacher_registration_contact")?.getAttribute("value")).toBe("0501020304")
    expect(html.querySelector("#teacher_registration_last_name")?.getAttribute("value")).toBe("KOUASSI")
    expect(html.querySelector("#teacher_registration_material_slug option[selected]")?.getAttribute("value")).toBe("svt")
    expect(html.querySelector("[name='teacher_registration[gender]'][checked]")?.getAttribute("value")).toBe("female")
    expect(html.querySelector("[name='teacher_registration[pin]']")?.getAttribute("value") ?? "").toBe("")
    expect(textOf(html, "#teacher-registration-pin-error")).toBe("Le code secret compte 4 chiffres.")
    expect(textOf(html, "#teacher_registration_school_public_id_error")).toBe("Choisissez votre établissement.")
    expect(textOf(html, "#teacher_registration_gender_error")).toBe("Choisissez.")
  })

  it("un lien d'établissement : son nom et sa DRENA à l'étape 3, sans recherche ; la sortie vers la voie standard", () => {
    const html = page({}, byLink)
    expect(textOf(step(html, "you"), "#school-preview")).toBe(
      "Votre établissementLycée Moderne de CocodyDRENA : Abidjan 1Ce n'est pas votre établissement ? ›",
    )
    expect(html.querySelector("#other-school")?.getAttribute("href")).toBe("/teacher-signup?confirmed=1")
    expect(html.querySelector("[name='teacher_registration[invite_token]']")?.getAttribute("value")).toBe("tok123")
    expect(html.querySelector("#school_q")).toBeNull()
    expect(html.querySelector("form#teacher-signup-school")?.getAttribute("action")).toBe("/teacher-signup")
  })

  it("un parrainage : le nom du collègue à l'étape 1, l'établissement à choisir, la recherche revient au lien", () => {
    const html = page({ invite: { token: "ref456", sponsor: "Mme TRAORÉ" } })
    expect(textOf(step(html, "contact"), "#sponsor-preview")).toBe(
      "Mme TRAORÉ vous invite sur Lnclass. Vous choisirez votre établissement.",
    )
    expect(html.querySelector("form#teacher-signup-school")?.getAttribute("action")).toBe("/i/ref456")
    expect(html.querySelector("[name='teacher_registration[invite_token]']")?.getAttribute("value")).toBe("ref456")
    expect(html.querySelector("#school_q")).not.toBeNull()
  })

  it("un lien qui ne vaut plus rien le dit à la première étape qui existe", () => {
    const text = "Ce lien n'est plus valable. Choisissez votre établissement."
    expect(textOf(step(page({ inviteInvalid: true }), "contact"), "#invite-link-invalid[role=alert]")).toBe(text)
    expect(textOf(step(page({ inviteInvalid: true, entryContact: "0501020304" }), "security"), "#invite-link-invalid")).toBe(text)
  })

  it("après l'entrée : pas d'étape 1, le numéro rappelé et corrigeable", () => {
    const html = page({ entryContact: "0501020304" })
    expect(html.querySelector("#teacher-registration-section-contact, [name='teacher_registration[contact]']")).toBeNull()
    expect(textOf(html, "#signup-step-counter")).toBe("Étape 2 sur 3")
    expect(textOf(html, "#teacher-registration-number")).toBe("Votre numéro05 01 02 03 04")
    expect(html.querySelector("#teacher-registration-fix-number")?.getAttribute("href")).toBe("/teacher?fresh=1")
    expect([html.querySelector("#signup-back"), html.querySelector("#signup-welcome")].map((node) => node?.hasAttribute("hidden"))).toEqual(
      [true, false],
    )
  })

  it("après l'entrée, un numéro pris entre-temps se dit en haut de l'étape ouverte, avec le refus général", () => {
    const html = page({ entryContact: "0501020304", errors: { base: ["Refusé."], contact: ["Ce numéro est déjà utilisé."] } })
    expect(textOf(step(html, "security"), "#teacher-registration-refusal[data-autofocus]")).toBe("Refusé. et Ce numéro est déjà utilisé.")
    expect(html.querySelectorAll("#teacher-registration-refusal")).toHaveLength(1)
  })

  it("un lien ouvert trop souvent : ni étapes, ni formulaire, ni établissement", () => {
    const html = served(<NewTeacherRegistration model={{ stage: "rate_limited", errors: {} }} />)
    expect(textOf(html, "[role=alert]")).toBe("Trop de tentativesTrop de tentatives en une minute. Patientez un instant, puis réessayez.")
    expect(html.querySelector("#teacher-registration-form, #signup-step-counter, #signup-signin")).toBeNull()
    expect(html.querySelector("#signup-panel, #signup-header")).not.toBeNull()
  })
})

describe("vivante", () => {
  const screen = liveScreen()
  beforeEach(screen.start)
  afterEach(screen.stop)
  const { one, click, type, enter, openSteps } = screen
  const digits = async (pin: string) => {
    for (const digit of pin) await click(`[data-digit="${digit}"]`)
  }

  it("le numéro incomplet garde l'étape 1 ; complet, Entrée ouvre le code, puis le 4e chiffre ouvre le profil", async () => {
    await screen.show(<NewTeacherRegistration model={first} />)
    expect(openSteps()).toEqual(["1"])
    await type("#teacher_registration_contact", "0501")
    await click("#teacher-registration-continue-1")
    expect(openSteps()).toEqual(["1"])
    await type("#teacher_registration_contact", "+225 05 01 02 03 04")
    expect(one<HTMLInputElement>("#teacher_registration_contact").value).toBe("0501020304")
    expect(await enter("#teacher_registration_contact")).toBe(true)
    expect(openSteps()).toEqual(["2"])
    expect(document.activeElement?.textContent).toBe("Choisissez votre code secret")
    expect(one("#signup-welcome").hidden).toBe(true)
    await digits("2580")
    expect(openSteps()).toEqual(["3"])
    expect(textOf(document, "#signup-live")).toBe("Étape 3 sur 3 : Votre profil")
    expect(screen.fetched).not.toHaveBeenCalled()
  })

  it("« Retour » garde le code tapé ; l'envoi porte tout, sans confirmation ; un refus rouvre son étape", async () => {
    await screen.show(<NewTeacherRegistration model={{ ...byLink, values: { ...first.values, contact: "0501020304" } }} />)
    await click("#teacher-registration-continue-1")
    await digits("2580")
    await click("#signup-back")
    expect(openSteps()).toEqual(["2"])
    expect(one<HTMLInputElement>("[name='teacher_registration[pin]']").value).toBe("2580")
    await click("#teacher-registration-continue-2")
    await type("#teacher_registration_material_slug", "svt")
    await type("#teacher_registration_last_name", "KOUASSI")
    await type("#teacher_registration_first_name", "Aya")
    await click("#teacher_registration_gender_female")
    const refused = { ...byLink, values: { ...first.values, contact: "0501020304", last_name: "KOUASSI" } }
    screen.reply({ ...refused, errors: { contact: ["Ce numéro est déjà utilisé."] } }, 422)
    await click("#teacher-registration-submit")
    expect(screen.fetched.mock.lastCall?.[0]).toBe("/api/teacher-signup")
    expect(screen.sent()).toEqual({
      invite_token: "tok123",
      contact: "0501020304",
      pin: "2580",
      material_slug: "svt",
      last_name: "KOUASSI",
      first_name: "Aya",
      gender: "female",
    })
    expect(openSteps()).toEqual(["1"])
    expect(textOf(document, "#teacher_registration_contact_error")).toBe("Ce numéro est déjà utilisé.")
    expect(one<HTMLInputElement>("#teacher_registration_last_name").value).toBe("KOUASSI")
    expect(one<HTMLInputElement>("[name='teacher_registration[pin]']").value).toBe("")
  })
})
