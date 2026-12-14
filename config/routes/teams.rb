# 🌐 DELIVERY · routes de l'espace équipe ; tout contrôleur hérite de Teams::BaseController
# Rôle : référentiel, DRENA, établissements, contenu, blog, illustrations d'annonce, imports, invitations, comptes, jobs
# ADR  : XXXX (notifications de l'équipe), 0152, 0126, 0031, 0034, 0113, 0036 (amendement 2), 0038, 0039, 0052, 0056, 0057, 0058, 0059, 0062, 0063, 0065, 0074, 0077, 0081, 0092, 0096, XXXX (contexte crm), XXXX (modèles de langage), XXXX (événements d'usage v2), 0155 · UDR : 0067, 0068, 0070, 0075, 0092, 0104, XXXX (bloc « Suivi »), XXXX (pipeline et relances), XXXX (cockpit de l'équipe)
get "teams", to: "teams/homes#show", as: :team_home # gelé
# ADR-0062, UDR-0049 : le pilotage (« Cockpit » depuis le lot 0 du pilotage produit), nom de route gelé par l'UDR-0006 (entrée « Pilotage » de la navigation équipe).
get "teams/dashboard", to: "teams/dashboards#show", as: :team_dashboard
get "teams/dashboard/fiches", to: "teams/revision_reports#show", as: :teams_revision_report
get "teams/dashboard/fiches/contacts", to: "teams/revision_reports#contacts", as: :contacts_teams_revision_report
# Pilotage produit, Lot 0 (UDR « cockpit de l'équipe ») : les onglets du Cockpit sous la même adresse ; équipe seule, 404 sinon.
get "teams/dashboard/retention", to: "teams/cockpit/retentions#show", as: :team_dashboard_retention
get "teams/dashboard/funnel", to: "teams/cockpit/funnels#show", as: :team_dashboard_funnel
get "teams/dashboard/school_health", to: "teams/cockpit/school_healths#show", as: :team_dashboard_school_health
# Pilotage produit, vague 2, Lot 0 : « Fonctionnalités » et « Contenus » ; mêmes règles (équipe seule, 404 sinon). Contrôleurs : lots F et G.
get "teams/dashboard/features", to: "teams/cockpit/features#show", as: :team_dashboard_features
get "teams/dashboard/contents", to: "teams/cockpit/contents#show", as: :team_dashboard_contents
# Chantier utilisateurs-et-entretiens (ADR XXXX, UDR XXXX « onglet Utilisateurs ») : liste, fiche et suivi d'entretien ; équipe seule, 404 sinon. Contrôleurs : Lots B et C.
get "teams/dashboard/users", to: "teams/cockpit/users#index", as: :team_dashboard_users
get "teams/dashboard/users/:public_id", to: "teams/cockpit/users#show", as: :team_dashboard_user
patch "teams/dashboard/users/:public_id/interview", to: "teams/cockpit/user_interviews#update", as: :team_dashboard_user_interview
# Pilotage produit, vague 4, Lot L2 (ADR-0155, UDR « cockpit de l'équipe ») : « Support et santé », septième onglet ; équipe seule, 404 sinon.
get "teams/dashboard/health", to: "teams/health/overviews#show", as: :team_dashboard_health
# Cockpit « Activité » (UDR « cockpit, onglet Activité ») : huitième onglet, le jour avant la semaine ; équipe seule, 404 sinon.
get "teams/dashboard/activity", to: "teams/cockpit/activities#show", as: :team_dashboard_activity
# UDR-0068 §3.4 : le Référentiel quitte l'accueil pour sa page, atteinte par la carte « Configuration » et le menu « Plus ».
get "teams/referential", to: "teams/referentials#show", as: :teams_referential
get "teams/study-room-pilot", to: "teams/study_room_pilots#show", as: :teams_study_room_pilot
patch "teams/study-room-pilot", to: "teams/study_room_pilots#update"
# Chantier parametrage-notifications (ADR XXXX, UDR XXXX) : la page « Notifications » de l'équipe. Contrôleurs : Lots B et C.
get "teams/notifications", to: "teams/push_settings#show", as: :teams_push_settings
patch "teams/notifications/motives/:motive", to: "teams/push_motive_settings#update", as: :teams_push_motive_setting

