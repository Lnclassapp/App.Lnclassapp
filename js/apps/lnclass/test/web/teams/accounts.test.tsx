import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router"
import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import type { LookupAccount } from "#contracts/teams/account-lookups.ts"
import { EMPTY_SHELL } from "#web/lib/shell.ts"
import { ShellContext } from "#web/lib/shell-context.tsx"
import { NewAccountDeletion } from "#web/screens/teams/account-deletions/new.tsx"
import { AccountLookup } from "#web/screens/teams/account-lookups/show.tsx"
import { Block } from "#web/screens/teams/deletion-requests/account-block.tsx"
import { DeletionRequests } from "#web/screens/teams/deletion-requests/index.tsx"
import { NewDeletionRequest } from "#web/screens/teams/deletion-requests/new.tsx"

// Remplacé par vite dans l'application.
vi.stubGlobal("__ASSETS_VERSION__", "test")

const user = { name: "Équipe", role: "team" as const, detail: null, avatarUrl: null, publicId: null, about: null }
async function render(screen: ReactNode): Promise<string> {
  const page = <ShellContext value={{ shell: { ...EMPTY_SHELL, user }, theme: null, path: "/teams/accounts" }}>{screen}</ShellContext>
  const router = createRouter({
    routeTree: createRootRoute({ component: () => page }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  })
  await router.load()
  return renderToStaticMarkup(<RouterProvider router={router as never} />)
}
const tag = (html: string, id: string): string => html.match(new RegExp(`<[a-z]+[^>]*\\bid="${id}"[^>]*>`))?.[0] ?? ""
const texts = (html: string, ...expected: string[]) => {
  for (const text of expected) expect(html).toContain(text)
}

const student: LookupAccount = {
  publicId: "abc",
  displayName: "Awa Koné",
  photoUrl: null,
  role: "student",
  ownAccount: false,
  classroomName: "Tle D 2",
  teamRole: null,
  secondFactorConfirmed: false,
  canIssueCode: true,
  canResetSecondFactor: false,
  canDelete: true,
}
const member: LookupAccount = {
  ...student,
  role: "team",
  classroomName: null,
  teamRole: "content",
  secondFactorConfirmed: true,
  canResetSecondFactor: true,
  canDelete: false,
}
const found = (account: LookupAccount) => render(<AccountLookup contact="0511223344" account={account} />)

describe("débloquer un compte", () => {
  it("la page demande un numéro, garde celui qui est cherché et dit quand rien n'est trouvé", async () => {
    const [empty, unknown] = [
      await render(<AccountLookup contact="" account={null} />),
      await render(<AccountLookup contact="0511223345" account={null} />),
    ]
    texts(empty, "Saisissez un numéro", 'href="/teams"', 'aria-label="Rechercher un compte"', "aria-busy:opacity-50")
    expect(empty).not.toContain("account-lookup-not-found")
    texts(tag(empty, "account_lookup_contact"), 'type="tel"', "required", "data-autofocus")
    texts(unknown, 'id="account-lookup-not-found"', "Vérifiez les 10 chiffres du numéro saisi (0511223345).")
    texts(tag(unknown, "account_lookup_contact"), 'value="0511223345"')
  })

  it("un élève : sa classe, le code, la suppression et le bloc de la demande ; pas de second facteur", async () => {
    const html = await found(student)
    texts(html, "Awa Koné", "Tle D 2", 'href="/teams/accounts/abc/deletion/new"', 'id="account_deletion_request"')
    texts(tag(html, "pin-recovery-code-form"), 'action="/accounts/abc/pin-recovery-codes"')
    for (const id of ["second-factor-reset-form", "account-second-factor"]) expect(tag(html, id)).toBe("")
    texts(await found({ ...student, classroomName: null }), "Aucune classe active")
  })

  it("un membre : son rôle, son second facteur et la réinitialisation, sans suppression", async () => {
    const html = await found(member)
    texts(html, "Contenu", "Activé", "Réinitialiser le second facteur de Awa Koné ?")
    texts(tag(html, "second-factor-reset-form"), 'action="/teams/members/abc/second-factor-reset"')
    for (const id of ["deletion/new", "account_deletion_request"]) expect(html).not.toContain(id)
    texts(await found({ ...member, secondFactorConfirmed: false }), "Non activé")
  })

  it("aucun geste sur son propre compte, ni sans droit", async () => {
    const none = { canIssueCode: false, canResetSecondFactor: false, canDelete: false }
    const [own, readOnly] = [await found({ ...member, ...none, ownAccount: true }), await found({ ...student, ...none })]
    texts(own, "Votre compte", "Vous ne pouvez pas débloquer votre propre compte")
    expect(readOnly).not.toContain("Votre compte")
    for (const html of [own, readOnly])
      for (const id of ["pin-recovery-code-form", "second-factor-reset-form", "deletion/new"]) expect(html).not.toContain(id)
  })
})

describe("suppression d'un compte élève", () => {
  it("la fenêtre dit ce qui est effacé et reprend la date de la demande enregistrée", async () => {
    const html = await render(<NewAccountDeletion publicId="abc" displayName="Awa Koné" requestedOn="2026-09-28" today="2026-10-02" />)
    texts(html, "Supprimer le compte de Awa Koné ?", "Le nom, le numéro, le code secret et la photo sont effacés", "Date de la demande")
    texts(tag(html, "account-deletion-form"), 'action="/teams/accounts/abc/deletion"')
    texts(tag(html, "account_deletion_requested_on"), 'type="date"', "required", 'max="2026-10-02"', 'value="2026-09-28"')
    const blank = await render(<NewAccountDeletion publicId="abc" displayName="Awa Koné" requestedOn={null} today="2026-10-02" />)
    expect(tag(blank, "account_deletion_requested_on")).not.toMatch(/value="\d/)
  })

  it("enregistrer une demande : la date de réception", async () => {
    const html = await render(<NewDeletionRequest publicId="abc" displayName="Awa Koné" contact={null} today="2026-10-02" />)
    texts(html, "Demande de suppression de Awa Koné", "Date de réception")
    texts(tag(html, "deletion-request-form"), 'action="/teams/accounts/abc/deletion-request"')
    texts(tag(html, "deletion_request_requested_on"), 'type="date"', "required", 'max="2026-10-02"')
  })

  it("le bloc de la fiche : enregistrer, ou la demande reçue et son annulation", async () => {
    const none = await render(<Block publicId="abc" request={null} />)
    texts(none, 'href="/teams/accounts/abc/deletion-request/new"', "Enregistrer une demande de suppression")
    const pending = await render(<Block publicId="abc" request={{ requestedOn: "2026-09-01", dueOn: "2026-10-01", stage: "late" }} />)
    texts(pending, 'id="account-deletion-request-pending"', "Demande reçue le", "En retard · à traiter avant le", "Annuler la demande")
    texts(tag(pending, "deletion-request-cancel-form"), 'action="/teams/accounts/abc/deletion-request"')
  })

  it("la liste : trois lignes puis « Voir plus », chacune menant à la fiche ; vide, elle le dit", async () => {
    const row = {
      displayName: "Yao Brou",
      contact: "0100000002",
      requestedOn: "2026-09-20",
      dueOn: "2026-10-20",
      stage: "on_time" as const,
    }
    const rows = ["a", "b", "c", "d"].map((publicId) => ({ ...row, publicId }))
    const html = await render(<DeletionRequests requests={rows} />)
    texts(html, 'href="/teams/accounts?contact=0100000002"', "Voir plus", "Reçue le")
    expect(rows.map(({ publicId }) => tag(html, `deletion_request_${publicId}`).includes("hidden"))).toEqual([false, false, false, true])
    expect(await render(<DeletionRequests requests={rows.slice(0, 3)} />)).not.toContain("Voir plus")
    texts(await render(<DeletionRequests requests={[]} />), "Aucune demande en attente")
  })
})
