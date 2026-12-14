# 🔌 INFRA · Orm::AnalyticsUserInterview
# Rôle : table analytics_user_interviews, le suivi d'entretien d'un utilisateur par l'équipe (contacté, entretien, notes)
# ADR  : XXXX (temps passé et suivi des entretiens)
module Orm
  class AnalyticsUserInterview < ApplicationRecord
    self.table_name = "analytics_user_interviews"
  end
end