# Noms sans préfixe, attendus par la navigation du shell (schools_path).
scope "teams", module: "teams" do
  # Pilotage produit, Lot 0 : les vacances scolaires du référentiel (ajout, retrait), lues par le Cockpit.
  resources :school_holidays, only: %i[create destroy], param: :public_id, path: "referential/holidays"
  resources :drenas, param: :public_id, except: :show do
    # Chantier politique-cache, lot E3 : la confirmation de suppression, lue à la demande dans le frame « modal ».
    member { get :deletion }
  end
  # ADR-0056 : génération des classes manquantes, suivie dans son rapport (teams/imports). Avant `schools` : chemin fixe.
  post "schools/classroom-generations", to: "classroom_generations#create", as: :classroom_generations
  # ADR-0096 : régénération de masse des codes d'établissement ou des liens des classes (équipe admin). Avant `schools`.
  resources :code_regenerations, only: %i[new create], path: "schools/code-regenerations"
  # Aucun formulaire de création : les établissements n'entrent que par import JSON (teams/imports, kind « schools »).
  resources :schools, param: :public_id, except: %i[new create] do
    member do
      patch :deactivate
      # Lot E3 (politique-cache) : les confirmations, lues à la demande dans le frame « modal » au lieu d'être copiées
      # dans chaque ligne de la liste (comme UDR-0056, amendement du 2026-10-04).
      get :deactivation
      get :deletion
    end
    resources :classrooms, only: %i[new create], controller: "school_classrooms"
    # ADR-0057 : régénération du code d'établissement (PATCH seul ; le code se lit sur la fiche).
    resource :code, only: :update, controller: "school_codes"
    # ADR-0063 : valider ou refuser un enseignant inscrit sans code (decision=approve|reject).
    resources :join_requests, only: :update, path: "join-requests", param: :public_id
    # ADR-0059 : « + » et « − » du bloc « Classes par niveau » de la fiche.
    resources :level_classrooms, only: %i[create destroy], path: "level-classrooms", param: :public_id
    # ADR-0088 : archiver et restaurer une classe, archiver un niveau (menus ⋮ de l'UDR-0083).
    resources :classroom_archivals, only: [], path: "classroom-archivals", param: :public_id do
      member do
        patch :archive
        patch :restore
      end
    end
    resources :level_archivals, only: :create, path: "level-archivals"
    # ADR-0098 : modifier le nom (suffixe) et le plafond d'une classe (modale de l'UDR-0110, menu ⋮ de l'UDR-0111).
    resources :classroom_settings, only: %i[edit update], path: "classroom-settings", param: :public_id
    # ADR-0065 : inviter la direction depuis la fiche (modale de l'UDR-0052).
    resources :staff_invitations, only: %i[new create], path: "staff-invitations"
    # ADR-0077 : retirer une direction, la restaurer avant sa suppression (public_id du compte). ADR-0092 : changer sa fonction.
    resources :staff_members, only: :destroy, path: "staff", param: :public_id, controller: "school_staff_members" do
      resource :restoration, only: :create, controller: "school_staff_restorations"
      resource :position, only: %i[edit update], controller: "school_staff_positions"
    end
  end
  resources :levels, param: :slug, except: :show
  resources :series, param: :slug, except: :show
  resources :level_series, only: %i[create destroy], path: "levels/:level_slug/series", param: :series_slug
  resources :materials, param: :slug, except: :show
  # ADR-0058 : le barème des classes ; une ligne = un niveau du premier cycle, ou un couple niveau × série liée.
  get "classroom-plan", to: "classroom_plans#show", as: :classroom_plan
  get "classroom-plan/:level_slug(/:series_slug)/edit", to: "classroom_plans#edit", as: :edit_classroom_plan_line
  patch "classroom-plan/:level_slug(/:series_slug)", to: "classroom_plans#update", as: :classroom_plan_line
end

# ADR-0074 §6, UDR-0067 §3.0 : la gestion du blog, adressée par public_id. Les images avant les articles : chemin fixe.
scope "teams/blog", as: :teams do
  post "images", to: "teams/article_images#create", as: :article_images
  resources :articles, path: "", controller: "teams/articles", param: :public_id, only: %i[index new create edit update] do
    member { patch :publish; patch :archive }
  end
end

