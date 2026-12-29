import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, expect, it, vi } from "vitest"
import { bindServerRequest, type ServerRequest } from "#web/lib/server-request.ts"
import { EMPTY_SHELL } from "#web/lib/shell.ts"
import { ShellContext } from "#web/lib/shell-context.tsx"
import { loadInvitation } from "#web/screens/identity/invitations/load.ts"
import { Invitation } from "#web/screens/identity/invitations/show.tsx"
import { Code } from "#web/screens/identity/pin-recovery-codes/code.tsx"
import { NewPinReset } from "#web/screens/identity/pin-resets/new.tsx"
import { NewSchoolStaffRegistration } from "#web/screens/identity/school-staff-registrations/new.tsx"
import { BackupCodes, backupCodesFile } from "#web/screens/identity/second-factor-enrollments/backup-codes.tsx"
import { NewSecondFactorEnrollment } from "#web/screens/identity/second-factor-enrollments/new.tsx"
import { NewSecondFactor } from "#web/screens/identity/second-factors/new.tsx"
import { InvitationLink } from "#web/screens/teams/invitations/created-part.tsx"
import { NewInvitation } from "#web/screens/teams/invitations/new.tsx"

// Remplacé par vite dans l'application.
vi.stubGlobal("__ASSETS_VERSION__", "test")

const user = { name: "Équipe", role: "team" as const, detail: null, avatarUrl: null, publicId: null, about: null }
const render = (screen: ReactNode): string =>
  renderToStaticMarkup(
    <ShellContext value={{ shell: { ...EMPTY_SHELL, user }, theme: null, path: "/teams/accounts" }}>{screen}</ShellContext>,
  )
