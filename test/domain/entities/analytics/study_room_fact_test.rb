require "test_helper"

module Entities
  module Analytics
    # Lot E5 (pilotage-produit) : un fait des Révisions ne porte qu'un genre de salle fermé et une taille entière.
    class StudyRoomFactTest < ActiveSupport::TestCase
      AT = Time.utc(2026, 12, 9, 9)

      def build(**overrides)
        StudyRoomFact.event(**{ name: "study_room_created", user_id: 4, school_id: 2, kind: "private", size: 1, at: AT, dedup_key: "k" }.merge(overrides))
      end

      test "chaque nom des Révisions se construit avec un genre et une taille" do
        StudyRoomFact::NAMES.each do |name|
          event = build(name:, kind: "classroom", size: 12, classroom_id: 9)

          assert_equal [ name, "student", 4, 2, 9, { "kind" => "classroom", "size" => 12 } ],
                       [ event.name, event.role, event.user_id, event.school_id, event.classroom_id, event.properties ]
        end
      end

      test "un signalement sans taille n'écrit que le genre" do
        assert_equal({ "kind" => "private" }, build(name: "study_room_reported", size: nil).properties)
      end

      test "un nom, un genre ou une taille hors liste est refusé" do
        assert_raises(ArgumentError) { build(name: "study_room_deleted") }
        assert_raises(ArgumentError) { build(kind: "Jean 0700000000") }
        assert_raises(ArgumentError) { build(size: 0) }
        assert_raises(ArgumentError) { build(size: "12") }
      end
    end
  end
end
