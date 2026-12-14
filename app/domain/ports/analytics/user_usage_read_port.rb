# 🧠 DOMAINE · Ports::Analytics::UserUsageReadPort
# Rôle : contrat de lecture de l'onglet « Utilisateurs » du Cockpit : liste, fiche, actions récentes, 10 à appeler, filtres
# ADR  : XXXX (temps passé et suivi des entretiens) · UDR : XXXX (onglet « Utilisateurs » du Cockpit)
module Ports
  module Analytics
    module UserUsageReadPort
      ROLES = %i[students teachers school_admins].freeze

      # `filters` : { school: public_id|nil, classroom: public_id|nil, segment: Symbol|nil, app: :installed|:not_installed|nil }, déjà nettoyés.
      # → { rows: [Entities::Analytics::UserUsage], total: Integer }
      def page(role:, filters:, page:, today:, per: 50)
        raise NotImplementedError, "#{self.class} doit implémenter #page"
      end

      # → Entities::Analytics::UserUsage | nil (inconnu, anonymisé, équipe → nil)
      def find(public_id:, today:)
        raise NotImplementedError, "#{self.class} doit implémenter #find"
      end

      # → [{ name: String, occurred_at: Time }]
      def recent_events(user_id:, limit: 30)
        raise NotImplementedError, "#{self.class} doit implémenter #recent_events"
      end

      # → { heavy: [UserUsage], new: [UserUsage], dropped: [UserUsage] } (avec numéro, non interviewés)
      def call_candidates(role:, today:, per_reason: 50)
        raise NotImplementedError, "#{self.class} doit implémenter #call_candidates"
      end

      # → [{ public_id:, name: }]
      def schools(role:)
        raise NotImplementedError, "#{self.class} doit implémenter #schools"
      end

      # → [{ public_id:, name: }]
      def classrooms(school_public_id:)
        raise NotImplementedError, "#{self.class} doit implémenter #classrooms"
      end

      # → Date | nil (premier jour de temps passé mesuré)
      def measured_since
        raise NotImplementedError, "#{self.class} doit implémenter #measured_since"
      end
    end
  end
end