/** La balise <input> qui porte cet identifiant. */
const input = (html: string, id: string): string => html.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`))?.[0] ?? ""
const count = (html: string, text: string): number => html.split(text).length - 1

it("vérification : le code à six chiffres, ou la variante « code de secours » sans envoi automatique", () => {
  const app = render(<NewSecondFactor backup={false} />)
  expect(app).toContain('action="/identity/second-factor"')
  expect(input(app, "second_factor_code")).toMatch(/maxLength="6".*data-autofocus|data-autofocus.*maxLength="6"/)
  expect(app).toContain('href="/identity/second-factor/new?backup=1"')
  expect(app).toContain("Se déconnecter")
  const backup = render(<NewSecondFactor backup />)
  expect(input(backup, "second_factor_code")).toContain('maxLength="12"')
  expect(backup).not.toContain('role="status"')
  expect(backup).toContain('href="/identity/second-factor/new"')
})

it("activation : le QR code et le secret groupé par quatre ; le champ ne prend pas le focus", () => {
  const html = render(<NewSecondFactorEnrollment secret="ABCDEFGHIJ" qr={{ size: 21, path: "M0 0h7v1h-7z" }} />)
  expect(html).toContain('viewBox="0 0 21 21"')
  expect(html).toContain('d="M0 0h7v1h-7z"')
  expect(html).toContain(">ABCD EFGH IJ</p>")
  expect(html).not.toContain("data-autofocus=")
  expect(html).not.toContain("otpauth")
})

it("codes de secours : la liste, les trois boutons du navigateur, le fichier et la case obligatoire", () => {
  const model = { backupCodes: ["Hx3kP9wQ2m", "Zz9kP9wQ2m"], date: "2026-12-05" }
  const html = render(<BackupCodes {...model} />)
  expect(count(html, "<li")).toBe(2)
  for (const label of ["Télécharger", "Copier", "Imprimer"]) expect(html).toContain(label)
  expect(input(html, "backup_codes_kept")).toContain("required")
  expect(input(html, "backup_codes_kept")).not.toContain("name=")
  expect(backupCodesFile(model)).toBe(
    "Codes de secours Lnclass\n5 décembre 2026\nChaque code ne sert qu'une fois.\n\nHx3kP9wQ2m\nZz9kP9wQ2m",
  )
})

it("code secret oublié : les quatre champs, le code dicté tient avec son espace", () => {
  const html = render(<NewPinReset />)
  expect(html).toContain('action="/identity/pin-reset"')
  expect(input(html, "pin_reset_code")).toContain('maxLength="9"')
  for (const id of ["contact", "pin", "pin_confirmation"]) expect(input(html, `pin_reset_${id}`)).toContain("required")
  expect(html).toContain("8 chiffres, valable 15 minutes.")
  expect(html).toContain('href="/login"')
})

it("inscription de la direction : tous les champs, aucune fonction ni aucun genre choisi d'avance", () => {
  const html = render(<NewSchoolStaffRegistration />)
  for (const id of ["last_name", "first_name", "contact", "school_code", "pin", "pin_confirmation"])
    expect(input(html, `school_staff_registration_${id}`)).toContain(`name="school_staff_registration[${id}]"`)
  for (const id of ["gender_male", "gender_female", "position_head", "position_deputy", "position_educator", "position_secretary"])
    expect(input(html, `school_staff_registration_${id}`)).toMatch(/type="radio"(?!.*checked)/)
  expect(html).toContain("K7M-4QZ")
})

it("invitation : équipe ou direction selon l'établissement ; le refus de la lecture se dit dans le formulaire", () => {
  const team = render(<Invitation token="jeton" invitation={{ schoolName: null }} />)
  expect(team).toContain('action="/invitations/jeton"')
  expect(team).toContain("Créer votre compte équipe")
  expect(input(team, "invitation_last_name")).toContain("data-autofocus")
  expect(input(team, "invitation_gender_female")).toContain('name="invitation[gender]"')
  expect(team).not.toContain('role="alert"')
  const limited = render(<Invitation token="jeton" invitation={{ schoolName: "Lycée Moderne", errors: { base: ["Patientez."] } }} />)
  expect(limited).toContain("Vous rejoignez Lycée Moderne comme direction.")
  expect(limited).toContain("Patientez.")
})

it("invitation expirée : aucun formulaire, l'accueil de l'équipe et le lien vers la connexion", () => {
  const html = render(<Invitation token="jeton" invitation={{ expired: true }} />)
  expect(html).toContain('id="invitation-expired"')
  expect(html).not.toContain("<form")
  expect(html).toContain('href="/login"')
})

it("le code de récupération : à dicter, avec son heure de fin", () => {
  const issued = { name: "Awa Koné", code: "1234 5678", expiresAt: "2026-12-05T10:07:00.000Z" }
  const html = render(<Code issued={issued} onClose={() => {}} />)
  expect(html).toContain("Pour Awa Koné")
  expect(html).toContain(">1234 5678</p>")
  expect(html).toContain("Valable jusqu&#x27;à 10 h 07.")
})

it("inviter un membre : le formulaire puis le lien, affiché une seule fois", () => {
  const html = render(<NewInvitation />)
  expect(input(html, "invitation_contact")).toContain("data-autofocus")
  for (const role of ["admin", "content", "field"]) expect(input(html, `invitation_team_role_${role}`)).toContain("required")
  expect(html).toMatch(/<button[^>]*form="invitation-form"/)
  const created = render(<InvitationLink contact="01 00 00 00 09" teamRole="content" url="http://localhost/invitations/jeton" />)
  expect(created).toContain("Invitation pour le 01 00 00 00 09, rôle Contenu.")
  expect(input(created, "invitation-link")).toContain('value="http://localhost/invitations/jeton"')
})

afterEach(() => bindServerRequest(() => undefined))
it("la lecture d'un lien expiré ou limité garde l'écran et son statut ; un lien inconnu rend la page d'erreur", async () => {
  const read = async (status: number, body: object) => {
    const server = { status: 200, setCookies: [], apiFetch: async () => Response.json(body, { status }) } as Partial<ServerRequest>
    bindServerRequest(() => server as ServerRequest)
    const model = await loadInvitation("/invitations/jeton").catch((error: Error) => error.message)
    return [server.status, model]
  }
  expect(await read(200, { schoolName: null })).toEqual([200, { schoolName: null }])
  expect(await read(410, { expired: true })).toEqual([410, { expired: true }])
  expect(await read(429, { schoolName: null })).toEqual([429, { schoolName: null }])
  expect(await read(404, {})).toEqual([404, "écran 404"])
})
