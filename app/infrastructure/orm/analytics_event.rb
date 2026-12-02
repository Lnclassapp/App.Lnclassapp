# 🔌 INFRA · Orm::AnalyticsEvent
# Rôle : table analytics_events, journal d'usage en ajout seul : une ligne écrite ne change plus
# ADR  : XXXX (journal d'événements)
module Orm
  class AnalyticsEvent < ApplicationRecord
    self.table_name = "analytics_events"

    def readonly? = persisted? || super
  end
end
