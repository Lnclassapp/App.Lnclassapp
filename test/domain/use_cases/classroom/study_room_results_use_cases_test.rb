require "test_helper"

module UseCases
  module Classroom
    # Lecture, publication du corrigé et note : chaque refus se décide sur l'état lu par le dépôt, sans base.
    class StudyRoomResultsUseCasesTest < ActiveSupport::TestCase
      Repository = Repositories::Classroom::StudyRoomResultsRepository

      class FakeResults
        attr_reader :published, :graded, :loads, :last_load

        def initialize(state, loaded: nil)
          @state = state
          @loaded = loaded
          @loads = 0
        end

        def state(session_id:, viewer:, target_student_id: nil) = @state

        def locked(session_id:, viewer:, target_student_id: nil)
          yield @state
        end

        def load(session_id:, copies:, corrections:, grades:)
          @loads += 1
          @last_load = { copies:, corrections:, grades: }
          @loaded
        end

        def publish_key(session_id:, entries:, viewer:, at:) = @published = entries

        def store_grade(session_id:, student_id:, mark:, comment:, viewer:) = @graded = [ mark, comment ]
      end

      setup do
        @starts = Time.utc(2026, 12, 8, 10)
        @ends = @starts + 30.minutes
        @teacher = Entities::Classroom::StudyRoomViewer.new(user_id: 1, invitation_id: nil, student: false, grader: true)
      end

      def state(**overrides)
        Repository::State.new(**{ window: Entities::Classroom::StudyRoomWindow.new(starts_at: @starts, ends_at: @ends), participation: :none, organizer_id: 9,
                                  organizer_invitation_id: nil, subject: true, automatic: false, key_published: false, target_enrolled: true, question_keys: %w[q1] }.merge(overrides))
      end

      def policy = Policies::Classroom::StudyRoomResultsPolicy.method(:read)

      def read(results, viewer: @teacher, at: @ends) = ReadStudyRoomResults.new(policy:, results:, clock: -> { at }).call(session_id: 1, viewer:)

      def publish(results, viewer: @teacher, at: @ends, entries: { "q1" => "Corrigé" })
        PublishStudyRoomAnswerKey.new(policy:, results:, clock: -> { at }).call(session_id: 1, viewer:, entries:)
      end

      def grade(results, viewer: @teacher, at: @ends, mark: "12", comment: "")
        GradeStudyRoomCopy.new(policy:, results:, clock: -> { at }).call(session_id: 1, viewer:, student_id: 5, mark:, comment:)
      end

      test "a missing session or a session never opened is not found by the three use cases" do
        [ nil, state(subject: false) ].each do |missing|
          results = FakeResults.new(missing)
          assert_equal :not_found, read(results).code
          assert_equal :not_found, publish(results).code
          assert_equal :not_found, grade(results).code
          assert_equal 0, results.loads
        end
      end

      test "nothing is loaded before the deadline and nothing is read once the retention is over" do
        results = FakeResults.new(state)

        assert_equal :unavailable, read(results, at: @ends - 1).code
        assert_equal :unavailable, publish(results, at: @ends - 1).code
        assert_equal :unavailable, grade(results, at: @ends - 1).code
        late = Time.utc(2027, 9, 1)
        assert_equal :expired, read(results, at: late).code
        assert_equal :expired, publish(results, at: late).code
        assert_equal :expired, grade(results, at: late).code
        assert_equal 0, results.loads
      end

      test "a student removed from the session reads, publishes and grades nothing" do
        student = Entities::Classroom::StudyRoomViewer.new(user_id: 2, invitation_id: nil, student: true, grader: false)
        results = FakeResults.new(state(participation: :removed, organizer_id: 2))

        assert_equal :forbidden, read(results, viewer: student).code
        assert_equal :forbidden, publish(results, viewer: student).code
        assert_equal :forbidden, grade(results, viewer: student).code
        assert_equal :forbidden, read(results, viewer: Entities::Classroom::StudyRoomViewer.new(user_id: nil, invitation_id: nil, student: false, grader: false)).code
      end

      test "an organizer who did not take part publishes the key but cannot grade nor read copies" do
        organizer = Entities::Classroom::StudyRoomViewer.new(user_id: 9, invitation_id: nil, student: true, grader: false)
        results = FakeResults.new(state)

        assert publish(results, viewer: organizer).success?
        assert_equal({ "q1" => "Corrigé" }, results.published)
        assert_equal :forbidden, grade(results, viewer: organizer).code
        invited = Entities::Classroom::StudyRoomViewer.new(user_id: nil, invitation_id: 4, student: false, grader: false)
        assert_equal :forbidden, publish(FakeResults.new(state(organizer_invitation_id: 4)), viewer: invited).code
      end

      test "the key is published once, with clean entries, and never on an automatic subject" do
        assert_equal :conflict, publish(FakeResults.new(state(key_published: true))).code
        assert_equal :forbidden, publish(FakeResults.new(state(automatic: true))).code
        [ nil, "texte", { "q9" => "x" }, { "q1" => 3 }, { "q1" => "x" * 2001 }, { "q1" => " " }, {} ].each do |entries|
          assert_equal :invalid, publish(FakeResults.new(state), entries:).code, entries.inspect
        end
        results = FakeResults.new(state)
        assert publish(results, entries: { "q1" => "  Corrigé  " }).success?
        assert_equal({ "q1" => "Corrigé" }, results.published)
      end

      test "a grade needs an enrolled student, a mark between 0 and 20 or a comment" do
        assert_equal :not_found, grade(FakeResults.new(state(target_enrolled: false))).code
        [ [ "21", "" ], [ "-1", "" ], [ "x", "" ], [ "", "" ], [ "10", "x" * 1001 ] ].each do |mark, comment|
          assert_equal :invalid, grade(FakeResults.new(state), mark:, comment:).code, [ mark, comment ].inspect
        end
        results = FakeResults.new(state)
        assert grade(results, mark: "14,555", comment: " Bien ").success?
        assert_equal [ BigDecimal("14.56"), "Bien" ], results.graded
        assert grade(results, mark: "", comment: "Seulement").success?
        assert_equal [ nil, "Seulement" ], results.graded
      end

      test "each reader asks the repository for the copies, corrections and grades their rights allow" do
        loaded = Repository::Loaded.new(questions: [], corrections: {}, copies: [], key_entries: {}, grades: {})
        student = Entities::Classroom::StudyRoomViewer.new(user_id: 2, invitation_id: nil, student: true, grader: false)
        absent = Entities::Classroom::StudyRoomViewer.new(user_id: 3, invitation_id: nil, student: true, grader: false)

        results = FakeResults.new(state(automatic: true), loaded:)
        assert read(results).success?
        assert_equal({ copies: true, corrections: true, grades: :all }, results.last_load)

        results = FakeResults.new(state(participation: :enrolled, automatic: false), loaded:)
        assert read(results, viewer: student).success?
        assert_equal({ copies: true, corrections: false, grades: 2 }, results.last_load)

        results = FakeResults.new(state(participation: :none, automatic: false), loaded:)
        assert read(results, viewer: absent).success?
        assert_equal({ copies: false, corrections: false, grades: nil }, results.last_load)
      end

      test "a student reads only his own verdicts and grade, and the names of the others are shortened" do
        questions = [ { "key" => "q1", "input" => "choice_one", "points" => 1.0, "options" => [ { "id" => "o1", "text" => "A" } ] } ]
        rows = [ Repository::CopyRow.new(student_id: 2, public_id: "me", first_name: "Awa", last_name: "Koné", answers: { "q1" => "o1" }),
                 Repository::CopyRow.new(student_id: 3, public_id: "peer", first_name: "Bintou", last_name: "Traoré", answers: { "q1" => "o2" }) ]
        loaded = Repository::Loaded.new(questions:, corrections: { "q1" => { "correct" => [ "o1" ] } }, copies: rows, key_entries: {},
                                        grades: { 2 => Repository::GradeRow.new(mark: BigDecimal("15"), comment: "Bien") })
        results = FakeResults.new(state(participation: :enrolled, automatic: true), loaded:)
        student = Entities::Classroom::StudyRoomViewer.new(user_id: 2, invitation_id: nil, student: true, grader: false)

        view = read(results, viewer: student).value
        me, peer = view.copies
        assert_equal [ "Awa", { "q1" => :correct }, 15 ], [ me.name, me.verdicts, me.mark ]
        assert_equal [ "Bintou T.", {}, nil, nil ], [ peer.name, peer.verdicts, peer.score, peer.mark ]
        assert_equal :automatic, view.key.kind
        assert_equal({ "q1" => { "text" => "A" } }, view.key.entries)
        assert_not view.can_publish
        graded = read(results).value
        assert_equal [ "Awa Koné", "Bintou Traoré" ], graded.copies.map(&:name)
        assert_equal [ :correct, :wrong ], graded.copies.map { it.verdicts["q1"] }
      end
    end
  end
end
