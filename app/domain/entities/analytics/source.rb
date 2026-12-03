# 🧠 DOMAINE · Entities::Analytics::Source
# Rôle : liste fermée des sources d'arrivée (utm_source ou src) ; sans paramètre « direct », tout autre libellé « unknown »
# ADR  : XXXX (attribution au premier contact)
module Entities
  module Analytics
    module Source
      KNOWN = %w[facebook tiktok whatsapp ecole linkedin].freeze
      DIRECT = "direct".freeze
      UNKNOWN = "unknown".freeze
      ALL = (KNOWN + [ DIRECT, UNKNOWN ]).freeze

      def self.normalize(raw)
        return UNKNOWN unless raw.nil? || raw.is_a?(String)

        label = raw.to_s.strip.downcase
        return DIRECT if label.empty?

        KNOWN.include?(label) ? label : UNKNOWN
      end
    end
  end
end
