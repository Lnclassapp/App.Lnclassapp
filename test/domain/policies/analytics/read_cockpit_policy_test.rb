require "test_helper"

module Policies
  module Analytics
    # PRD « Droits » : le Cockpit est l'affaire de l'équipe seule.
    class ReadCockpitPolicyTest < ActiveSupport::TestCase
      def allowed?(role, **) = ReadCockpitPolicy.new.call(actor: Entities::Identity::Actor.new(user_id: 1, role:, **)).success?

      test "every team role passes" do
        %w[admin content field].each { assert allowed?(:team, team_role: it) }
      end

      test "the school admin, the teacher, the student and the visitor are refused" do
        %i[school_admin teacher student].each { refute allowed?(it) }
        assert_equal :forbidden, ReadCockpitPolicy.new.call(actor: nil).code
      end
    end
  end
end
