require "test_helper"

module Entities
  module Analytics
    # UDR « onglet Utilisateurs » §3 fiche : table fermée ; `active_day` n'est pas affiché ; un nom inconnu est « autre ».
    class UserActivityLabelTest < ActiveSupport::TestCase
      test "a known fact keeps its name as its key" do
        assert_equal "exercise_completed", UserActivityLabel.key("exercise_completed")
      end

      test "active_day is hidden" do
        assert_nil UserActivityLabel.key("active_day")
      end

      test "an unknown fact is other" do
        assert_equal "other", UserActivityLabel.key("something_new")
        assert_equal "other", UserActivityLabel.key(nil)
      end

      test "every fact of the journal has a French label" do
        (Event::NAMES - [ "active_day" ]).each do |name|
          assert I18n.exists?("teams.cockpit.users.activity.labels.#{UserActivityLabel.key(name)}", :fr), name
        end
        assert I18n.exists?("teams.cockpit.users.activity.labels.other", :fr)
      end
    end
  end
end
