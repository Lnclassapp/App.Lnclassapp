# 🧠 DOMAINE · Entities::Analytics::ActivityRules
# Rôle : règles figées de l'onglet « Activité » : rôles, faits qui rendent un compte actif, pas de rétention, fenêtres WAU et MAU, bornes des plages
# ADR  : XXXX (agrégat d'activité quotidienne) §4.1 · UDR : XXXX (cockpit, onglet Activité)
module Entities
  module Analytics
    module ActivityRules
      ROLES = %w[student teacher school_admin].freeze
      # Élève actif : un jour actif ; enseignant actif : l'activité enseignante du Cockpit ; direction active : tout fait au journal de rôle school_admin.
      STUDENT_EVENTS = %w[active_day].freeze
      TEACHER_EVENTS = CockpitRules::TEACHER_ACTIVITY
      RETENTION_STEPS = [ 1, 2, 7, 14, 30 ].freeze
      WEEK_DAYS = 7
      MONTH_DAYS = 30
      MAX_RANGE_DAYS = 366
      MAX_COHORT_DAYS = 31
    end
  end
end
