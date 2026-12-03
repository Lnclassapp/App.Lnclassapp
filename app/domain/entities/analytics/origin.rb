# 🧠 DOMAINE · Entities::Analytics::Origin
# Rôle : origine d'un visiteur (premier contact : source, campagne, identifiant aléatoire, date) ; sans cookie lisible, « direct »
# ADR  : attribution-premier-contact
module Entities
  module Analytics
    Origin = Data.define(:source, :campaign, :visitor_id, :seen_at) do
      DIRECT_ORIGIN = { source: Source::DIRECT, campaign: nil, visitor_id: nil, seen_at: nil }.freeze

      # raw : Hash { source:, campaign:, visitor_id:, seen_at: } ou nil → Origin (source toujours dans Source::ALL)
      def self.resolve(raw)
        values = DIRECT_ORIGIN.merge(raw.to_h.slice(*DIRECT_ORIGIN.keys))
        values[:source] = Source::ALL.include?(values[:source]) ? values[:source] : Source::DIRECT
        new(**values)
      end
    end
  end
end
