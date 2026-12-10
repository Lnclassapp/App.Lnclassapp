require "test_helper"

module Policies
  module Analytics
    # ADR « temps passé et suivi des entretiens » : seuls l'élève, l'enseignant et la direction connectés écrivent leur temps passé.
    class RecordPresencePolicyTest < ActiveSupport::TestCase
      def call(role) = RecordPresencePolicy.new.call(actor: Entities::Identity::Actor.new(user_id: 1, role:, **(role == :team ? { team_role: "admin" } : {})))

      test "student, teacher and school admin pass" do
        %i[student teacher school_admin].each { |role| assert_predicate call(role), :success?, role.to_s }
      end

      test "the team is refused" do
        assert_equal :forbidden, call(:team).code
      end

      test "the visitor is refused" do
        assert_equal :forbidden, RecordPresencePolicy.new.call(actor: nil).code
      end
    end
  end
end
