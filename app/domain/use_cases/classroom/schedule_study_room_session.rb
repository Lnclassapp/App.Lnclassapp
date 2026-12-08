# 🧠 DOMAINE · Validation de la programmation et de sa source
# ADR : 0153
module UseCases
  module Classroom
    class ScheduleStudyRoomSession
      MAX_QUESTIONS = 5
      QUESTION_TYPES = %w[true_false single_choice multiple_correct_2 multiple_correct_3 fill_blank numeric ordering matching select written notebook].freeze

      def initialize(policy:, sessions:, clock:)
        @policy = policy
        @sessions = sessions
        @clock = clock
      end

      def call(access:, title:, instructions:, starts_at:, ends_at:, source:, questions:)
        return Shared::Result.failure(:forbidden) unless @policy.call(access)
        return Shared::Result.failure(:invalid) unless title.length.between?(1, 120) && instructions.length <= 4_000
        return Shared::Result.failure(:invalid) unless starts_at && ends_at && starts_at > @clock.call && ends_at > starts_at

        questions = questions.reject { |row| row.values_at("prompt", "details").all?(&:empty?) }
        return Shared::Result.failure(:invalid) unless source ? questions.empty? : valid_questions?(questions)

        @sessions.call(access:, title:, instructions:, starts_at:, ends_at:, source:, questions:)
      end

      private

      def valid_questions?(questions)
        questions.length.between?(1, MAX_QUESTIONS) && questions.all? do |row|
          QUESTION_TYPES.include?(row["type"]) && row["prompt"].length.between?(1, 2_000) && row["details"].length <= 2_000
        end
      end
    end
  end
end
