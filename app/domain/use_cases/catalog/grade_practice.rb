# 🧠 DOMAINE · UseCases::Catalog::GradePractice
# Rôle : corrige la notion déjà autorisée par le parcours connecté ou le pilote public.
# ADR  : 0119, 0152
module UseCases
  module Catalog
    class GradePractice
      def call(notion:, digest:, responses:)
        return Shared::Result.failure(:conflict, errors: { base: [ :changed ] }) unless notion.practice.digest == digest

        results = notion.practice.questions.map { |question| judge(question, notion.practice.digest, input_for(responses, question)) }
        Shared::Result.success(CheckPractice::Check.new(questions: results, status: status_of(results), practice: CheckPractice.shown(notion.practice), notion_name: notion.name))
      end

      # Relit le corrigé déjà débloqué, sans juger une nouvelle réponse.
      def correction(notion:)
        results = notion.practice.questions.map do |question|
          CheckPractice::QuestionResult.new(number: question.position, kind_name: question.kind_name, verdicts: [],
                                            expected: CheckPractice.expected_for(question), explanation: question.explanation)
        end
        CheckPractice::Check.new(questions: results, status: :done, practice: CheckPractice.shown(notion.practice), notion_name: notion.name)
      end

      private

      def input_for(responses, question)
        input = responses.is_a?(Hash) ? responses[question.id.to_s] : nil
        input.is_a?(Hash) ? input : {}
      end

      def judge(question, digest, input)
        verdicts = verdicts_for(question, digest, input)
        CheckPractice::QuestionResult.new(number: question.position, kind_name: question.kind_name, verdicts:, expected: CheckPractice.expected_for(question), explanation: question.explanation)
      end

      def verdicts_for(question, digest, input)
        case question.kind_name
        when "written", "notebook" then []
        when "numeric", "fill_blank" then text_verdicts(question, texts(input, question))
        when "select" then select_verdicts(question, digest, input)
        when "choice" then [ choice_verdict(question, digest, input) ]
        else [ order_verdict(question, digest, input) ]
        end
      end

      # Une saisie vide est « à compléter » ; une seule case est jugée par la règle de la copie, plusieurs par la règle de chaque case.
      def text_verdicts(question, texts)
        return [ single_text_verdict(question, texts.first) ] if question.blanks == 1

        question.blank_results(texts).each_with_index.map { |ok, index| texts[index].strip.empty? ? :blank : (ok ? :correct : :wrong) }
      end

      def single_text_verdict(question, text)
        return :blank if text.strip.empty?

        question.well_formed?(text) && question.correct?(text) ? :correct : :wrong
      end

      def texts(input, question)
        given = input["blanks"].is_a?(Hash) ? input["blanks"] : {}
        Array.new(question.blanks) { given[it.to_s].to_s.slice(0, CheckPractice::TEXT_MAX) }
      end

      # Chaque case est une liste déroulante : l'indice d'affichage de la proposition choisie, ou rien.
      def select_verdicts(question, digest, input)
        shuffled = CheckPractice.display_ids(digest, question)
        given = input["blanks"].is_a?(Hash) ? input["blanks"] : {}
        picked = Array.new(question.blanks) { shuffled_at(shuffled, given[it.to_s]) }
        return [ select_verdict(question, picked.first) ] if question.blanks == 1

        results = question.blank_results(picked)
        picked.each_with_index.map { |id, index| id.nil? ? :blank : (results[index] ? :correct : :wrong) }
      end

      # La proposition que désigne l'indice posté ; rien si l'indice est vide, illisible ou hors des bornes.
      def shuffled_at(shuffled, value)
        at = index_of(value)
        shuffled[at] if at&.between?(0, shuffled.size - 1)
      end

      def select_verdict(question, id)
        return :blank if id.nil?

        question.well_formed?([ id ]) && question.correct?([ id ]) ? :correct : :wrong
      end

      def choice_verdict(question, digest, input)
        indices = Array(input["ids"]).map { index_of(it) }
        return :blank if indices.empty?

        ids = indices.all? ? Entities::Assessment::AnswerShuffle.select(CheckPractice.display_ids(digest, question), indices) : []
        question.well_formed?(ids) && question.correct?(ids) ? :correct : :wrong
      end

      # Un rang laissé sur « Choisir » est une case à compléter ; un ordre qui n'est pas une permutation est faux.
      def order_verdict(question, digest, input)
        given = Array(input["order"]).first(question.answers.size)
        return :blank if given.size < question.answers.size || given.any? { it.to_s.strip.empty? }

        indices = given.map { index_of(it) }
        ids = indices.all? ? Entities::Assessment::AnswerShuffle.pick(CheckPractice.display_ids(digest, question), indices) : []
        question.well_formed?(ids) && question.correct?(ids) ? :correct : :wrong
      end

      def index_of(value) = Integer(value.to_s, 10, exception: false)

      def status_of(results)
        verdicts = results.flat_map(&:verdicts)
        return :done if verdicts.empty?
        return :some_wrong if verdicts.include?(:wrong)

        verdicts.include?(:blank) ? :incomplete : :all_correct
      end
    end
  end
end
