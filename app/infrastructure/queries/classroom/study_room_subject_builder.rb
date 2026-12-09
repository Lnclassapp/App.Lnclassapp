# 🔌 INFRA · Compose le sujet figé d'une séance : les questions à rendre et, à part, leur correction
# ADR : 0153
module Queries
  module Classroom
    class StudyRoomSubjectBuilder
      Subject = Data.define(:questions, :corrections)

      INPUT_BY_TYPE = {
        "true_false" => "choice_one", "single_choice" => "choice_one", "multiple_correct_2" => "choice_many", "multiple_correct_3" => "choice_many",
        "fill_blank" => "blanks_text", "numeric" => "blanks_text", "select" => "blanks_select", "ordering" => "order", "matching" => "match",
        "written" => "long_text", "notebook" => "long_text"
      }.freeze

      def call(session)
        questions = []
        corrections = {}
        if session.course_id
          lesson_exercises(session).each do |exercise|
            exercise.questions.includes(:answers).each_with_index do |question, index|
              key = "q#{questions.size + 1}"
              rendered, correction = from_question(session, question, key)
              rendered["exercise"] = exercise.title if index.zero?
              rendered["statement"] = exercise.statement.to_s if index.zero? && exercise.statement.present?
              questions << rendered
              corrections[key] = correction
            end
          end
        else
          session.custom_questions.each_with_index do |row, index|
            key = "q#{index + 1}"
            questions << custom_question(row, key)
            corrections[key] = {}
          end
        end
        Subject.new(questions:, corrections:)
      end

      private

      # Un sujet libre n'a ni propositions ni correction : seul « Vrai ou faux » sait se rendre en choix (Vrai, Faux), corrigé à la main ;
      # les autres formats restent une réponse rédigée (recette Develop du 2026-12-09, défaut 4).
      def custom_question(row, key)
        question = { "key" => key, "type" => row["type"], "input" => "long_text", "prompt" => row["prompt"], "details" => row["details"] }
        return question unless row["type"] == "true_false"

        options = %w[true false].each_with_index.map { |value, index| { "id" => "o#{index + 1}", "text" => I18n.t("study_rooms.true_false_options.#{value}") } }
        question.merge("input" => "choice_one", "options" => options)
      end

      def lesson_exercises(session)
        found = Orm::Exercise.where(public_id: session.exercise_public_ids, course_id: session.course_id, status: "published").index_by(&:public_id)
        session.exercise_public_ids.filter_map { found[it] }
      end

      def from_question(session, question, key)
        type = question.question_type
        input = INPUT_BY_TYPE.fetch(type)
        base = { "key" => key, "type" => type, "input" => input, "prompt" => question.content, "points" => question.points.to_f }
        rendered, correction = send(:"build_#{input}", session, question, base)
        [ rendered, correction.merge("explanation" => question.explanation.to_s) ]
      end

      def build_choice_one(_session, question, base)
        answers = question.answers.to_a
        options = answers.each_with_index.map { |answer, index| { "id" => "o#{index + 1}", "text" => answer.content } }
        [ base.merge("options" => options), { "correct" => ids_where(answers, options, &:correct) } ]
      end

      def build_choice_many(session, question, base)
        rendered, correction = build_choice_one(session, question, base)
        [ rendered.merge("pick" => correction["correct"].size), correction ]
      end

      def build_blanks_text(_session, question, base)
        cases = cases_of(question)
        rendered = base.merge("blanks" => cases.size, "unit" => question.unit.to_s)
        correction = if question.question_type == "numeric"
          { "values" => cases.map { it.first&.content.to_s }, "tolerance" => question.numeric_tolerance.to_f }
        else
          { "accepted" => cases.map { |accepted| accepted.map(&:content) } }
        end
        [ rendered, correction ]
      end

      def build_blanks_select(_session, question, base)
        cases = cases_of(question)
        blank_options = cases.map { |options| options.each_with_index.map { |answer, index| { "id" => "o#{index + 1}", "text" => answer.content } } }
        correct = cases.map { |options| (found = options.index(&:correct)) && "o#{found + 1}" }
        [ base.merge("blanks" => cases.size, "blank_options" => blank_options), { "correct" => correct } ]
      end

      def build_order(session, question, base)
        answers = question.answers.to_a
        shuffled = shuffle(session, question, answers)
        options = shuffled.each_with_index.map { |answer, index| { "id" => "o#{index + 1}", "text" => answer.content } }
        order = answers.map { |answer| options[shuffled.index(answer)]["id"] }
        [ base.merge("options" => options), { "order" => order } ]
      end

      def build_match(session, question, base)
        answers = question.answers.to_a
        left = answers.each_with_index.map { |answer, index| { "id" => "l#{index + 1}", "text" => answer.content } }
        shuffled = shuffle(session, question, answers)
        right = shuffled.each_with_index.map { |answer, index| { "id" => "r#{index + 1}", "text" => answer.match_content.to_s } }
        pairs = answers.each_with_index.to_h { |answer, index| [ left[index]["id"], right[shuffled.index(answer)]["id"] ] }
        [ base.merge("options" => left, "choices" => right), { "pairs" => pairs } ]
      end

      def build_long_text(_session, question, base)
        [ base.merge("starter" => question.starter.to_s), { "criteria" => question.criteria } ]
      end

      def cases_of(question) = Entities::Assessment::QuestionKinds::Blanks.cases(question.answers.to_a)

      def ids_where(answers, options, &)
        answers.each_index.select { |index| yield answers[index] }.map { options[it]["id"] }
      end

      # Le mélange d'une question est celui de la séance : le même pour tous, et jamais l'ordre de la correction.
      def shuffle(session, question, answers)
        shuffled = answers.shuffle(random: Random.new(session.id ^ question.id))
        shuffled == answers && answers.size > 1 ? shuffled.rotate : shuffled
      end
    end
  end
end
