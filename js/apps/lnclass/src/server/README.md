# Écrire une route

Un fichier `api/<contexte>/<sujet>.routes.ts` ; il est trouvé tout seul. Adresse : `/api` + celle de Rails. Exemple complet, avec son test :

```ts
// api/classroom/student-groups.routes.ts
const Input = z.object({ name: z.string().default("") }) // la forme seulement : le texte faux ou vide reste au use case (422)
export default (router: Router): void => {
  router.get("/api/groupes/:id{[0-9]+}", roles("teacher"), async (c) =>
    c.json(await new GroupQuery().call({ actor: c.var.actor, id: Number(c.req.param("id")) })),
  )
  router.post(
    "/api/groupes",
    roles("teacher"),
    rateLimit({ to: 10, withinMs: MINUTE_MS, scope: "classroom/groups", by: perAccount }),
    async (c) => {
      const input = new GroupInput(await readJson(c, Input))
      const result = await new CreateGroup({ groups: new GroupRepository(), policy: new GroupPolicy() }).call({ actor: c.var.actor, input })
      return sendResult(c, result, (group) => redirectTo(c, `/groupes/${group.id}`, { notice: t("classroom.groups.create.done") }), {
        input,
      })
    },
  )
}
// test/server/api/classroom/student-groups.test.ts
withDatabase()
beforeAll(() => testApp(routes))
it(
  "droits",
  inRollback(() => expectRights("POST /api/groupes", { visitor: 401, student: 403, teacher: 422 }, { body: {} })),
)
it(
  "crée",
  inRollback(async () =>
    expect((await (await signInAs("teacher")).post("/api/groupes", { name: "A" })).json).toMatchObject({
      redirect: expect.stringMatching("groupes"),
    }),
  ),
)
```

- **Garde**, une par route : `open()`, `sessionOnly()`, `signedIn({ pending? })`, `roles(…)`, `team()`. Oubliée : connexion exigée, et `routes.test.ts` échoue.
- **Ensuite** : `rateLimit(…)`, `secret()` (`secret_response` de Rails), `limitBody(octets)` si la route reçoit des fichiers (`FILE_BODY_BYTES`, `MAX_BODY_BYTES` ; sinon 1 Mo, posé tout seul), `alsoAtRailsPath()` (image, son, CSV : aussi sans `/api`).
- **Lire** : `readJson`, `readQuery` (forme fausse : 400), `readMultipart` (fichiers). Un paramètre d'adresse seul : `queryParam` (la dernière valeur, comme Rack) ou `presentQuery` (null s'il est vide), jamais `c.req.query`. Un champ de `permit` : `sentText`. Un caractère nul que PostgreSQL refuse répond 400 (`app.ts`), rien à faire dans la route. **Répondre** : `sendResult`, `redirectTo`, `sendInvalid`, `forbidden`, `notFound`.
- **Session** : `http/authentication.ts` (`startSession`, `terminateSession`, `redirectToHome`), `http/visit-session.ts` (entrée de l'élève, abonnement), `http/growth.ts`.
- **Services** (`infrastructure/shared/`) : `databaseCache`, `fileStore`, `attachableSgid`. **Textes** : `t`, `l` de `#i18n/server.ts`. **Journal** : `log.info("fait", { … })`, sans donnée personnelle.
- **Tâche** : `jobs/<contexte>/<sujet>.job.ts`, `export default defineJob({ name: "crm/briefing", cron: "0 3 * * *", perform })`, horaire de `config/recurring.yml` ; `enqueue("crm/briefing", payload)` après la transaction. `JOBS_ENABLED=true` l'allume : Rails doit alors être éteint. `exclusive` demande `expireInSeconds` (600 au plus) : après un arrêt brutal, sa file se libère au bout de ce délai.
- **Arrêt** (SIGTERM, ou erreur que personne n'attrape) : 20 s pour finir les requêtes et les tâches ; une tâche plus longue est écrite `job_interrupted` et repart au démarrage suivant, elle doit donc se rejouer sans dommage. Tout est fini en 25 s : **le conteneur doit laisser plus, `stop_grace_period: 40s`** (Docker : 10 s par défaut).
- **Connexions à la base**, par serveur : 10 pour le web (15 s par requête SQL), 5 pour les tâches (5 minutes), 3 pour pg-boss. Soit 18, et 36 quand deux versions se croisent ; PostgreSQL en accepte 100.
- **Réglages** : `config.ts` lit toutes les variables ; un secret absent arrête le démarrage. `PORT=4100 pnpm start` sert l'API de `pnpm dev`.
