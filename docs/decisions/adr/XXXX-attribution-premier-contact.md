# ADR-XXXX : L'origine de la première visite est gardée dans un cookie signé au plafond des navigateurs, puis sur le compte
<!-- index
titre: Attribution au premier contact (cookie signé longue durée, puis compte)
statut: Proposé
problematique: une inscription faite plus de 30 minutes après l'arrivée perd sa source
-->

| | |
|---|---|
| **Statut** | Proposé |
| **Date** | 2026-12-02 |
| **Chantier** | `docs/chantiers/dashboard-aarrr` |
| **Remplace** | la fenêtre de 30 minutes en session Rails (PR #737) ; amende ADR-0049 §4 (« aucun cookie autre que celui de session ») |
| **Remplacé par** | — |

---

## 1. Contexte et problématique

Aujourd'hui une visite d'arrivée est notée en `growth_visits` sur cinq pages, et son identifiant gardé 30 minutes dans la session Rails. Un élève qui découvre Lnclass par un lien WhatsApp le soir et s'inscrit le lendemain à l'école est compté « sans source ». Le porteur a tranché le 2026-12-02 : l'origine se garde **toujours**.

« Toujours » bute sur une limite technique : un cookie ne vit pas indéfiniment. Chrome plafonne la durée d'un cookie à **400 jours** (Max-Age ou Expires au-delà sont ramenés à 400 jours, depuis Chrome 104) ; Safari limite à 7 jours les cookies **écrits par JavaScript** sur les sites qui le pistent — un cookie posé par le serveur en HTTP (`Set-Cookie`) n'est pas touché par cette règle tant qu'il n'est pas posé par un tiers. Firefox n'impose pas de plafond plus court. Le plafond retenu est donc 400 jours.

## 2. Moteurs de décision

- Garder la source de la **première** visite (attribution « premier contact ») aussi longtemps que possible.
- Aucune donnée personnelle, aucune empreinte de navigateur, aucune IP (ADR-0049).
- Infalsifiable côté client.
- Une fois l'inscription faite, l'origine ne dépend plus d'aucun cookie.

## 3. Options envisagées

| Option | Pourquoi elle tenait la route | Pourquoi elle a été écartée |
|---|---|---|
| A — Session Rails, fenêtre allongée | Rien à changer | La session expire à la fermeture du navigateur ou à 30 j d'inactivité ; mélange mesure et authentification |
| B — Cookie 30 jours (proposition initiale) | Usage courant | Refusé par le porteur : l'origine doit être gardée toujours |
| C — Empreinte navigateur | Survit à l'effacement des cookies | Donnée personnelle de fait, interdite par ADR-0049 |
| D — `localStorage` | Pas de plafond de durée chez Chrome | Lisible par JavaScript seulement (pas à la première requête serveur), plafond de 7 jours chez Safari pour le stockage écrit par script |
| **E — Cookie signé `HttpOnly`, posé par le serveur, 400 jours glissants, origine figée à la première visite ; copiée sur le compte à l'inscription** | Durée maximale admise, lisible à chaque requête | Retenue |

## 4. Décision

> **Nous posons, à la première visite d'une page publique, un cookie signé `lnc_origin` contenant `{ v: <uuid aléatoire>, s: <source>, c: <campagne>, t: <date> }`, `HttpOnly`, `Secure`, `SameSite=Lax`, d'une durée de 400 jours. À chaque visite suivante, le cookie est réécrit avec la même origine et une nouvelle échéance de 400 jours. À l'inscription, l'origine est recopiée sur le compte et dans l'événement `signup_completed` ; elle n'expire plus.**

- **Premier contact** : une visite avec une autre source ne change pas l'origine ; elle produit seulement un `visit_landed` avec sa propre source.
- **Sources** : la liste actuelle (facebook, tiktok, whatsapp, ecole, linkedin) plus `direct` (aucun paramètre) ; tout autre libellé devient `unknown`. Paramètres lus : `utm_source`, `utm_campaign`, et l'alias court `src`.
- **Cookie absent, illisible ou modifié** (signature invalide) : ignoré ; l'inscription est attribuée à `direct`.
- **Sur le compte** : colonnes `users.origin_source`, `users.origin_campaign`, `users.origin_visitor_id`, `users.origin_seen_at`, écrites une fois à l'inscription (élève et enseignant), jamais réécrites.
- `growth_visits` n'est plus écrite (elle reste lisible pour la reprise d'historique, puis sera retirée par un chantier de suivi).
- La session Rails ne porte plus `growth_visit`.

**Plafond documenté** : au-delà de 400 jours sans aucune visite, ou si l'utilisateur efface ses cookies ou change de navigateur ou d'appareil, l'origine est perdue et l'inscription compte en `direct`. C'est la limite de « toujours » sans donnée personnelle.

## 5. Conséquences

### 🟢 Positives

- Une inscription faite des semaines après l'arrivée garde sa source.
- Après l'inscription, l'origine est une donnée du compte : plus aucune dépendance au navigateur.
- Le cookie ne contient ni identité ni IP ; l'uuid ne sert qu'à relier visites et inscription dans le journal.

### 🔴 Coûts consentis

- Un second cookie que celui de session : ADR-0049 est amendé, et une ligne dans la politique de confidentialité l'annonce, sans bandeau (décision du porteur, 2026-12-02).
- Un élève inscrit sur le téléphone d'un camarade ou d'un parent hérite de l'origine de ce navigateur.
- Le premier contact sous-estime les campagnes de relance (une seconde visite par Facebook après WhatsApp ne compte que comme visite).
- Quatre colonnes de plus sur `users`.

## 6. Notes d'implémentation

Dans le concern existant `app/controllers/concerns/growth_arrival.rb` (renommé dans le lot B, même rôle) :

```ruby
ORIGIN_COOKIE = :lnc_origin
ORIGIN_TTL = 400.days # plafond de Chrome ; au-delà, le navigateur ramène à 400 jours

def remember_origin
  origin = cookies.signed[ORIGIN_COOKIE].presence ||
           { "v" => SecureRandom.uuid, "s" => Entities::Analytics::Source.normalize(params[:utm_source] || params[:src]),
             "c" => params[:utm_campaign].to_s.first(64).presence, "t" => Time.current.to_date.iso8601 }
  cookies.signed[ORIGIN_COOKIE] = { value: origin, expires: ORIGIN_TTL.from_now, httponly: true, secure: Rails.env.production?, same_site: :lax }
  origin
end
```

## 7. Comment vérifier que la décision est respectée

- `test/integration/analytics/first_touch_attribution_test.rb` : arrivée whatsapp, retour facebook, inscription → `whatsapp` ; cookie altéré → `direct` ; échéance réécrite à chaque visite ; attributs `HttpOnly`, `SameSite=Lax`.
- `test/domain/entities/analytics/source_test.rb` : normalisation (liste, `direct`, `unknown`, longueur).
- Rien ne vérifie automatiquement le plafond des navigateurs : il est écrit ici et relu si Chrome le change.
