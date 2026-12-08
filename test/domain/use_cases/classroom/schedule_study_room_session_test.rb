require "test_helper"

module UseCases
  module Classroom
    # ADR-0153 : validation de la programmation d'une séance et de sa source (leçon ou questions).
    class ScheduleStudyRoomSessionTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 12, 8, 10)

      class FakeSessions
        attr_reader :args

        def call(**args)
          @args = args
          ::Shared::Result.success
        end
      end

      def question(overrides = {}) = { "type" => "numeric", "prompt" => "2+2 ?", "details" => "" }.merge(overrides)

      def call(allowed: true, title: "Fractions", instructions: "", starts_at: NOW + 3600, ends_at: NOW + 7200,
               source: nil, questions: [ question ])
        sessions = FakeSessions.new
        result = ScheduleStudyRoomSession.new(policy: ->(_access) { allowed }, sessions:, clock: -> { NOW })
                                         .call(access: :access, title:, instructions:, starts_at:, ends_at:, source:, questions:)
        [ result, sessions ]
      end

      test "programme une séance valide avec ses questions" do
        result, sessions = call

        assert_predicate result, :success?
        assert_equal [ question ], sessions.args[:questions]
      end

      test "ignore les questions entièrement vides" do
        _, sessions = call(questions: [ question, { "type" => "numeric", "prompt" => "", "details" => "" } ])

        assert_equal 1, sessions.args[:questions].size
      end

      test "refuse sans droit" do
        result, sessions = call(allowed: false)

        assert_equal :forbidden, result.code
        assert_nil sessions.args
      end

      test "refuse un titre vide ou trop long et des consignes trop longues" do
        [ { title: "" }, { title: "x" * 121 }, { instructions: "x" * 4_001 } ].each do |bad|
          result, sessions = call(**bad)

          assert_equal :invalid, result.code
          assert_nil sessions.args
        end
      end

      test "refuse des dates absentes, passées ou inversées" do
        [ { starts_at: nil }, { ends_at: nil }, { starts_at: NOW - 60 }, { ends_at: NOW + 3600 } ].each do |bad|
          result, = call(**bad)

          assert_equal :invalid, result.code
        end
      end

      test "une séance avec source n'accepte aucune question" do
        assert_predicate call(source: :lesson, questions: [])[0], :success?
        assert_equal :invalid, call(source: :lesson)[0].code
      end

      test "une séance sans source exige de 1 à 5 questions valides" do
        bad = [ [], Array.new(6) { question }, [ question("type" => "inconnu") ], [ question("prompt" => "", "details" => "x") ],
                [ question("prompt" => "x" * 2_001) ], [ question("details" => "x" * 2_001) ] ]
        bad.each { |questions| assert_equal :invalid, call(questions:)[0].code }
        assert_predicate call(questions: Array.new(5) { question })[0], :success?
      end
    end
  end
end
