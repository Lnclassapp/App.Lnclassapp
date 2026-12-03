# 🔌 INFRA · Orm::GrowthVisit
# Rôle : table growth_visits, anciennes visites d'arrivée ; plus écrite (ADR attribution-premier-contact), lue pour la reprise d'historique
# ADR  : attribution-premier-contact, 0049
module Orm
  class GrowthVisit < ApplicationRecord
    self.table_name = "growth_visits"
    SOURCES = %w[facebook tiktok whatsapp ecole linkedin].freeze

    def self.record(source:, campaign:)
      source = source.to_s.downcase if source.is_a?(String)
      campaign = nil unless campaign.is_a?(String) && campaign.match?(/\A[a-z0-9_-]{1,64}\z/)
      create!(source: SOURCES.include?(source) ? source : "unknown", campaign:)
    end
  end
end
