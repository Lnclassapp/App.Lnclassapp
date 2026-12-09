require "test_helper"
require_relative "start_exercise_session_test"

module UseCases
  module Assessment
    # Chantier dashboard-aarrr, Lot A : ouvrir une séance écrit exercise_started ; la reprendre ou échouer n'écrit rien.
    class StartExerciseSessionEventsTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 12, 2, 12)
      Clock = Data.define(:now)
      Base = StartExerciseSessionTest
      Student = Entities::Identity::Actor.new(user_id: 7, role: :student, school_id: 3)

      setup { @log = FakeEventLog.new }

      def exercise
        Entities::Assessment::Exercise.new(
          id: 40, public_id: "ExErCiCe000040", essential_id: 9, title: "Méiose", exercise_type: "fixation", status: "published", parents_published: true,
          questions: [ Entities::Assessment::Question.new(id: 1, position: 1, content: "Q", explanation: nil, question_type: "true_false",
                                                           answers: [ Entities::Assessment::Answer.new(id: 1, position: 1, content: "Vrai", correct: true) ]) ]
        )
      end

      def opened(id: 1)
        Entities::Assessment::ExerciseSession.new(id:, public_id: "old#{id}", student_id: 7, exercise_id: 40, status: "started", question_count: 1,
                                                  answered_count: 0, correct_count: 0, progress_percent: 0, score_percent: nil, kind: "standard",
                                                  knowledge_gap_id: nil, classroom_assignment_id: nil, started_at: NOW - 60, completed_at: nil)
      end

      def membership
        Entities::Classroom::Membership.new(classroom_id: 3, student_id: 7, primary: true, joined_at: NOW, left_at: nil, classroom_status: "active")
      end

      def start(sessions: [], restart: false, event_log: @log, access: Base::FakeAccess.new, member: membership)
        StartExerciseSession.new(
          exercises: Base::FakeExercises.new(exercise), sessions: Base::FakeSessions.new(*sessions), gaps: Base::FakeGaps.new,
          memberships: Base::FakeMemberships.new(member), assignments: Base::FakeAssignments.new,
          policy: Policies::Assessment::StartSessionPolicy.new, transaction: FakeTransaction.new, clock: Clock.new(NOW), access:, event_log:
        ).call(actor: Student, exercise_public_id: "ExErCiCe000040", restart:)
      end

      test "ouvrir une séance écrit un exercise_started avec sa clé de séance" do
        start

        started = @log.named("exercise_started").sole
        assert_equal [ 7, "student", 3, 3, "start:new0" ], [ started.user_id, started.role, started.school_id, started.classroom_id, started.dedup_key ]
        assert_equal({ "exercise_id" => 40, "assigned" => false, "kind" => "standard" }, started.properties)
      end

      test "reprendre une séance ouverte n'écrit rien" do
        start(sessions: [ opened ])

        assert_empty @log.events
      end

      test "recommencer ouvre une nouvelle séance : un exercise_started de plus" do
        start(sessions: [ opened ], restart: true)

        assert_equal 1, @log.named("exercise_started").size
      end

      # ADR-0154 §4.1 : le passage d'une séance à abandoned écrit exercise_abandoned (clé abandon:<séance>).
      test "recommander abandonne la séance ouverte : exercise_abandoned avec les réponses données et le devoir" do
        session = Entities::Assessment::ExerciseSession.new(id: 1, public_id: "old1", student_id: 7, exercise_id: 40, status: "started", question_count: 5,
                                                            answered_count: 2, correct_count: 1, progress_percent: 40, score_percent: nil, kind: "standard",
                                                            knowledge_gap_id: nil, classroom_assignment_id: 9, started_at: NOW - 60, completed_at: nil)
        start(sessions: [ session ], restart: true)

        event = @log.named("exercise_abandoned").sole
        assert_equal [ 7, "student", 3, 3, "abandon:old1", { "exercise_id" => 40, "answered" => 2, "assigned" => true } ],
                     [ event.user_id, event.role, event.school_id, event.classroom_id, event.dedup_key, event.properties ]
      end

      test "un élève sans classe principale écrit ses événements sans classe" do
        start(sessions: [ opened ], restart: true, member: nil)

        assert_equal [ nil ], @log.named("exercise_abandoned").map(&:classroom_id)
        assert_equal [ nil ], @log.named("exercise_started").map(&:classroom_id)
      end

      test "sans journal, recommencer réussit et n'écrit rien" do
        assert_predicate start(sessions: [ opened ], restart: true, event_log: nil), :success?
        assert_empty @log.events
      end

      test "sans séance ouverte, ou en reprenant la même, aucun exercise_abandoned" do
        start
        start(sessions: [ opened ])

        assert_empty @log.named("exercise_abandoned")
      end

      test "un élève bloqué n'écrit rien" do
        assert_equal :locked, start(access: Base::FakeAccess.new(:blocked)).code
        assert_empty @log.events
      end

      test "une panne du journal ne casse pas le démarrage ; sans journal, il réussit comme avant" do
        @log.fail_next!

        assert_predicate start, :success?
        assert_predicate start(event_log: nil), :success?
      end
    end
  end
end
