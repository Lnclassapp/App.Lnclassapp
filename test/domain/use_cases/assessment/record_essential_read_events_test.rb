require "test_helper"

module UseCases
  module Assessment
    # Chantier dashboard-aarrr, Lot A : lire une notion écrit lesson_read (première lecture) et active_day ; seul l'élève ; un échec
    # du stockage ou du journal ne casse pas la lecture.
    class RecordEssentialReadEventsTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 12, 2, 9)
      Clock = Data.define(:now)
      Essential = Data.define(:id, :course_id, :readable_chain_published?)
      Student = Entities::Identity::Actor.new(user_id: 7, role: :student, school_id: 3)
      Unavailable = Class.new(StandardError)

      class Reads
        include Ports::Assessment::EssentialReadRepositoryPort

        def initialize(failure: nil, recorded: true)
          @failure = failure
          @recorded = recorded
        end

        def record(student_id:, essential_id:, at:)
          raise @failure if @failure

          @recorded
        end
      end

      class Reporter
        def report(*, **) = nil
      end

      setup { @log = FakeEventLog.new }

      def read(actor: Student, reads: Reads.new, event_log: @log, now: NOW,
               essential: Essential.new(id: 42, course_id: 8, readable_chain_published?: true))
        RecordEssentialRead.new(reads:, policy: Policies::Catalog::ReadPublishedPolicy.new, reporter: Reporter.new, recoverable: Unavailable,
                                clock: Clock.new(now), event_log:).call(actor:, essential:)
      end

      test "lire une notion écrit lesson_read et un active_day" do
        read

        lesson = @log.named("lesson_read").sole
        assert_equal [ 7, "student", 3, "read:7:42", { "course_id" => 8 } ], [ lesson.user_id, lesson.role, lesson.school_id, lesson.dedup_key, lesson.properties ]
        assert_equal "active:7:2026-12-02", @log.named("active_day").sole.dedup_key
      end

      test "lire puis relire quatre fois le même jour n'écrit qu'un lesson_read et un active_day" do
        4.times { read }

        assert_equal [ 1, 1 ], [ @log.named("lesson_read").size, @log.named("active_day").size ]
      end

      test "le lendemain, une relecture écrit un second active_day mais pas un second lesson_read" do
        read
        read(now: NOW + 86_400)

        assert_equal [ 1, 2 ], [ @log.named("lesson_read").size, @log.named("active_day").size ]
      end

      test "une lecture que le stockage ne retient pas n'écrit aucun événement" do
        read(reads: Reads.new(recorded: false))

        assert_empty @log.events
      end

      test "une notion sans cours connu écrit lesson_read sans course_id" do
        bare = Data.define(:id, :readable_chain_published?).new(id: 42, readable_chain_published?: true)

        read(essential: bare)

        assert_equal({}, @log.named("lesson_read").sole.properties)
      end

      test "un enseignant ne laisse aucun événement de lecture" do
        read(actor: Entities::Identity::Actor.new(user_id: 2, role: :teacher))

        assert_empty @log.events
      end

      test "une panne du stockage n'écrit aucun événement et la fiche s'affiche" do
        result = read(reads: Reads.new(failure: Unavailable.new))

        assert_predicate result, :success?
        assert_empty @log.events
      end

      test "une panne du journal ne casse pas la lecture" do
        @log.fail_next!

        assert read.value
      end

      test "sans journal injecté, la lecture réussit comme avant" do
        assert read(event_log: nil).value
      end
    end
  end
end
