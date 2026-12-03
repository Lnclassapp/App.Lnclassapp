# 🔌 INFRA · Orm::AnalyticsDailyCount
# Rôle : table analytics_daily_counts, agrégats quotidiens du journal (réécrits par le rollup, jamais à la main)
# ADR  : XXXX (journal d'événements)
module Orm
  class AnalyticsDailyCount < ApplicationRecord
    self.table_name = "analytics_daily_counts"
  end
end
