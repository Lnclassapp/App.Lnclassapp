require "test_helper"

module Repositories
  module Classroom
    # ADR-0153 : changer une cible du pilote se journalise ; ne rien changer ne journalise rien.
    class StudyRoomPilotRepositoryTest < ActiveSupport::TestCase
      setup do
        @classroom = create_classroom
        @admin = create_team_member
        @repository = StudyRoomPilotRepository.new
      end

      def set(enabled, scope: "classroom", key: @classroom.public_id)
        @repository.set(scope:, key:, enabled:, actor_id: @admin.id)
      end

      test "enabling a classroom updates it and audits the change" do
        assert_difference "Orm::AuditEvent.where(action: 'study_room.pilot_changed').count", 1 do
          assert_predicate set(true), :success?
        end
        assert_predicate @classroom.reload, :study_room_pilot?
      end

      test "setting the current value succeeds without audit" do
        assert_no_difference "Orm::AuditEvent.count" do
          assert_predicate set(false), :success?
        end
        assert_not @classroom.reload.study_room_pilot?
      end

      test "an unknown level is not found" do
        assert_equal :not_found, set(true, scope: "level", key: "inconnu").code
      end
    end
  end
end
