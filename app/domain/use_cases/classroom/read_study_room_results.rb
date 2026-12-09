# 🧠 DOMAINE · Lecture des rendus d'une séance terminée : réponses des autres, corrigé, notes sur 20 et classement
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

        loaded = @results.load(session_id:, corrections: state.automatic)
        Shared::Result.success(build(loaded, state, grant, viewer))
      end

      private

      def build(loaded, state, grant, viewer)
        scale = scale_of(loaded, state)
        key = answer_key(loaded, state)
        names = short_names(loaded.copies.reject { viewer.student && it.student_id == viewer.user_id })
        views = loaded.copies.map { copy_view(it, loaded, state, grant, viewer, scale, names) }
        Entities::Classroom::StudyRoomResults.new(questions: loaded.questions, scale:, key:, copies: (grant.copies ? views : []), ranking: ranking(views, state, viewer),
                                                  can_read_copies: grant.copies, can_rank: grant.ranking, can_grade: grant.grading, can_publish: grant.publishing && !state.key_published)
      end

      # Le barème de chaque question : les 20 points répartis à parts égales (entre les questions qui se corrigent seules, pour un sujet corrigé seul).
      def scale_of(loaded, state)
        return Entities::Classroom::StudyRoomScoring.auto_scale(loaded.questions, loaded.corrections) if state.automatic

        Entities::Classroom::StudyRoomScoring.manual_scale(loaded.questions.pluck("key"))
      end

      # Les participants, plus le lecteur lui-même s'il est absent : il y figure avec 0. Les autres absents n'y sont pas.
      def ranking(views, state, viewer)
        rows = views.map { { name: it.name, mark: it.mark, own: it.own } }
        rows << { name: "", mark: 0.0, own: true } if viewer.student && state.participation == :none
        Entities::Classroom::StudyRoomScoring.rank(rows)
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

      # Une note saisie à la main au lot E sur un sujet tiré d'un cours est ignorée : la note calculée des verdicts fait foi (seule l'appréciation reste lue).
      # Verdicts, points par question et appréciation : le lecteur pour sa copie, les correcteurs pour toutes. La note sur 20 est celle du classement, lue de tous.
      # Sujet corrigé seul : le verdict est celui de la correction ; sujet libre : celui que le correcteur a marqué (points > 0 : juste), absent tant que la copie n'est pas notée.
      def copy_view(row, loaded, state, grant, viewer, scale, names)
        own = viewer.student && row.student_id == viewer.user_id
        detailed = own || grant.grading
        grade = loaded.grades[row.student_id]
        verdicts = state.automatic ? verdicts(loaded, row.answers) : marked_verdicts(grade)
        Entities::Classroom::StudyRoomCopyView.new(
          student_public_id: row.public_id, name: display_name(row, own, grant, names), own:, answers: row.answers,
          verdicts: detailed ? verdicts : {}, points: detailed ? points(verdicts, scale) : {},
          mark: state.automatic ? Entities::Classroom::StudyRoomScoring.mark(scale, verdicts) : grade&.mark&.to_f, comment: (grade&.comment if detailed)
        )
      end

      def marked_verdicts(grade)
        (grade ? grade.question_points : {}).transform_values { it.positive? ? :correct : :wrong }
      end

      def points(verdicts, scale)
        verdicts.to_h { |key, verdict| [ key, verdict == :correct ? scale.fetch(key) : 0.0 ] }
      end

      def verdicts(loaded, answers)
        loaded.questions.to_h { [ it["key"], Entities::Classroom::StudyRoomGrading.verdict(it, loaded.corrections.fetch(it["key"], {}), answers[it["key"]]) ] }.compact
      end

      # Les correcteurs voient le nom entier ; entre élèves, le prénom et l'initiale du nom (les salles privées croisent les établissements).
      def display_name(row, own, grant, names)
        return "#{row.first_name} #{row.last_name}" if grant.grading
        return row.first_name if own

        names.fetch(row.student_id) { row.first_name }
      end

      # Homonymes (« Bintou D. » deux fois) : un numéro les distingue (« Bintou D. 1 », « Bintou D. 2 »), sans jamais dévoiler plus du nom
      # (les salles privées croisent les établissements). Le numéro suit l'identifiant public, ordre neutre et stable ; le lecteur, qui se lit « Toi », n'en prend pas.
      def short_names(rows)
        names = rows.to_h { [ it.student_id, [ it.first_name, ("#{it.last_name.first}." if it.last_name.present?) ].compact.join(" ") ] }
        rows.group_by { names[it.student_id] }.each_value do |same|
          next if same.size < 2

          same.sort_by(&:public_id).each_with_index { |row, index| names[row.student_id] = "#{names[row.student_id]} #{index + 1}" }
        end
        names
      end
    end
  end
end
