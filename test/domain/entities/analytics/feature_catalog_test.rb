require "test_helper"

module Entities
  module Analytics
    class FeatureCatalogTest < ActiveSupport::TestCase
      test "every feature has at least one event, every event is a name of the journal, no event serves two features" do
        assert_equal Feature::ALL, FeatureCatalog::EVENTS.keys
        FeatureCatalog::EVENTS.each_value { assert_not_empty it }
        all = FeatureCatalog::EVENTS.values.flatten
        assert_equal all.uniq, all
        assert_empty all - Event::NAMES
      end

      test "an event gives its feature, an event outside every feature gives none" do
        assert_equal :assignments, FeatureCatalog.feature_for("assignment_created")
        assert_equal :assignments, FeatureCatalog.feature_for("followup_viewed")
        assert_equal :practice, FeatureCatalog.feature_for("exercise_completed")
        assert_equal :revision_sheets, FeatureCatalog.feature_for("revision_sheet_opened")
        assert_equal :study_rooms, FeatureCatalog.feature_for("study_room_joined")
        assert_equal :offline_copies, FeatureCatalog.feature_for("offline_copy_synced")
        assert_equal :notifications, FeatureCatalog.feature_for("push_opened")
        assert_equal :announcements, FeatureCatalog.feature_for("announcement_viewed")
        assert_nil FeatureCatalog.feature_for("login_succeeded")
        assert_nil FeatureCatalog.feature_for(nil)
      end

      test "a report of a study room, an opt-out and a system send are not a use of the feature" do
        assert_nil FeatureCatalog.feature_for("study_room_reported")
        assert_nil FeatureCatalog.feature_for("push_opted_out")
        assert_nil FeatureCatalog.feature_for("push_sent")
      end

      test "the events of a feature are read from the catalog, an unknown feature is an error" do
        assert_equal %w[offline_copy_downloaded offline_copy_synced], FeatureCatalog.events_for(:offline_copies)
        assert_raises(KeyError) { FeatureCatalog.events_for(:billing) }
      end
    end
  end
end
