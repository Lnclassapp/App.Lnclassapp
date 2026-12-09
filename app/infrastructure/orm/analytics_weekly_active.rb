# 🔌 INFRA · Orm::AnalyticsWeeklyActive
# Rôle : table analytics_weekly_actives, un utilisateur actif une semaine scolaire (réécrite par le rollup, jamais à la main)
# ADR  : XXXX (événements d'usage v2) §4.3.5
module Orm
  class AnalyticsWeeklyActive < ApplicationRecord
    self.table_name = "analytics_weekly_actives"
  end
end
