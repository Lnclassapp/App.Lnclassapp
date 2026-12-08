# 🧠 DOMAINE · Lecture des rendus d'une séance terminée : réponses des autres, corrigé, note individuelle privée
# Rôle : après la clôture seulement et dans la durée de conservation ; chaque lecteur reçoit ce que la politique lui accorde et rien de plus
# ADR  : 0153
module UseCases
  module Classroom
    class ReadStudyRoomResults
      def initialize(policy:, results:, clock:)
        @policy = policy
        @results = results
        @clock = clock
      end

      # → success(StudyRoomResults) ; :not_found (séance ou sujet absents), :forbidden, :unavailable (avant la clôture), :expired (conservation écoulée).
      def call(session_id:, viewer:)
        state = @results.state(session_id:, viewer:)
        return Shared::Result.failure(:not_found) unless state&.subject

        grant = @policy.call(viewer, state)
        return Shared::Result.failure(:forbidden) unless grant

        now = @clock.call
        return Shared::Result.failure(:unavailable) unless state.window.state(now) == :closed
        return Shared::Result.failure(:expired) if Entities::Classroom::StudyRoomRetention.expired?(state.window.ends_at, now)

        loaded = @results.load(session_id:, copies: grant.copies, corrections: state.automatic, grades: grades_scope(grant, viewer))
        Shared::Result.success(build(loaded, state, grant, viewer))
      end

      private

      def grades_scope(grant, viewer)
        return :all if grant.grading

        viewer.user_id if grant.copies
      end

      def build(loaded, state, grant, viewer)
        key = answer_key(loaded, state)
        copies = loaded.copies.map { copy_view(it, loaded, state, grant, viewer) }
        Entities::Classroom::StudyRoomResults.new(questions: loaded.questions, key:, copies:, can_read_copies: grant.copies, can_grade: grant.grading, can_publish: grant.publishing && !state.key_published)
      end

      def answer_key(loaded, state)
        if state.automatic
          entries = loaded.questions.to_h { [ it["key"], automatic_entry(it, loaded.corrections.fetch(it["key"], {})) ] }.compact_blank
          Entities::Classroom::StudyRoomAnswerKey.new(kind: :automatic, entries:)
        elsif state.key_published
          Entities::Classroom::StudyRoomAnswerKey.new(kind: :manual, entries: loaded.key_entries.transform_values { { "text" => it } })
        else
          Entities::Classroom::StudyRoomAnswerKey.new(kind: :pending, entries: {})
        end
      end

      def automatic_entry(question, correction)
        { "text" => Entities::Classroom::StudyRoomGrading.expected(question, correction), "explanation" => correction["explanation"].presence }.compact
      end

      def copy_view(row, loaded, state, grant, viewer)
        own = viewer.student && row.student_id == viewer.user_id
        judged = state.automatic && (own || grant.grading)
        grade = loaded.grades[row.student_id]
        Entities::Classroom::StudyRoomCopyView.new(
          student_public_id: row.public_id, name: display_name(row, own, grant), own:, answers: row.answers,
          verdicts: judged ? verdicts(loaded, row.answers) : {}, score: judged ? Entities::Classroom::StudyRoomGrading.score(loaded.questions, loaded.corrections, row.answers) : nil,
          mark: grade&.mark, comment: grade&.comment
        )
      end

      def verdicts(loaded, answers)
        loaded.questions.to_h { [ it["key"], Entities::Classroom::StudyRoomGrading.verdict(it, loaded.corrections.fetch(it["key"], {}), answers[it["key"]]) ] }.compact
      end

      # Les correcteurs voient le nom entier ; entre élèves, le prénom et l'initiale du nom (les salles privées croisent les établissements).
      def display_name(row, own, grant)
        return "#{row.first_name} #{row.last_name}" if grant.grading
        return row.first_name if own

        "#{row.first_name} #{row.last_name.to_s.first}.".strip
      end
    end
  end
end
