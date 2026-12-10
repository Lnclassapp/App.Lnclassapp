# 🔌 INFRA · Orm::AnalyticsDailyPresence
# Rôle : table analytics_daily_presences, les secondes passées par un utilisateur un jour (60 s par battement, 86 400 s au plus)
# ADR  : XXXX (temps passé et suivi des entretiens)
module Orm
  class AnalyticsDailyPresence < ApplicationRecord
    self.table_name = "analytics_daily_presences"
  end
end
