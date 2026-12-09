require "test_helper"

module Policies
  module Analytics
    # ADR-XXXX-evenements-d-usage-v2 §4.2, §4.3 : un fait d'usage des annonces s'écrit pour tout compte connecté, sur son propre compte.
    class RecordOwnUsagePolicyTest < ActiveSupport::TestCase
      def allowed?(role, **) = RecordOwnUsagePolicy.new.call(actor: Entities::Identity::Actor.new(user_id: 1, role:, **)).success?

      test "chaque rôle connecté passe, élève compris" do
        assert allowed?(:student)
        assert allowed?(:teacher)
        assert allowed?(:school_admin)
        assert allowed?(:team, team_role: "admin")
      end

      test "le visiteur est refusé" do
        assert_equal :forbidden, RecordOwnUsagePolicy.new.call(actor: nil).code
      end
    end
  end
end
