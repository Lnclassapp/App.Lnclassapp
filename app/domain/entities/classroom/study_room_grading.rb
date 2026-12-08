# 🧠 DOMAINE · Entities::Classroom::StudyRoomGrading
# Rôle : corrige une réponse sur le sujet figé d'une séance tirée d'un cours : verdict par question, bonne réponse en texte, points ; une réponse rédigée n'a pas de verdict
# ADR  : 0153
module Entities
  module Classroom
    module StudyRoomGrading
      Score = Data.define(:earned, :total)

      # → :correct, :wrong, :blank, ou nil quand la question ne se corrige pas seule : réponse rédigée, ou correction absente ou incomplète.
      def self.verdict(question, correction, answer)
        return unless gradable?(question, correction)
        return :blank if empty?(answer)

        correct?(question, correction, answer) ? :correct : :wrong
      end

      # Toute la question ou rien : les points d'une question juste. Une question non corrigeable sort du total ; nil sans question corrigeable.
      def self.score(questions, corrections, answers)
        graded = questions.select { gradable?(it, corrections.fetch(it["key"], {})) }
        total = graded.sum { it.fetch("points").to_f }
        return unless total.positive?

        earned = graded.select { verdict(it, corrections.fetch(it["key"], {}), answers[it["key"]]) == :correct }.sum { it.fetch("points").to_f }
        Score.new(earned:, total:)
      end

      # La bonne réponse en texte, ou nil quand la correction n'en donne pas (réponse rédigée sans critère).
      def self.expected(question, correction)
        texts = texts_of(question)
        case question["input"]
        when "choice_one", "choice_many" then correction["correct"].to_a.map { texts.fetch(it, it) }.join(" · ")
        when "blanks_text" then expected_text(question, correction)
        when "blanks_select" then selected_texts(question, correction)
        when "order" then correction["order"].to_a.map { texts.fetch(it, it) }.join(" → ")
        when "match" then correction["pairs"].to_h.map { |left, right| "#{texts.fetch(left, left)} → #{texts.fetch(right, right)}" }.join(" · ")
        else correction["criteria"].presence&.to_s
        end
      end

      # Faux pour une réponse rédigée ou une correction à laquelle il manque de quoi juger ; une question d'un genre inconnu reste « corrigeable » et lève dans correct?.
      def self.gradable?(question, correction)
        case question["input"]
        when "long_text" then false
        when "choice_one", "choice_many", "blanks_select" then filled?(correction["correct"])
        when "order" then filled?(correction["order"])
        when "match" then correction["pairs"].present?
        when "blanks_text" then question["type"] == "numeric" ? filled?(correction["values"]) : correction["accepted"].present? && correction["accepted"].all? { filled?(it) }
        else true
        end
      end

      def self.filled?(list) = list.present? && list.all? { it.to_s.strip.present? || it.is_a?(Array) && it.any? { |item| item.to_s.strip.present? } }

      def self.empty?(answer)
        case answer
        when Array then answer.all? { it.to_s.strip.empty? }
        when Hash then answer.values.all? { it.to_s.strip.empty? }
        else answer.to_s.strip.empty?
        end
      end

      def self.correct?(question, correction, answer)
        case question["input"]
        when "choice_one" then answer.is_a?(String) && correction["correct"].to_a == [ answer ]
        when "choice_many" then answer.is_a?(Array) && answer.sort == correction["correct"].to_a.sort
        when "blanks_text" then answer.is_a?(Array) && blanks_correct?(question, correction, answer)
        when "blanks_select" then answer.is_a?(Array) && answer == correction["correct"]
        when "order" then answer.is_a?(Hash) && correction["order"].each_with_index.all? { |id, index| answer[id] == (index + 1).to_s }
        when "match" then answer.is_a?(Hash) && answer == correction["pairs"]
        else raise ArgumentError, "unknown question input: #{question["input"].inspect}"
        end
      end

      def self.blanks_correct?(question, correction, answer)
        if question["type"] == "numeric"
          correction["values"].each_with_index.all? { |value, index| numeric_close?(question, value, answer[index], correction["tolerance"].to_f) }
        else
          correction["accepted"].each_with_index.all? do |accepted, index|
            accepted.any? { Assessment::QuestionKinds::FillBlank.normalize(it) == Assessment::QuestionKinds::FillBlank.normalize(answer[index]) }
          end
        end
      end

      def self.numeric_close?(question, expected, given, tolerance)
        wanted = Assessment::QuestionKinds::Numeric.parse(expected)
        read = Assessment::QuestionKinds::Numeric.parse(Assessment::QuestionKinds::Numeric.without_unit(given, question["unit"]))
        wanted && read && (read - wanted).abs <= tolerance
      end

      def self.texts_of(question)
        (question["options"].to_a + question["choices"].to_a).to_h { [ it["id"], it["text"] ] }
      end

      def self.expected_text(question, correction)
        if question["type"] == "numeric"
          correction["values"].to_a.map { [ it, question["unit"].presence ].compact.join(" ") }.join(" · ")
        else
          correction["accepted"].to_a.map { it.join(" / ") }.join(" · ")
        end
      end

      def self.selected_texts(question, correction)
        correction["correct"].to_a.each_with_index.map do |id, index|
          question["blank_options"][index].to_a.find { it["id"] == id }&.fetch("text")
        end.compact.join(" · ")
      end

      private_class_method :gradable?, :filled?, :empty?, :correct?, :blanks_correct?, :numeric_close?, :texts_of, :expected_text, :selected_texts
    end
  end
end
