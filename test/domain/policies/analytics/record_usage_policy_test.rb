require "test_helper"

module Policies
  module Analytics
    # ADR-XXXX-evenements-d-usage-v2 §4.1 : un fait d'usage s'écrit pour l'enseignant et la direction seulement.
    class RecordUsagePolicyTest < ActiveSupport::TestCase
      def allowed?(role, **) = RecordUsagePolicy.new.call(actor: Entities::Identity::Actor.new(user_id: 1, role:, **)).success?

      test "l'enseignant et la direction passent" do
        assert allowed?(:teacher)
        assert allowed?(:school_admin)
      end

      test "l'élève, l'équipe et le visiteur sont refusés" do
        refute allowed?(:student)
        refute allowed?(:team, team_role: "admin")
        assert_equal :forbidden, RecordUsagePolicy.new.call(actor: nil).code
      end
    end
  end
end
