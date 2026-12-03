# 🌐 DELIVERY · routes du contexte catalog (lecture)
# Rôle : catalogue, cours et fiches essentielles, adressés par slug ; pages publiques Niveau, Série et Matière, sans compte
# ADR  : 0029, 0035, 0099 (§4.3), 0110 (fiche de cours), 0116, 0119-entrainement-de-notion-corrige-sans-trace, 0152 · UDR : feuilles-en-cases-lues-avant-de-commencer, 0191
get "courses", to: "catalog/courses#index", as: :courses # gelé
# Mini-programme en mode standard (CA-10), sous le préfixe réservé à l’élève.
get "student/fiches", to: "catalog/revision_sheets#index", as: :student_revision_sheets
get "courses/:slug", to: "catalog/courses#show", as: :course
# Une feuille de la leçon (sujet-avant-de-commencer) : son sujet en lecture, puis la feuille à remplir ; :sheet = l'ancre de la feuille (notion-<slug>, toute-la-lecon, sujet-<n>).
get "courses/:course_slug/feuilles/:sheet", to: "catalog/prepare_sheets#show", as: :course_sheet
get "courses/:course_slug/feuilles/:sheet/remplir", to: "catalog/prepare_sheets#fill", as: :fill_course_sheet
get "courses/:course_slug/essentials/:slug", to: "catalog/essentials#show", as: :course_essential
# Ancienne adresse de la fiche de cours : 301 vers la fiche de révision de la page de la leçon (CA-12, ADR-0116 §4.5).
get "courses/:course_slug/fiche", to: "catalog/courses#fiche", as: :course_fiche
# « Je m'entraîne » : le serveur juge les réponses de la notion et n'écrit rien (ADR entraînement corrigé sans trace §4).
post "courses/:course_slug/notions/:slug/practice_check", to: "catalog/practice_checks#create", as: :practice_check

# ADR-0099 §4.3 : adresses françaises, à slug figé (ADR-0029, ADR-0034), lisibles sans compte.
get "niveaux", to: "catalog/level_pages#index", as: :public_levels
get "niveaux/:slug", to: "catalog/level_pages#show", as: :public_level
get "niveaux/:level_slug/:series_slug", to: "catalog/series_pages#show", as: :public_level_series
get "matieres/:slug", to: "catalog/material_pages#show", as: :public_material

# ADR-0152 (fiches invitées) : la fiche d'une campagne, sans compte, à son adresse canonique ; l'alias à la racine
# (lnclass.com/r1) est la dernière route de config/routes.rb. Le lien du groupe résout le groupe WhatsApp actif à chaque clic.
get "r/:short_path", to: "catalog/revision_campaigns#show", as: :revision_campaign, format: false
post "r/:short_path/commencer", to: "catalog/revision_campaigns#start_practice", as: :revision_campaign_start, format: false
post "r/:short_path/corriger", to: "catalog/revision_campaigns#check", as: :revision_campaign_practice, format: false
post "r/:short_path/contact", to: "catalog/revision_campaigns#contact", as: :revision_campaign_contact, format: false
get "r/:short_path/imprimer", to: "catalog/revision_campaigns#print_sheet", as: :revision_campaign_print, format: false
get "r/:short_path/groupe", to: "catalog/revision_campaign_groups#show", as: :revision_campaign_group, format: false
