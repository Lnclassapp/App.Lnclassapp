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

        def load(session_id:, corrections:)
          @loads += 1
          @last_load = { corrections: }
          @loaded
        end

        def publish_key(session_id:, entries:, viewer:, at:) = @published = entries

        def store_grade(session_id:, student_id:, mark:, question_points:, comment:, viewer:) = @graded = [ mark, question_points, comment ]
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

      def grade(results, viewer: @teacher, at: @ends, marks: { "q1" => "correct" }, comment: "")
        GradeStudyRoomCopy.new(policy:, results:, clock: -> { at }).call(session_id: 1, viewer:, student_id: 5, marks:, comment:)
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

      test "a grade needs an enrolled student, a right or wrong mark per question or a comment" do
        assert_equal :not_found, grade(FakeResults.new(state(target_enrolled: false))).code
        two = state(question_keys: %w[q1 q2])
        [ [ { "q1" => "maybe" }, "" ], [ { "q9" => "correct" }, "" ], [ {}, "" ], [ { "q1" => "" }, " " ],
          [ { "q1" => "correct" }, "x" * 1001 ], [ nil, "" ], [ "texte", "" ] ].each do |marks, comment|
          assert_equal :invalid, grade(FakeResults.new(two), marks:, comment:).code, [ marks, comment ].inspect
        end
        results = FakeResults.new(two)
        assert grade(results, marks: { "q1" => "correct", "q2" => "wrong" }, comment: " Bien ").success?
        assert_equal [ BigDecimal("10"), { "q1" => 10.0, "q2" => 0.0 }, "Bien" ], results.graded
        assert grade(results, marks: { "q1" => "", "q2" => "" }, comment: "Seulement").success?
        assert_equal [ nil, nil, "Seulement" ], results.graded
        assert grade(results, marks: { "q1" => "", "q2" => "correct" }).success?
        assert_equal [ BigDecimal("10"), { "q2" => 10.0 }, nil ], results.graded
        assert grade(results, marks: { "q1" => "wrong" }).success?
        assert_equal [ BigDecimal("0"), { "q1" => 0.0 }, nil ], results.graded
      end

      test "the twenty points are shared between the questions and a lesson subject is never marked by hand" do
        three = FakeResults.new(state(question_keys: %w[q1 q2 q3]))
        assert grade(three, marks: { "q1" => "correct", "q2" => "correct", "q3" => "correct" }).success?
        assert_equal [ BigDecimal("20"), { "q1" => 6.5, "q2" => 6.5, "q3" => 7.0 } ], three.graded.first(2)
        automatic = FakeResults.new(state(automatic: true))
        assert_equal :invalid, grade(automatic, marks: { "q1" => "correct" }).code
        assert_equal :invalid, grade(automatic, marks: {}, comment: "").code
        assert grade(automatic, marks: {}, comment: "Revois la leçon").success?
        assert_equal [ nil, nil, "Revois la leçon" ], automatic.graded
      end

      test "each reader asks the repository for the copies, corrections and grades their rights allow" do
        loaded = Repository::Loaded.new(questions: [], corrections: {}, copies: [], key_entries: {}, grades: {})
        student = Entities::Classroom::StudyRoomViewer.new(user_id: 2, invitation_id: nil, student: true, grader: false)
        absent = Entities::Classroom::StudyRoomViewer.new(user_id: 3, invitation_id: nil, student: true, grader: false)

        results = FakeResults.new(state(automatic: true), loaded:)
        assert read(results).success?
        assert_equal({ corrections: true }, results.last_load)

        results = FakeResults.new(state(participation: :enrolled, automatic: false), loaded:)
        assert read(results, viewer: student).success?
        assert_equal({ corrections: false }, results.last_load)

        results = FakeResults.new(state(participation: :none, automatic: false), loaded:)
        assert read(results, viewer: absent).success?
        assert_equal({ corrections: false }, results.last_load)
      end

      # Recette Develop du 2026-12-09, défaut 6 : deux « Bintou D. » côte à côte. Un numéro les distingue, sans jamais dévoiler plus du nom.
      test "homonyms are numbered by public id, never lengthened, and the grader keeps the full names" do
        rows = [ [ 10, "p3", "Bintou", "Doumbia" ], [ 11, "p1", "Bintou", "Diallo" ], [ 12, "p2", "Moussa", "Traoré" ], [ 13, "p5", "Fatou", "Bamba" ],
                 [ 14, "p4", "Fatou", "Bamba" ], [ 15, "p6", "Ali", "" ], [ 2, "p0", "Bintou", "Dosso" ] ]
        copies = rows.map { |id, public_id, first, last| Repository::CopyRow.new(student_id: id, public_id:, first_name: first, last_name: last, answers: {}) }
        loaded = Repository::Loaded.new(questions: [], corrections: {}, copies:, key_entries: {}, grades: {})
        student = Entities::Classroom::StudyRoomViewer.new(user_id: 2, invitation_id: nil, student: true, grader: false)
        results = FakeResults.new(state(participation: :enrolled, automatic: false, question_keys: []), loaded:)

        names = read(results, viewer: student).value.copies.to_h { [ it.student_public_id, it.name ] }
        assert_equal({ "p0" => "Bintou", "p1" => "Bintou D. 1", "p3" => "Bintou D. 2", "p2" => "Moussa T.", "p4" => "Fatou B. 1", "p5" => "Fatou B. 2", "p6" => "Ali" }, names)

        graded = read(FakeResults.new(state(automatic: false, question_keys: []), loaded:)).value.copies.to_h { [ it.student_public_id, it.name ] }
        assert_equal "Bintou Doumbia", graded["p3"]
        assert_equal "Fatou Bamba", graded["p4"]
      end

      test "a student reads his own verdicts, points and appreciation, the ranking of all and the shortened names of the others" do
        questions = [ { "key" => "q1", "input" => "choice_one", "options" => [ { "id" => "o1", "text" => "A" } ] }, { "key" => "q2", "input" => "long_text" },
                      { "key" => "q3", "input" => "choice_one", "options" => [ { "id" => "o1", "text" => "A" } ] } ]
        rows = [ Repository::CopyRow.new(student_id: 2, public_id: "me", first_name: "Awa", last_name: "Koné", answers: { "q1" => "o1", "q3" => "o2" }),
                 Repository::CopyRow.new(student_id: 3, public_id: "peer", first_name: "Bintou", last_name: "Traoré", answers: { "q1" => "o2", "q3" => "o2" }) ]
        loaded = Repository::Loaded.new(questions:, corrections: { "q1" => { "correct" => [ "o1" ] }, "q3" => { "correct" => [ "o1" ] } }, copies: rows, key_entries: {},
                                        grades: { 2 => Repository::GradeRow.new(mark: BigDecimal("15"), question_points: {}, comment: "Bien"),
                                                  3 => Repository::GradeRow.new(mark: nil, question_points: {}, comment: "Privé") })
        results = FakeResults.new(state(participation: :enrolled, automatic: true), loaded:)
        student = Entities::Classroom::StudyRoomViewer.new(user_id: 2, invitation_id: nil, student: true, grader: false)

        view = read(results, viewer: student).value
        me, peer = view.copies
        assert_equal [ "Awa", { "q1" => :correct, "q3" => :wrong }, { "q1" => 10.0, "q3" => 0.0 }, 10.0, "Bien" ], [ me.name, me.verdicts, me.points, me.mark, me.comment ]
        assert_equal [ "Bintou T.", {}, {}, 0.0, nil ], [ peer.name, peer.verdicts, peer.points, peer.mark, peer.comment ]
        assert_equal({ "q1" => 10.0, "q3" => 10.0 }, view.scale)
        assert view.can_rank
        assert_equal [ [ 1, "Awa", 10.0, true ], [ 2, "Bintou T.", 0.0, false ] ], view.ranking.map { [ it.rank, it.name, it.mark, it.own ] }
        assert_equal :automatic, view.key.kind
        assert_equal({ "q1" => { "text" => "A" }, "q3" => { "text" => "A" } }, view.key.entries)
        assert_not view.can_publish
        graded = read(results).value
        assert_equal [ "Awa Koné", "Bintou Traoré" ], graded.copies.map(&:name)
        assert_equal [ :correct, :wrong ], graded.copies.map { it.verdicts["q1"] }
        assert_equal [ "Bien", "Privé" ], graded.copies.map(&:comment)
        assert_equal [ "Awa Koné", "Bintou Traoré" ], graded.ranking.map(&:name)
      end

      test "a free subject ranks the marks of the correctors, unmarked copies last, and shows verdicts and points to their owner" do
        questions = [ { "key" => "q1", "input" => "long_text" }, { "key" => "q2", "input" => "long_text" } ]
        rows = [ Repository::CopyRow.new(student_id: 2, public_id: "me", first_name: "Awa", last_name: "Koné", answers: {}),
                 Repository::CopyRow.new(student_id: 3, public_id: "peer", first_name: "Bintou", last_name: "Traoré", answers: {}),
                 Repository::CopyRow.new(student_id: 4, public_id: "third", first_name: "Kofi", last_name: "Yao", answers: {}) ]
        loaded = Repository::Loaded.new(questions:, corrections: {}, copies: rows, key_entries: {},
                                        grades: { 2 => Repository::GradeRow.new(mark: BigDecimal("10"), question_points: { "q1" => 10.0, "q2" => 0.0 }, comment: nil),
                                                  3 => Repository::GradeRow.new(mark: BigDecimal("20"), question_points: { "q1" => 10.0, "q2" => 10.0 }, comment: nil) })
        results = FakeResults.new(state(participation: :enrolled, question_keys: %w[q1 q2]), loaded:)
        student = Entities::Classroom::StudyRoomViewer.new(user_id: 2, invitation_id: nil, student: true, grader: false)

        view = read(results, viewer: student).value
        assert_equal({ "q1" => 10.0, "q2" => 10.0 }, view.scale)
        assert_equal [ { "q1" => :correct, "q2" => :wrong }, {}, {} ], view.copies.map(&:verdicts)
        assert_equal [ { "q1" => 10.0, "q2" => 0.0 }, {}, {} ], view.copies.map(&:points)
        assert_equal [ [ 1, "Bintou T." ], [ 2, "Awa" ], [ nil, "Kofi Y." ] ], view.ranking.map { [ it.rank, it.name ] }
        assert_equal [ 20.0, 10.0, nil ], view.ranking.map(&:mark)
      end

      test "an absent member reads the ranking of the participants and himself at zero, never their copies; a removed student reads nothing" do
        rows = [ Repository::CopyRow.new(student_id: 2, public_id: "peer", first_name: "Bintou", last_name: "Traoré", answers: { "q1" => "secret" }) ]
        loaded = Repository::Loaded.new(questions: [ { "key" => "q1", "input" => "long_text" } ], corrections: {}, copies: rows, key_entries: {},
                                        grades: { 2 => Repository::GradeRow.new(mark: BigDecimal("20"), question_points: { "q1" => 20.0 }, comment: "Privé") })
        absent = Entities::Classroom::StudyRoomViewer.new(user_id: 3, invitation_id: nil, student: true, grader: false)
        enrolled = Entities::Classroom::StudyRoomViewer.new(user_id: 2, invitation_id: nil, student: true, grader: false)

        view = read(FakeResults.new(state(participation: :none), loaded:), viewer: absent).value
        assert view.can_rank
        assert_not view.can_read_copies
        assert_equal [], view.copies
        assert_equal [ [ 1, "Bintou T.", 20.0, false ], [ 2, "", 0.0, true ] ], view.ranking.map { [ it.rank, it.name, it.mark, it.own ] }
        assert_equal :forbidden, read(FakeResults.new(state(participation: :removed), loaded:), viewer: enrolled).code
        assert_equal 1, read(FakeResults.new(state(participation: :enrolled), loaded:), viewer: enrolled).value.ranking.size
        assert_equal 1, read(FakeResults.new(state(participation: :none), loaded:)).value.ranking.size
      end
    end
  end
end
