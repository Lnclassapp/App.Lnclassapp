# 🔌 INFRA · Repositories::Classroom::StudyRoomReportRepository
# Rôle : signaler un message de la Récré sous verrou ; l'unicité (message, auteur) est garantie par la base
# ADR  : 0153
module Repositories
  module Classroom
    class StudyRoomReportRepository
      include Ports::Classroom::StudyRoomReportRepositoryPort

      def report(post_id:, reporter_id:)
        Orm::StudyRoomPost.transaction do
          post = Orm::StudyRoomPost.lock.find_by(id: post_id)
          next ::Shared::Result.failure(:not_found) if post.nil? || post.hidden_at

          Orm::StudyRoomReport.insert({ study_room_post_id: post.id, reporter_id: }, unique_by: :study_reports_post_reporter)
          ::Shared::Result.success
        end
      end
    end
  end
end