namespace :teams do
  # ADR-0136, UDR-0172 : la confirmation de suppression,
  # lue à la demande dans le frame « modal », et la suppression d'une leçon sans activité d'élève.
  resources :courses, only: %i[new create edit update destroy], param: :slug do
    member { patch :publish; patch :archive; patch :publish_all, path: "publish-all"; get :deletion }
    # UDR-0141 §3.5 : le corrigé de l'équipe (Teams::AnswerKeysController, Lot C) ; route teams_course answer_key.
    get "answer-key", to: "answer_keys#show", as: :answer_key, on: :member
  end
  # ADR-0113 §4.6 : ni création ni édition d'une notion ou d'un exercice à l'écran ; la leçon se réimporte. Restent les transitions.
  resources :essentials, only: [], param: :slug do
    member { patch :publish; patch :archive; patch :publish_all, path: "publish-all" }
    # edition-lecon-equipe (ADR-0113 §4.6, amendement du 2026-11-14) : le texte d'une notion se corrige à l'écran ; la structure reste à l'import.
    member { get "texte", action: :edit_text, as: :text; patch "texte", action: :update_text }
  end
  resources :exercises, only: [], param: :public_id do
    member { patch :publish; patch :archive }
    # edition-lecon-equipe : le texte d'un exercice et la bonne réponse de ses questions se corrigent à l'écran.
    member { get "texte", action: :edit_text, as: :text; patch "texte", action: :update_text }
  end
  resources :imports, only: %i[index new create show], param: :public_id
  # ADR-0152, UDR-0191 : les campagnes de fiche invitée (notion, adresse courte, groupe WhatsApp), ouvertes ou fermées par l'équipe.
  resources :revision_campaigns, path: "revision-campaigns", param: :public_id, only: %i[index new create edit update] do
    member { patch :publish; patch :close }
    resource :whatsapp_destination, only: :update, path: "whatsapp", controller: "revision_campaign_destinations"
  end
  # ADR-0081 §4.3, UDR-0075 §3.5 : la bibliothèque d'illustrations d'annonce, une illustration par son public_id. Ni
  # suppression ni PUT : le retrait la sort du choix, le renommage passe par PATCH seul.
  resources :announcement_illustrations, path: "announcement-illustrations", param: :public_id, only: %i[index create edit]
  patch "announcement-illustrations/:public_id", to: "announcement_illustrations#update", as: :announcement_illustration
  post "announcement-illustrations/:public_id/retirement", to: "announcement_illustration_retirements#create",
                                                          as: :announcement_illustration_retirement
  resources :invitations, only: %i[new create]
  resource :account_lookup, only: :show, path: "accounts"
  # ADR-0036 §4 : une demande de suppression d'un compte élève, datée, traitée depuis la fiche du compte (modale).
  resource :account_deletion, only: %i[new create], path: "accounts/:user_public_id/deletion"
  # ADR-0036, amendement 2 : une demande de suppression s'enregistre à sa réception et s'annule depuis la fiche du compte
  # (bloc chargé dans un frame) ; la liste des demandes en attente se lit par échéance.
  resource :deletion_request, only: %i[show new create destroy], path: "accounts/:user_public_id/deletion-request"
  resources :deletion_requests, only: :index, path: "deletion-requests"
  # ADR-0063 : « Croissance », indicateurs du parrainage ; liée depuis l'accueil, sans entrée de navigation (UDR-0006).
  resource :growth, only: :show, controller: "growth"
  post "members/:user_public_id/second-factor-reset", to: "second_factor_resets#create", as: :member_second_factor_reset

  # Chantier crm-ecoles, Lot 0 : toutes les adresses du suivi des écoles, gelées ici (Teams::Crm::*, ManageCrmPolicy : admin et field).
  # Chaque lot en sert quelques-unes par son contrôleur ; aucun lot ne touche ce fichier. Ni `edit`, ni `update`, ni `destroy`
  # sur les échanges : le journal est en ajout seul (CA-12). ADR-XXXX (contexte crm), UDR-XXXX (bloc « Suivi »).
  resources :schools, only: [], param: :public_id, module: :crm do
    resource :follow_up, only: :show, path: "follow-up", controller: "accounts"
    resource :stage, only: %i[show update]
    resource :owner, only: %i[edit update]
    resource :usage, only: :show
    resources :contacts, only: %i[index new create destroy], param: :public_id do
      get :archive, on: :member
    end
    resources :interactions, only: %i[index new create]
    # Les relances ouvertes de l'école (frame de la fiche), puis la création d'une relance.
    get "follow-ups", to: "follow_ups#school", as: :open_follow_ups
    resources :follow_ups, only: %i[new create], path: "follow-ups"
    resource :assistant, only: :show
    resource :briefing, only: :create
    resource :dictation, only: %i[new create]
    resources :pedagogy_reports, only: :create, path: "pedagogy-reports"
  end
  # UDR-XXXX (pipeline et relances) : la page « Relances », puis terminer, réattribuer et rédiger un message pour une relance.
  resources :follow_ups, only: :index, path: "follow-ups", param: :public_id, controller: "crm/follow_ups" do
    resource :completion, only: :update, controller: "crm/follow_up_completions"
    resource :assignee, only: %i[edit update], controller: "crm/follow_up_assignees"
    resource :whatsapp_draft, only: %i[new create], path: "whatsapp-draft", controller: "crm/whatsapp_drafts"
  end
  resource :home_follow_up, only: :show, path: "home-follow-ups", controller: "crm/home_follow_ups"
  # ADR-XXXX (modèles de langage) : l'état d'une génération (sondage toutes les 2 s) et le rapport pédagogique imprimable.
  resources :generations, only: :show, param: :public_id, controller: "crm/generations"
  resources :pedagogy_reports, only: :show, path: "pedagogy-reports", param: :public_id, controller: "crm/pedagogy_reports"
  # ADR 0126, UDR-0159 §3 : points relais, lots de cartes, caisse, annulation et versements.
  # Chemins en français sous /teams, sans le segment « billing » ; contrôleurs Teams::Billing::*, Lots A et C.
  namespace :billing, path: "" do
    resource :cashbox, only: :show, path: "caisse"
    resources :relay_points, path: "points-relais", param: :public_id, only: %i[index show new create edit update] do
      resources :card_batches, path: "lots", only: %i[new create]
    end
    get "lots/:public_id/planche", to: "card_batches#show", as: :card_batch_sheet
    resource :card_cancellation, only: %i[show create], path: "cartes/annuler"
    resources :remittances, path: "versements", only: %i[new create]
  end

  # ADR-0052 : failed jobs are read and retried here, behind the team area authentication.
  mount MissionControl::Jobs::Engine, at: "/jobs"
end
