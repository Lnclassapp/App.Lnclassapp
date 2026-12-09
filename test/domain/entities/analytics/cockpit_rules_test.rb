require "test_helper"

module Entities
  module Analytics
    # Règles figées du Cockpit (PRD, ADR « événements d'usage v2 » §4.3.5) : un changement de définition passe par ce fichier.
    class CockpitRulesTest < ActiveSupport::TestCase
      test "a teacher is active through an assignment, a follow-up view or a reminder" do
        assert_equal %w[active_day followup_viewed reminder_sent], CockpitRules::TEACHER_ACTIVITY
        assert CockpitRules.teacher_activity?("reminder_sent")
        assert_not CockpitRules.teacher_activity?("login_succeeded")
      end

      test "a learner is active through one completed exercise" do
        assert_equal "exercise_completed", CockpitRules::LEARNER_EVENT
      end

      test "constants of the cockpit" do
        assert_equal 5, CockpitRules::ACTIVE_CLASS_MIN_LEARNERS
        assert_in_delta 0.05, CockpitRules::WEEKLY_GROWTH_GOAL
        assert_equal 4, CockpitRules::BASELINE_WEEKS
        assert_equal Date.new(2026, 12, 9), CockpitRules::TEACHER_ACTIVITY_SINCE
      end
    end
  end
end
