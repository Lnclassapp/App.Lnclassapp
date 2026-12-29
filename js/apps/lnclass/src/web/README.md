# Écrire un écran

Une adresse (`routes/`), un écran (`screens/`), son modèle (`#contracts`), ses textes (`#i18n/generated`). Les adresses sont celles de Rails.

```tsx
// routes/profile.name.edit.tsx : l'adresse /profile/name/edit
export const Route = createFileRoute("/profile/name/edit")({
  loader: ({ location }) => loadScreen<EditNameModel>(pathOf(location)), // lit GET /api/profile/name/edit
  component: () => <EditName {...Route.useLoaderData()} />,
})

// screens/identity/edit-name.tsx
import names from "#i18n/generated/identity/profile_names.ts"
const t = scope(names, "identity.profile_names.edit") // t(".title", { count }) : une clé fausse ne compile pas

export function EditName({ values }: EditNameModel) {
  return (
    <Shell title={t(".page_title")}>
      <Modal
        open
        title={t(".title")}
        documentTitle={t(".page_title")}
        footer={
          <Button type="submit" form="name-form">
            {t(".submit")}
          </Button>
        }
      >
        <ActionForm id="name-form" action="/profile/name" method="patch" scope="profile_name" values={values}>
          <Field name="last_name" label={t(".last_name")} required />
        </ActionForm>
      </Modal>
    </Shell>
  )
}
```

- **Fenêtre** : l'écran ci-dessus s'ouvre par-dessus une page avec `<Button href="/profile/name/edit" modal>` (ou `<ModalLink href>` pour un autre dessin) ; tapée dans la barre, l'adresse est une page. Rien d'autre à écrire.
- **Confirmation** dans la page : `<Modal id="supprimer" …>` et `<DropdownItem dialog="supprimer">` ou `openDialog("supprimer")`.
- **Cadre** : `Shell` (connecté ; options `navKey focus inner homeBand wave toastsBottom`), `Application` (public), `Print`.
- **Formulaire** : le corps envoyé n'a pas le préfixe `scope` : `{ "last_name": "…" }`, en multipart dès qu'un fichier est choisi ; une case vaut `"1"` ou `"0"`. Le serveur répond `{ redirect?, flash? }`, ou 422 `{ errors: { last_name: ["…"], base: ["…"] } }`. `Field` montre son erreur ; `base` se lit avec `useForm().errors`. Sans `redirect`, la page est relue.
- **Bouton seul** : `<ButtonTo action="…" method="delete" confirm={t(".confirm")}>` ; geste sur mesure : `const { run, pending, errors } = useAction()`.
- **Liens** : toujours `<A href>` ou `<Button href>`, avec l'adresse Rails en texte ; jamais `<a>`.
- **Composants** : un fichier par sujet dans `components/`, le `ui_x` de Rails est `X`, mêmes noms de props ; tous se voient sur `/design`.
- **HTML venu du serveur** : `<RichHtml html>` seulement ; texte avec formules : `<MathText>` ; figure : `<Figure>`.
- **Texte** : `t.rich(".hint", { link: <A …/> })` pour un composant dans une phrase, `useTone(t)` pour « tu » ou « vous », `l(date, "short")` pour une date.
- **Personne connectée** : `useShellUser()` ; le reste du cadre : `useShell()`.
- `pnpm dev` (l'API sur 4100), `pnpm i18n` après un changement de `config/locales`, `pnpm build` affiche le JavaScript du premier chargement de chaque écran et échoue au-dessus du plafond (`scripts/bundle-budget.ts`) : on allège l'écran ; on ne relève un plafond qu'avec sa raison.
