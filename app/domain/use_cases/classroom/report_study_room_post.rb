# 🧠 DOMAINE · Signalement d'un message de la Récré
# Rôle : un membre signale un message de la Récré ; le dépôt garantit un signalement par message et par auteur ; écrit study_room_reported (genre de salle seul, ni message ni auteur du message)
# ADR : 0153, ADR-XXXX-evenements-d-usage-v2 (§4.2)
module UseCases
  module Classroom
    class ReportStudyRoomPost
      def initialize(policy:, reports:, event_log:, clock:)
        @policy = policy
        @reports = reports
        @event_log = event_log
        @clock = clock
      end

      # actor : le signalant ; kind : Entities::Analytics::StudyRoomFact::KINDS (genre de la salle, posé par le serveur) ; classroom_id : classe d'une salle officielle.
      # → Result | :forbidden | :invalid (genre de salle hors liste : rien n'est signalé) | :not_found (message absent ou masqué)
      def call(post_id:, reporter_id:, actor:, kind:, classroom_id: nil)
        return Shared::Result.failure(:forbidden) unless @policy.call(reporter_id)
        return Shared::Result.failure(:invalid, errors: { kind: [ :inclusion ] }) unless Entities::Analytics::StudyRoomFact::KINDS.include?(kind)

        reported = @reports.report(post_id:, reporter_id:)
        record(post_id, actor, kind, classroom_id) if reported.success?
        reported
      end

      private

      # Le résultat du journal n'est pas une erreur : un échec est déjà signalé par l'adaptateur, le signalement reste enregistré.
      def record(post_id, actor, kind, classroom_id)
        @event_log.record(event: Entities::Analytics::StudyRoomFact.event(
          name: "study_room_reported", user_id: actor.user_id, school_id: actor.school_id, kind:, classroom_id:, at: @clock.now,
          role: actor.role.to_s, dedup_key: "srrep:#{post_id}:#{actor.user_id}"
        ))
      end
    end
  end
end
