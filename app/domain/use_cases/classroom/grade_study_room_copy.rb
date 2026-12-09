# 🧠 DOMAINE · Juste ou faux par question et appréciation individuelle d'un participant
# Rôle : un correcteur marque chaque réponse d'un sujet libre après la clôture ; la note sur 20 est la somme des parts des questions justes, calculée seule ; elle figure au classement
# ADR  : 0153
module UseCases
  module Classroom
    class GradeStudyRoomCopy
      MAX_COMMENT = 1_000
      VERDICTS = { "correct" => :correct, "wrong" => :wrong }.freeze

      def initialize(policy:, results:, clock:)
        @policy = policy
        @results = results
        @clock = clock
      end

      # marks : { "q1" => "correct" | "wrong" | "" } (une question laissée vide n'est pas marquée) ; comment : l'appréciation, ou vide ; l'un des deux au moins.
      # Seul un sujet libre se marque par question ; un sujet corrigé seul se note tout seul et reçoit une appréciation.
      # → :not_found (séance absente ou élève non inscrit), :forbidden, :unavailable, :expired, :invalid.
      def call(session_id:, viewer:, student_id:, marks:, comment:)
        @results.locked(session_id:, viewer:, target_student_id: student_id) do |state|
          next Shared::Result.failure(:not_found) unless state&.subject

          grant = @policy.call(viewer, state)
          next Shared::Result.failure(:forbidden) unless grant&.grading

          now = @clock.call
          next Shared::Result.failure(:unavailable) unless state.window.state(now) == :closed
          next Shared::Result.failure(:expired) if Entities::Classroom::StudyRoomRetention.expired?(state.window.ends_at, now)
          next Shared::Result.failure(:not_found) unless state.target_enrolled

          scale = state.automatic ? {} : Entities::Classroom::StudyRoomScoring.manual_scale(state.question_keys)
          parsed = parse(marks, scale, comment)
          next Shared::Result.failure(:invalid) unless parsed

          @results.store_grade(session_id:, student_id:, mark: parsed[:mark], question_points: parsed[:points], comment: parsed[:comment], viewer:)
          Shared::Result.success
        end
      end

      private

      # → { mark:, points:, comment: } ou nil si rien n'est valable. Aucune marque soumise : mark et points restent nil et ne touchent pas la note déjà donnée. points : les points de chaque question marquée (sa part si juste, sinon 0).
      def parse(raw_marks, scale, raw_comment)
        text = raw_comment.to_s.strip
        return if text.length > MAX_COMMENT
        return unless raw_marks.is_a?(Hash)

        chosen = raw_marks.to_h { |key, value| [ key.to_s, value.to_s ] }.reject { |_, value| value.empty? }
        return unless chosen.all? { |key, value| scale.key?(key) && VERDICTS.key?(value) }
        return if chosen.empty? && text.empty?

        verdicts = chosen.transform_values { VERDICTS.fetch(it) }
        return { mark: nil, points: nil, comment: text.presence } if verdicts.empty?

        { mark: Entities::Classroom::StudyRoomScoring.mark(scale, verdicts).to_d, points: verdicts.to_h { |key, verdict| [ key, verdict == :correct ? scale.fetch(key) : 0.0 ] }, comment: text.presence }
      end
    end
  end
end
