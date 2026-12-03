# 🧠 DOMAINE · Ports::Catalog::RevisionCampaignRepositoryPort
# Rôle : contrat des campagnes de fiche invitée (adresse courte unique, état, groupes WhatsApp successifs)
# ADR  : 0152
module Ports
  module Catalog
    module RevisionCampaignRepositoryPort
      # → Entities::Catalog::RevisionCampaign | nil
      def find(public_id:)
        raise NotImplementedError, "#{self.class} doit implémenter #find"
      end

      # short_path normalisé → Entities::Catalog::RevisionCampaign | nil
      def find_by_short_path(short_path:)
        raise NotImplementedError, "#{self.class} doit implémenter #find_by_short_path"
      end

      # → [String], les adresses déjà prises de la forme rN (la suite automatique)
      def auto_short_paths
        raise NotImplementedError, "#{self.class} doit implémenter #auto_short_paths"
      end

      # → id de la notion si elle et sa leçon sont publiées, sinon nil
      def publishable_notion_id(slug:)
        raise NotImplementedError, "#{self.class} doit implémenter #publishable_notion_id"
      end

      # → Result(RevisionCampaign), en préparation | :conflict (short_path: [:taken])
      def create(essential_id:, short_path:, invite:, author_id:, at:)
        raise NotImplementedError, "#{self.class} doit implémenter #create"
      end

      # → Result(RevisionCampaign) | :conflict (short_path: [:taken])
      def update_short_path(id:, short_path:)
        raise NotImplementedError, "#{self.class} doit implémenter #update_short_path"
      end

      # published_at : nil garde la date de première publication. → RevisionCampaign
      def change_status(id:, status:, published_at: nil)
        raise NotImplementedError, "#{self.class} doit implémenter #change_status"
      end

      # Le nouveau groupe devient le groupe servi ; les anciens restent pour l'historique des clics. → RevisionCampaign
      def add_destination(id:, invite:, author_id:, at:)
        raise NotImplementedError, "#{self.class} doit implémenter #add_destination"
      end
    end
  end
end
