# 🔌 INFRA · Orm::HealthSample
# Rôle : table health_samples, mesures de santé technique par heure, type et clé (écrites par Health::SampleStore, purgées à 90 jours)
# ADR  : 0155 (§4.1)
module Orm
  class HealthSample < ApplicationRecord
    self.table_name = "health_samples"
  end
end
