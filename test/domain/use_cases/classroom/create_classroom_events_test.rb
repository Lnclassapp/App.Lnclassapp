require "test_helper"
require_relative "create_classroom_test"

module UseCases
  module Classroom
    # dashboard-aarrr, Lot C : créer une classe écrit `class_created` (dedup class:<id>, niveau seul) ; un refus n'écrit rien ;
    # une écriture du journal qui échoue ne fait pas échouer la création.
    class CreateClassroomEventsTest < ActiveSupport::TestCase
      Clock = Data.define(:now)
      NOW = Time.utc(2026, 9, 25, 10)
      Base = CreateClassroomTest

      setup do
        @classrooms = Base::FakeClassrooms.new
        @schools = Base::FakeSchools.new([ Entities::School::School.new(id: 5, public_id: "lycee", drena_id: 1, name: "Lycée", school_type: "public",
                                                                       cycle: "both", status: "active") ])
        @event_log = FakeEventLog.new
        @team = Entities::Identity::Actor.new(user_id: 7, role: :team, team_role: "field")
      end

      def create(actor: @team, school_public_id: "lycee")
        dto = Dtos::Classroom::ClassroomInput.new(school_public_id:, level_slug: "tle", series_slug: "d", name: "Tle D 7", max_students: 60)
        CreateClassroom.new(classrooms: @classrooms, schools: @schools, taxonomy: Base::FakeTaxonomy.new,
                            policy: Policies::Classroom::ManageClassroomPolicy.new, clock: Clock.new(NOW), event_log: @event_log)
                       .call(actor:, dto:)
      end

      test "une classe créée écrit class_created, avec son niveau et son établissement" do
        assert create.success?

        event = @event_log.named("class_created").sole
        assert_equal [ 7, "team", 5, 31, "class:31", NOW, { "level" => "tle" } ],
                     [ event.user_id, event.role, event.school_id, event.classroom_id, event.dedup_key, event.occurred_at, event.properties ]
      end

      test "un refus n'écrit rien" do
        assert_equal :not_found, create(school_public_id: "inconnu").code
        assert_equal :forbidden, create(actor: Entities::Identity::Actor.new(user_id: 8, role: :teacher, school_id: 5)).code
        assert_empty @event_log.events
      end

      test "un journal qui échoue ne fait pas échouer la création" do
        @event_log.fail_next!

        assert create.success?
        assert_equal 1, @classrooms.created.size
      end
    end
  end
end
