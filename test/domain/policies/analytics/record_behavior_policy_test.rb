require "test_helper"

module Policies
  module Analytics
    # Lot E5 (pilotage-produit) : tout compte connecté écrit ses propres faits de comportement ; le visiteur n'en écrit pas.
    class RecordBehaviorPolicyTest < ActiveSupport::TestCase
      test "les quatre rôles passent" do
        %i[student teacher school_admin].each do |role|
          assert RecordBehaviorPolicy.new.call(actor: Entities::Identity::Actor.new(user_id: 1, role:)).success?, role
        end
        assert RecordBehaviorPolicy.new.call(actor: Entities::Identity::Actor.new(user_id: 1, role: :team, team_role: "admin")).success?
      end

      test "le visiteur est refusé" do
        assert_equal :forbidden, RecordBehaviorPolicy.new.call(actor: nil).code
      end
    end
  end
end
