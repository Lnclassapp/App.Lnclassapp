# 🔌 INFRA · Repositories::Analytics::UserInterviewRepository
# Rôle : adaptateur de UserInterviewPort : une ligne par utilisateur dans analytics_user_interviews, écrite par upsert
# ADR  : XXXX (temps passé et suivi des entretiens) §4
module Repositories
  module Analytics
    class UserInterviewRepository
      include Ports::Analytics::UserInterviewPort

      def find(user_id:)
        row = Orm::AnalyticsUserInterview.find_by(user_id:)
        row && entity(row)
      end

      # Upsert colonne par colonne : seules les dates et les notes présentes (non nil) sont écrites, avec l'auteur et l'instant. Une
      # entité lue avant l'écriture d'un autre équipier n'efface donc pas son étape ; "" est un effacement voulu des notes.
      def save(interview:)
        Orm::AnalyticsUserInterview.upsert(
          { user_id: interview.user_id, contacted_at: interview.contacted_at, interviewed_at: interview.interviewed_at, notes: interview.notes }.compact
            .merge(updated_by_id: interview.updated_by_id, updated_at: interview.updated_at || Time.current),
          unique_by: :user_id
        )
        find(user_id: interview.user_id)
      end

      private

      def entity(row)
        Entities::Analytics::UserInterview.new(user_id: row.user_id, contacted_at: row.contacted_at, interviewed_at: row.interviewed_at, notes: row.notes,
                                               updated_by_id: row.updated_by_id, updated_at: row.updated_at)
      end
    end
  end
end
