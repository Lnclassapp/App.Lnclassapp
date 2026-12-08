# 🧠 DOMAINE · UseCases::Classroom::UpdateStudyRoomPilot
# Rôle : autoriser puis enregistrer l’état du pilote pour un niveau ou une classe
# ADR : 0153
module UseCases
  module Classroom
    class UpdateStudyRoomPilot
      def initialize(targets:, policy:)
        @targets = targets
        @policy = policy
      end

      def call(actor:, scope:, key:, enabled:)
        allowed = @policy.call(actor:)
        return allowed if allowed.failure?
        return Shared::Result.failure(:invalid) unless %w[level classroom].include?(scope) && [ true, false ].include?(enabled)

        @targets.set(scope:, key:, enabled:, actor_id: actor.user_id)
      end
    end
  end
end
