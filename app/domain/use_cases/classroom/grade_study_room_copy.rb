# 🧠 DOMAINE · Note et appréciation individuelles d'un participant
# Rôle : un correcteur note après la clôture ; la note n'est lue que par l'élève concerné et les correcteurs
# ADR  : 0153
module UseCases
  module Classroom
    class GradeStudyRoomCopy
      MAX_MARK = 20
      MAX_COMMENT = 1_000

      def initialize(policy:, results:, clock:)
        @policy = policy
        @results = results
        @clock = clock
      end

      # mark : « 14,5 » ou « 14.5 » sur 20, ou vide ; comment : l'appréciation, ou vide ; l'un des deux au moins.
      # → :not_found (séance absente ou élève non inscrit), :forbidden, :unavailable, :expired, :invalid.
      def call(session_id:, viewer:, student_id:, mark:, comment:)
        @results.locked(session_id:, viewer:, target_student_id: student_id) do |state|
          next Shared::Result.failure(:not_found) unless state&.subject

          grant = @policy.call(viewer, state)
          next Shared::Result.failure(:forbidden) unless grant&.grading

          now = @clock.call
          next Shared::Result.failure(:unavailable) unless state.window.state(now) == :closed
          next Shared::Result.failure(:expired) if Entities::Classroom::StudyRoomRetention.expired?(state.window.ends_at, now)
          next Shared::Result.failure(:not_found) unless state.target_enrolled

          parsed = parse(mark, comment)
          next Shared::Result.failure(:invalid) unless parsed

          @results.store_grade(session_id:, student_id:, mark: parsed.first, comment: parsed.last, viewer:)
          Shared::Result.success
        end
      end

      private

      # → [note | nil, appréciation | nil] ou nil si rien n'est valable.
      def parse(raw_mark, raw_comment)
        text = raw_comment.to_s.strip
        return if text.length > MAX_COMMENT

        mark = raw_mark.to_s.strip.empty? ? nil : Entities::Assessment::QuestionKinds::Numeric.parse(raw_mark)&.round(2)
        return if raw_mark.to_s.strip.present? && !mark&.between?(0, MAX_MARK)
        return if mark.nil? && text.empty?

        [ mark, text.presence ]
      end
    end
  end
end
