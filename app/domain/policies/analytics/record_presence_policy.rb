# 🧠 DOMAINE · Policies::Analytics::RecordPresencePolicy
# Rôle : l'élève, l'enseignant et la direction connectés écrivent leur propre temps passé ; l'équipe et le visiteur n'en écrivent pas
# ADR  : XXXX (temps passé et suivi des entretiens)
module Policies
  module Analytics
    class RecordPresencePolicy
      ROLES = %w[student teacher school_admin].freeze

      # → Result | :forbidden
      def call(actor:)
        return Shared::Result.success if actor && ROLES.include?(actor.role.to_s)

        Shared::Result.failure(:forbidden)
      end
    end
  end
end
