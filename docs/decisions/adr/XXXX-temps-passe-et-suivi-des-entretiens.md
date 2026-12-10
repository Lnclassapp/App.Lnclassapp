# ADR-XXXX : Mesurer le temps passé par un battement du navigateur, agrégé par personne et par jour, et garder le suivi des entretiens dans `analytics`
<!-- index
titre: Temps passé et suivi des entretiens
statut: Accepté
problematique: l'équipe veut connaître le temps passé de chaque utilisateur et suivre ses entretiens, sans outil tiers ni trace de navigation
-->

| | |
|---|---|
| **Statut** | Accepté |
| **Date** | 2026-12-10 |
| **Chantier** | `docs/chantiers/utilisateurs-et-entretiens` |
| **Remplace** | — (complète ADR-0049 et ADR-0154, sans les remplacer) |
| **Remplacé par** | — |

---

## 1. Contexte et problématique

L'équipe appelle des utilisateurs pour des entretiens et veut savoir, personne par personne, combien de temps chacun passe dans l'application. La base ne le sait pas : le journal d'usage (ADR-0154) enregistre des faits (fiche lue, exercice terminé, ouverture de l'application), jamais une durée ; la page Croissance range « temps passé » dans « Non mesuré » (UDR-0175).

ADR-0049 interdit tout script, cookie ou outil de mesure tiers et exige qu'un nouvel outil de mesure **navigateur** passe par un ADR. ADR-0154 a déjà ouvert une porte étroite : le navigateur signale quelques faits (`pwa_installed`, `push_opened`) à un point d'entrée de l'application, sans corps libre. Le temps passé ne peut se mesurer que côté navigateur : le serveur ne sait pas si l'onglet est visible ni si la personne est encore devant.

Le porteur a tranché le 2026-12-10 : un battement toutes les 60 secondes quand l'onglet est visible et que la personne a interagi récemment ; seul le total de secondes par personne et par jour est gardé, aucune adresse de page ; aucun outil tiers ; compté à partir de la mise en ligne.

Le même chantier ajoute un **suivi d'entretien** (contacté, entretien fait, notes) par personne. Il faut lui trouver une table et un contexte borné.

## 2. Moteurs de décision

1. Protection des mineurs (ADR-0049) : aucune trace de navigation, aucune adresse, aucun tiers.
2. Une mesure qui sous-estime plutôt qu'elle ne surestime : plusieurs onglets, un téléphone oublié allumé, un script qui boucle ne gonflent pas le chiffre.
3. Coût réseau et serveur minimal sur Android d'entrée de gamme : une requête vide par minute au plus, une écriture SQL.
4. Effacement complet avec le compte (ADR-0151, ADR-0036).
5. Pas de nouveau contexte borné pour une table.

## 3. Options envisagées

| Option | Pourquoi elle tenait la route | Pourquoi elle a été écartée |
|---|---|---|
| A — Un fait `heartbeat` par minute dans `analytics_events` | Table et effaceur existants | 1 440 lignes par personne et par jour au pire ; gonfle le journal de 90 jours et ses rollups ; le CHECK des noms et les agrégats quotidiens devraient l'ignorer partout |
| B — Durée de session déduite côté serveur (écart entre deux requêtes) | Aucun JavaScript | Ne sait pas si l'onglet est visible ; un exercice lu sans clic ne compte pas, un onglet oublié compte ; faux dans les deux sens |
| C — Outil d'audience tiers ou auto-hébergé (Plausible, Umami) | Durées de visite prêtes | Interdit par ADR-0049 ; mesure par page, pas par personne |
| **D — Battement vide vers l'application, cumul `(personne, jour) → secondes` dans une table dédiée** | Une ligne par personne et par jour ; rien d'autre n'est gardé ; écart minimal et plafond appliqués par le serveur | Retenue |

Pour le suivi d'entretien : `crm` (relations avec les établissements, comptes et contacts d'établissement) a été envisagé ; il est écarté parce que le suivi porte sur un **utilisateur** de l'application, et que son effacement doit suivre celui des données d'usage, déjà porté par `analytics`.

## 4. Décision

