# 🧠 DOMAINE · UseCases::Classroom::CreatePrivateStudyRoom
# Rôle : créer une salle pour un élève éligible au pilote ; écrit study_room_created (genre private, taille 1, jamais le nom de la salle)
# ADR : 0153, ADR-XXXX-evenements-d-usage-v2 (§4.2)
module UseCases
  module Classroom
    class CreatePrivateStudyRoom
      def initialize(rooms:, policy:, event_log:, clock:)
        @rooms = rooms
        @policy = policy
        @event_log = event_log
        @clock = clock
      end

      def call(actor:, name:)
        return Shared::Result.failure(:forbidden) unless @policy.call(actor:)
        return Shared::Result.failure(:invalid) unless name.length.between?(1, 80)

        created = @rooms.create(owner_id: actor.user_id, name:)
        record(actor, created.value) if created.success?
        created
      end

      private

      # Le résultat du journal n'est pas une erreur : un échec est déjà signalé par l'adaptateur, la salle reste créée.
      def record(actor, room)
        @event_log.record(event: Entities::Analytics::StudyRoomFact.event(
          name: "study_room_created", user_id: actor.user_id, school_id: actor.school_id, kind: "private", size: 1, at: @clock.now,
          role: actor.role.to_s, dedup_key: "srcreated:#{room.id}"
        ))
      end
    end
  end
end
