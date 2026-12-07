# 🧠 DOMAINE · UseCases::Classroom::CreatePrivateStudyRoom
# Rôle : créer une salle pour un élève éligible au pilote
# ADR : 0153
module UseCases
  module Classroom
    class CreatePrivateStudyRoom
      def initialize(rooms:, policy:)
        @rooms = rooms
        @policy = policy
      end

      def call(actor:, name:)
        return Shared::Result.failure(:forbidden) unless @policy.call(actor:)
        return Shared::Result.failure(:invalid) unless name.length.between?(1, 80)

        @rooms.create(owner_id: actor.user_id, name:)
      end
    end
  end
end