> **Nous mesurons le temps passé par un battement du navigateur**, envoyé au plus toutes les 60 secondes quand l'onglet est visible (`document.visibilityState === "visible"`) et que la personne a touché l'écran, la souris, le clavier ou fait défiler la page dans les 60 dernières secondes. Le battement est un `POST /analytics/presence` **sans corps** (le serveur n'en lit aucun), avec le jeton CSRF de la page, depuis un contrôleur Stimulus servi par l'application. Il n'est posé que pour un compte connecté élève, enseignant ou direction ; l'équipe n'est pas mesurée.
>
> **Le serveur ajoute 60 secondes** au total du jour (heure d'Abidjan = UTC) de la personne, **si et seulement si** son dernier battement compté date de 50 secondes ou plus, et **plafonne** le total à 86 400 secondes. Une seule instruction SQL (`INSERT … ON CONFLICT … DO UPDATE … WHERE`) fait l'ajout, l'écart et le plafond, sans verrou applicatif.
>
> **Nous gardons une table `analytics_daily_presences`** : `user_id`, `day`, `seconds`, `last_beat_at`, unique `(user_id, day)`. Rien d'autre : ni adresse, ni agent utilisateur, ni adresse IP, ni établissement. Conservation : **90 jours**, purge quotidienne. Effacement : avec le compte, par l'effaceur des données d'usage.
>
> **Nous gardons le suivi d'entretien dans `analytics`**, table `analytics_user_interviews` : `user_id` unique, `contacted_at`, `interviewed_at`, `notes` (2 000 caractères au plus), `updated_by_id`, horodatages. Lecture et écriture : l'équipe seule (`ReadCockpitPolicy`). Effacement : avec le compte, par le même effaceur.

Garde-fous du point d'entrée (mêmes que `Analytics::BrowserEventsController`) : refus d'un appel d'un autre site (`Sec-Fetch-Site: cross-site` → 403), limite de 3 appels par minute et par compte (429), visiteur → 401, compte de l'équipe → 204 sans écriture.

## 5. Conséquences

### 🟢 Positives

- Le temps passé quitte « Non mesuré » (UDR-0175), par personne, sans tiers ni trace de navigation.
- Au plus une ligne par personne et par jour : environ 90 × utilisateurs actifs lignes, négligeable.
- Plusieurs onglets ou appareils simultanés comptent une seule fois (l'écart de 50 s est tenu par le serveur, pas par le navigateur).
- Le suivi d'entretien s'efface avec le compte sans nouveau port dans l'anonymisation.

### 🔴 Coûts consentis

- **Une requête par minute** et par personne active ; sur 3G, environ 1 Ko aller-retour par minute.
- **Sous-estimation assumée** : lire une fiche longue sans toucher l'écran plus d'une minute ne compte pas ; hors ligne, rien ne compte ; l'application Android compte seulement si sa vue web exécute le JavaScript de la page (c'est le cas aujourd'hui).
- **Granularité de 60 s** : une visite de 20 secondes compte 0 ou 60 s.
- **Pas d'historique** avant la mise en ligne, et 90 jours au plus après.
- Le contexte `analytics` porte désormais une donnée saisie par l'équipe (les notes) : elle est lue par l'équipe seule et n'entre dans aucun agrégat.
- Un écart de comptage entre deux appareils (deux battements à 30 s d'intervalle sur deux téléphones) compte une seule minute : c'est voulu (le temps humain, pas le temps machine).

## 6. Notes d'implémentation

```ruby
# app/infrastructure/repositories/analytics/presence_repository.rb — une seule instruction
INSERT INTO analytics_daily_presences (user_id, day, seconds, last_beat_at)
VALUES ($1, $2, 60, $3)
ON CONFLICT (user_id, day) DO UPDATE
  SET seconds = LEAST(analytics_daily_presences.seconds + 60, 86400), last_beat_at = EXCLUDED.last_beat_at
  WHERE analytics_daily_presences.last_beat_at <= EXCLUDED.last_beat_at - INTERVAL '50 seconds'
    AND analytics_daily_presences.seconds < 86400
```

```js
// app/javascript/controllers/presence_controller.js — rien n'est lu de la page, rien n'est envoyé d'autre
if (document.visibilityState === "visible" && Date.now() - this.lastInteraction < 60_000) {
  fetch(this.urlValue, { method: "POST", headers: { "X-CSRF-Token": token }, credentials: "same-origin", keepalive: true }).catch(() => {})
}
```

Le `catch` vide est voulu : un battement perdu est une minute non comptée, jamais une erreur à montrer (§5, sous-estimation assumée).

## 7. Comment vérifier que la décision est respectée

- `test/infrastructure/repositories/analytics/presence_repository_test.rb` : écart de 50 s, plafond, une ligne par jour.
- `test/controllers/analytics/presences_controller_test.rb` : 401, 204 équipe, 403 autre site, 429, corps ignoré (aucune colonne d'adresse n'existe).
- `test/infrastructure/repositories/analytics/usage_data_eraser_test.rb` : temps passé et suivi effacés.
- `test/jobs/analytics/purge_presences_job_test.rb` : 90 jours.
- Le test CSP existant (ADR-0049) continue de refuser toute ressource tierce.
