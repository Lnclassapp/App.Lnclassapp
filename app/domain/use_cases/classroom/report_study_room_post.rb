# 🧠 DOMAINE · Signalement d'un message de la Récré
# Rôle : un membre signale un message de la Récré ; le dépôt garantit un signalement par message et par auteur
# ADR : 0153
module UseCases
  module Classroom
    class ReportStudyRoomPost
      def initialize(policy:, reports:)
        @policy = policy
        @reports = reports
      end

      def call(post_id:, reporter_id:)
        return Shared::Result.failure(:forbidden) unless @policy.call(reporter_id)

        @reports.report(post_id:, reporter_id:)
      end
    end
  end
end
