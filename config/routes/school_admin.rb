# 🌐 DELIVERY · routes de l'espace direction ; tout contrôleur hérite de SchoolAdmin::BaseController
# Rôle : lectures de la direction sur son seul établissement, et ses gestes (classes d'un niveau, enseignants, directions)
# ADR  : 0036, 0065, 0071, 0077, 0083, 0088, 0092 · UDR : 0052, 0056, 0070, 0074, 0079, 0094 · l'établissement vient toujours du compte
scope "school-admin", module: "school_admin", as: "school_admin" do
  resources :classrooms, only: %i[index show], param: :public_id
  # UDR-0074 §3.8, §3.11 : la page d'un niveau, par son slug figé ; l'activité récente, frame différé de l'accueil.
  resources :levels, only: :show, param: :slug
  get "activity", to: "activities#show", as: :activity
  # ADR-0036, lot R de fonctions-espace-eleve : l'établissement quitté garde les résultats obtenus chez lui.
  get "students/departed", to: "departed_students#index", as: :departed_students
  # UDR-0094 : chercher un élève par son nom dans tout l'établissement, depuis l'accueil.
  get "students/search", to: "student_searches#show", as: :student_search
  # Avant `resources :teachers` : « departed » n'est pas un public_id.
  get "teachers/departed", to: "departed_teachers#index", as: :departed_teachers
  resources :teachers, only: %i[index destroy], param: :public_id
  # La confirmation « Retirer », lue à la demande dans le frame « modal », page complète sans JavaScript (UDR-0056, 2026-10-04).
  get "teachers/:public_id/removal", to: "teachers#removal", as: :teacher_removal
  post "teachers/:public_id/reinstatement", to: "teacher_reinstatements#create", as: :teacher_reinstatement
  resource :school, only: :show
  # ADR-XXXX-evenements-d-usage-v2 : le partage WhatsApp du lien de l'établissement écrit le fait, puis redirige (303) vers wa.me.
  post "school/link-share", to: "school_link_shares#create", as: :school_link_share
  # Lot D partage-classe-k-factor : le kit d'affiches de son établissement, sans identifiant (l'établissement vient du compte).
  get "posters", to: "/classroom/school_posters#show", as: :posters
  # Sous /school-admin/school, sans le préfixe de nom « school_ » (UDR-0056 §3.0 : school_admin_level_classrooms_path).
  scope "school" do
    resources :level_classrooms, only: %i[create destroy], path: "level-classrooms", param: :public_id
    # ADR-0088 : archiver et restaurer une classe de l'établissement, archiver un niveau (menus ⋮ de l'UDR-0083).
    resources :classroom_archivals, only: [], path: "classroom-archivals", param: :public_id do
      member do
        patch :archive
        patch :restore
      end
    end
    resources :level_archivals, only: :create, path: "level-archivals"
    # ADR-0098 : modifier le nom (suffixe) et le plafond d'une classe de l'établissement (UDR-0110, UDR-0111).
    resources :classroom_settings, only: %i[edit update], path: "classroom-settings", param: :public_id
    # ADR-0077 : retirer une autre direction de l'établissement (public_id du compte).
    resources :staff_members, only: :destroy, path: "staff", param: :public_id
  end
end
