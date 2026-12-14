# Every V1 route is drawn here once, by context (plan boucle-pedagogique §0a.4); no vertical
# lot edits them. A route whose controller is not merged yet breaks nothing until it is called.
# No numeric :id anywhere (ADR-0029): public_id or slug only.
Rails.application.routes.draw do
  root to: "homepage#index"
  draw(:design) unless Rails.env.production?

  # Reveal health status on /up that returns 200 if the app boots with no exceptions, otherwise 500.
  # Can be used by load balancers and uptime monitors to verify that the app is live.
  get "up" => "rails/health#show", as: :rails_health_check

  # ADR-0082 : fiche d'application et programme d'arrière-plan, servis à la racine (portée « / »)
  get "manifest" => "rails/pwa#manifest", as: :pwa_manifest
  get "service-worker" => "rails/pwa#service_worker", as: :pwa_service_worker

  # Chantier dashboard-aarrr (ADR XXXX journal d'événements §4.3), Lot D : deux faits que seul le navigateur connaît
  # (pwa_installed, push_opened), un POST sans corps libre. Contrôleur : Analytics::BrowserEventsController.
  post "analytics/browser-events", to: "analytics/browser_events#create", as: :analytics_browser_events

  # Pilotage-produit, Lot E5 (ADR-XXXX-evenements-d-usage-v2 §4.2, §6) : « enregistrer puis rediriger », la destination est celle du serveur.
  # « Besoin d'aide ? » (écran fermé, puis WhatsApp du support) et une porte « Bientôt disponible » (porte fermée, puis l'accueil du rôle).
  post "analytics/help-requests", to: "analytics/help_requests#create", as: :analytics_help_requests
  post "analytics/feature-interests", to: "analytics/feature_interests#create", as: :analytics_feature_interests

  # Chantier utilisateurs-et-entretiens (ADR XXXX temps passé et suivi des entretiens), Lot 0 : le battement du temps passé, un POST sans corps libre. Contrôleur : Analytics::PresencesController (Lot A).
  post "analytics/presence", to: "analytics/presences#create", as: :analytics_presence

  draw :identity
  draw :school
  draw :classroom
  draw :study_rooms
  draw :catalog
  draw :assessment
  draw :communication
  draw :billing
  draw :teams
  draw :school_admin

  # ADR-0152 (fiches invitées) : l'adresse courte d'une campagne à la racine (lnclass.com/r1), toujours la DERNIÈRE route. Elle ne
  # répond que si l'adresse existe en base : une route de l'application gagne toujours, un chemin inconnu reste introuvable. Un
  # nouveau premier segment de route s'ajoute à Entities::Catalog::RevisionShortPath::RESERVED (test de garde des routes).
  get ":short_path", to: "catalog/revision_campaigns#show", as: :revision_short_path, format: false,
                     short_path: Entities::Catalog::RevisionShortPath::ROUTE, constraints: Queries::Catalog::RevisionShortPathConstraint.new
end
