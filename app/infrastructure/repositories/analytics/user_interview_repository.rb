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
      # Avec expected_updated_at, l'écriture est conditionnelle (UPDATE ... WHERE updated_at = lu, ou INSERT sans ligne existante) : nil si perdue.
      def save(interview:, expected_updated_at: Ports::Analytics::UserInterviewPort::ANY_VERSION)
        values = { user_id: interview.user_id, contacted_at: interview.contacted_at, interviewed_at: interview.interviewed_at, notes: interview.notes }.compact
                                                                                                                                                  .merge(updated_by_id: interview.updated_by_id, updated_at: interview.updated_at || Time.current)
        return write_if_current(values, expected_updated_at) unless expected_updated_at.equal?(Ports::Analytics::UserInterviewPort::ANY_VERSION)

        Orm::AnalyticsUserInterview.upsert(values, unique_by: :user_id)
        find(user_id: interview.user_id)
      end

      private

      def write_if_current(values, expected)
        scope = Orm::AnalyticsUserInterview
        written = if expected.nil?
          scope.insert(values, unique_by: :user_id).rows.any?
        else
          scope.where(user_id: values[:user_id], updated_at: expected).update_all(values.except(:user_id)).positive?
        end
        written ? find(user_id: values[:user_id]) : nil
      end

      def entity(row)
        Entities::Analytics::UserInterview.new(user_id: row.user_id, contacted_at: row.contacted_at, interviewed_at: row.interviewed_at, notes: row.notes,
                                               updated_by_id: row.updated_by_id, updated_at: row.updated_at)
      end
    end
  end
end
