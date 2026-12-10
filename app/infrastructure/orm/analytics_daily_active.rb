# 🔌 INFRA · Orm::AnalyticsDailyActive
# Rôle : table analytics_daily_actives, DAU, WAU, MAU et séries horaires d'un jour, d'un rôle et d'un établissement (réécrite par le cumul nocturne, jamais à la main)
# ADR  : XXXX (agrégat d'activité quotidienne) §4.1
module Orm
  class AnalyticsDailyActive < ApplicationRecord
    self.table_name = "analytics_daily_actives"
  end
end
