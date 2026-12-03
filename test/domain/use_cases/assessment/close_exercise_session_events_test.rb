require "test_helper"

module UseCases
  module Assessment
    # Chantier dashboard-aarrr, Lot A : la clôture journalise exercise_completed (médaille, score, durée) et active_day, une fois
    # par séance ; une panne du journal ne casse pas la clôture ; aucune donnée personnelle dans les propriétés.
    class CloseExerciseSessionEventsTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 12, 2, 12)
      Clock = Data.define(:now)
      Student = Entities::Identity::Actor.new(user_id: 7, role: :student, school_id: 3)
      Attempt = Entities::Assessment::QuestionAttempt
      Membership = Data.define(:classroom_id)

      class Sessions
        include Ports::Assessment::ExerciseSessionRepositoryPort

        def initialize(attempts) = @attempts = attempts
        def attempts(session_id:) = @attempts
        def complete(**) = true
      end

      class Badges
        include Ports::Assessment::BadgeRepositoryPort

        def find(**) = nil
        def upsert(badge:) = badge
      end

      class Gaps
        include Ports::Assessment::KnowledgeGapRepositoryPort

        def pending_for(**) = nil
        def open(**) = nil
        def increment(**) = nil
        def resolve(**) = nil
      end

      class Exercises
        include Ports::Assessment::ExerciseRepositoryPort

        def initialize(questions) = @questions = questions
        def find(id:) = Entities::Assessment::Exercise.new(id:, questions: @questions)
      end

      class Memberships
        include Ports::Classroom::MembershipRepositoryPort

        def primary_for(student_id:) = Membership.new(classroom_id: 11)
      end

      setup { @log = FakeEventLog.new }

      def question(id)
        Entities::Assessment::Question.new(id:, position: id + 1, content: "?", explanation: "x", question_type: "single_choice", answers: [],
                                           points: BigDecimal("1"))
      end

      def session(assignment: 4, started: NOW - 360)
        Entities::Assessment::ExerciseSession.new(
          id: 5, public_id: "SeSsIoN0000005", student_id: 7, exercise_id: 40, status: "started", question_count: 10, answered_count: 10,
          correct_count: 0, progress_percent: 100, score_percent: nil, kind: "standard", knowledge_gap_id: nil,
          classroom_assignment_id: assignment, started_at: started, completed_at: nil
        )
      end

      # 10 questions, `correct` bonnes : 7 sur 10 = 70 % = Argent.
      def close(correct: 7, event_log: @log, actor: Student, memberships: Memberships.new, blank: false, **session_options)
        questions = Array.new(10) { question(it) }
        attempts = Array.new(10) do
          Attempt.new(session_id: 5, question_id: it, selected_answer_ids: blank ? [] : [ 1 ], correct: !blank && it < correct, answered_at: NOW,
                      unanswered: blank)
        end
        CloseExerciseSession.new(sessions: Sessions.new(attempts), exercises: Exercises.new(questions), badges: Badges.new, gaps: Gaps.new,
                                 policy: Policies::Assessment::SubmitAttemptPolicy.new, transaction: FakeTransaction.new, clock: Clock.new(NOW),
                                 push_pass: FakePushPass.new, event_log:, memberships:)
                            .call(actor:, session: session(**session_options), essential_id: nil)
      end

      test "terminer un exercice écrit un seul exercise_completed : rôle, établissement, classe, médaille, score, durée" do
        close

        completed = @log.named("exercise_completed").sole
        assert_equal [ 7, "student", 3, 11, "done:SeSsIoN0000005" ], [ completed.user_id, completed.role, completed.school_id, completed.classroom_id, completed.dedup_key ]
        assert_equal({ "exercise_id" => 40, "medal" => "silver", "score" => 70.0, "duration_s" => 360, "assigned" => true }, completed.properties)
        assert_equal NOW, completed.occurred_at
      end

      test "la même séance clôturée deux fois ne laisse qu'un exercise_completed et un active_day" do
        2.times { close }

        assert_equal 1, @log.named("exercise_completed").size
        assert_equal 1, @log.named("active_day").size
      end

      test "la clôture écrit l'active_day de l'élève au jour d'Abidjan" do
        close

        day = @log.named("active_day").sole
        assert_equal [ 7, "student", "active:7:2026-12-02" ], [ day.user_id, day.role, day.dedup_key ]
      end

      test "un exercice libre est marqué assigned false" do
        close(assignment: nil)

        assert_equal false, @log.named("exercise_completed").sole.properties["assigned"]
      end

      test "une panne du journal ne casse pas la clôture" do
        @log.fail_next!

        result = close

        assert_predicate result, :success?
        assert_equal 70, result.value.score_percent
      end

      test "sans journal injecté, la clôture réussit comme avant" do
        assert_predicate close(event_log: nil), :success?
      end

      test "sans classe connue de l'élève, ou sans annuaire des classes, l'événement n'a pas de classe" do
        no_class = Class.new(Memberships) { def primary_for(student_id:) = nil }

        close(memberships: no_class.new)
        close(memberships: nil, started: NOW - 60)

        assert_equal [ nil ], @log.named("exercise_completed").map(&:classroom_id).uniq
      end

      test "une copie vide n'a pas de médaille : medal nil, score 0" do
        close(blank: true)

        assert_equal [ nil, 0.0 ], @log.named("exercise_completed").sole.properties.values_at("medal", "score")
      end

      test "aucune propriété n'est une donnée personnelle" do
        close

        assert_empty @log.events.flat_map { it.properties.keys } & Entities::Analytics::Event::FORBIDDEN_PROPERTIES
      end
    end
  end
end
