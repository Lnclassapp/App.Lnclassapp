require "test_helper"

module Entities
  module Analytics
    # Pilotage produit, vague 2, Lot 0 : une ligne de « À traiter » de l'accueil de l'équipe ; trois sortes, une ancienneté en jours.
    class InboxItemTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 12, 9, 10)

      def build(**overrides) = InboxItem.new(**{ kind: :study_room_report, reference: "srp_abc", account: "Aya K.", since: NOW - 3.days }.merge(overrides))

      test "the kinds are the three things the team has to process, a frozen closed list" do
        assert_equal %i[study_room_report pending_teacher deletion_request], InboxItem::KINDS
        assert_predicate InboxItem::KINDS, :frozen?
      end

      test "an item keeps its kind, the reference of the object that treats it, its account and its date" do
        item = build

        assert_equal [ :study_room_report, "srp_abc", "Aya K.", NOW - 3.days ],
                     [ item.kind, item.reference, item.account, item.since ]
        assert_predicate item, :frozen?
      end

      test "a kind outside the list is refused" do
        assert_raises(ArgumentError) { build(kind: :other) }
        assert_raises(ArgumentError) { build(kind: "study_room_report") }
      end

      test "the age is counted in whole days, never negative" do
        assert_equal 3, build.age_days(NOW)
        assert_equal 0, build(since: NOW - 23.hours).age_days(NOW)
        assert_equal 0, build(since: NOW + 1.day).age_days(NOW)
      end

      test "items are ordered oldest first" do
        old = build(since: NOW - 9.days)
        recent = build(since: NOW - 1.day)

        assert_equal [ old, recent ], [ recent, old ].sort_by(&:since)
        assert_equal [ old, recent ], InboxItem.oldest_first([ recent, old ])
      end
    end
  end
end
