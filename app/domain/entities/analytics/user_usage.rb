# 🧠 DOMAINE · Entities::Analytics::UserUsage
# Rôle : une ligne de l'onglet « Utilisateurs » : qui est la personne, où, depuis quand, combien elle s'est servie de l'app
# ADR  : XXXX (temps passé et suivi des entretiens) · UDR : XXXX (onglet « Utilisateurs » du Cockpit)
module Entities
  module Analytics
    # exercises_completed : nil hors élève ; seconds_30 : nil si le temps n'est pas mesuré ; app : :android, :pwa ou nil ;
    # interview_state : :none, :contacted ou :interviewed ; last_active_beyond_window : vrai si le dernier jour actif est plus ancien que la fenêtre lue.
    UserUsage = Data.define(
      :public_id, :user_id, :first_name, :last_name, :role, :contact, :school_name, :classroom_name, :other_schools_count,
      :signed_up_on, :last_active_on, :last_active_beyond_window, :active_days_30, :exercises_completed,
      :seconds_7, :seconds_30, :app, :origin_source, :origin_campaign, :interview_state
    )
  end
end
