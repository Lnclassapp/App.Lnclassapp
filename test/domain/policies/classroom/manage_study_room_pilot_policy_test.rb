require "test_helper"

module Policies
  module Classroom
    # ADR-0153 : seul un admin de l'équipe cible le pilote de la Salle de révision.
    class ManageStudyRoomPilotPolicyTest < ActiveSupport::TestCase
      def call(actor) = ManageStudyRoomPilotPolicy.new.call(actor:)

      test "un admin de l'équipe peut cibler le pilote" do
        assert_predicate call(Entities::Identity::Actor.new(user_id: 1, role: :team, team_role: "admin")), :success?
      end

      test "un membre non admin, un enseignant ou un visiteur est refusé" do
        [ Entities::Identity::Actor.new(user_id: 1, role: :team, team_role: "field"),
          Entities::Identity::Actor.new(user_id: 2, role: :teacher), nil ].each do |actor|
          assert_equal :forbidden, call(actor).code
        end
      end
    end
  end
end
