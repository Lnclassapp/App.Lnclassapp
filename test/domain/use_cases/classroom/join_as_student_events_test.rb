require "test_helper"
require_relative "join_as_student_test"

module UseCases
  module Classroom
    # Lot B (dashboard-aarrr) : un élève sans classe qui en rejoint une écrit classroom_joined, une seule fois.
    class JoinAsStudentEventsTest < ActiveSupport::TestCase
      F = JoinAsStudentTest

      setup do
        @journal = []
        @log = FakeEventLog.new
      end

      def join(actor: Entities::Identity::Actor.new(user_id: 41, role: :student), refuse: false)
        school = Entities::School::School.new(id: 3, public_id: "sch-3", name: "Lycée Moderne de Cocody", status: "active")
        classroom = Entities::Classroom::Classroom.new(id: 7, public_id: "cls-7", name: "3e 2", school_id: 3, level_id: 2,
                                                       school_year: "2026-2027", link_token: "0a1b2c3d4e5f", join_code: "k7m4q2", active_students_count: 12)
        dto = Dtos::Classroom::StudentRegistrationInput.new(drena_public_id: "drn-1", school_public_id: "sch-3", level_slug: "3eme",
                                                            classroom_public_id: "cls-7")
        JoinAsStudent.new(classrooms: F::FakeClassrooms.new(@journal, [ classroom ]), schools: F::FakeSchools.new(school),
                          taxonomy: F::FakeTaxonomy.new(Entities::Catalog::Level.new(id: 2, slug: "3eme", name: "3ème")),
                          memberships: F::FakeMemberships.new(@journal, primary: nil, removed_from: [], refuse:),
                          policy: Policies::Classroom::JoinPolicy.new, transaction: F::JournalTransaction.new(@journal),
                          clock: F::Clock.new(Time.utc(2026, 10, 8, 12)), event_log: @log).call(actor:, dto:)
      end

      test "joining a classroom writes classroom_joined with its way in" do
        assert join.success?

        event = @log.named("classroom_joined").sole
        assert_equal [ "join:41:7", 41, "student", 3, 7, { "source" => "standard" } ],
                     [ event.dedup_key, event.user_id, event.role, event.school_id, event.classroom_id, event.properties ]
      end

      test "a failing journal never fails the join" do
        @log.fail_next!

        assert join.success?
      end

      test "a refused join writes nothing" do
        refute join(refuse: true).success?
        assert_empty @log.events
      end
    end
  end
end
