require "test_helper"

module Entities
  module Analytics
    # ADR-XXXX (journal d'événements) §4.3 : 21 noms, propriétés autorisées par nom, valeurs scalaires, interdits.
    class EventTest < ActiveSupport::TestCase
      AT = Time.utc(2026, 12, 2, 23, 30)

      def build(**overrides) = Event.new(**{ name: "class_created", occurred_at: AT, properties: {} }.merge(overrides))

      test "the names are a frozen closed list" do
        assert_equal 48, Event::NAMES.size
        assert_equal Event::NAMES.uniq, Event::NAMES
        assert Event::NAMES.frozen?
        assert_equal Event::NAMES.sort, Event::ALLOWED_PROPERTIES.keys.sort
      end

      test "a valid event keeps its fields and derives the Abidjan day" do
        event = build(name: "exercise_completed", user_id: 7, role: "student", school_id: 3, classroom_id: 4,
                      dedup_key: "done:abc", properties: { "medal" => "gold", "score" => 9, "assigned" => true })

        assert_equal [ "exercise_completed", 7, "student", 3, 4, "done:abc", false ],
                     [ event.name, event.user_id, event.role, event.school_id, event.classroom_id, event.dedup_key, event.backfilled ]
        assert_equal Date.new(2026, 12, 2), event.occurred_on
        assert_equal({ "medal" => "gold", "score" => 9, "assigned" => true }, event.properties)
      end

      test "the day of an event late in the evening stays the Abidjan day (UTC+0)" do
        assert_equal Date.new(2026, 12, 2), build(occurred_at: Time.utc(2026, 12, 2, 23, 59, 59)).occurred_on
        assert_equal Date.new(2026, 12, 3), build(occurred_at: Time.utc(2026, 12, 3, 0, 0, 0)).occurred_on
      end

      test "symbol property keys are stored as strings" do
        assert_equal({ "level" => "6eme" }, build(properties: { level: "6eme" }).properties)
      end

      test "a name outside the list raises" do
        assert_raises(ArgumentError) { build(name: "page_viewed") }
      end

      test "a property not allowed for the name raises" do
        error = assert_raises(ArgumentError) { build(properties: { "medal" => "gold" }) }
        assert_match(/medal/, error.message)
      end

      test "a non scalar value raises" do
        assert_raises(ArgumentError) { build(name: "visit_landed", properties: { "page" => [ "a" ] }) }
        assert_raises(ArgumentError) { build(name: "visit_landed", properties: { "page" => { "a" => 1 } }) }
      end

      test "properties over 1 Ko raise" do
        assert_raises(ArgumentError) { build(name: "visit_landed", properties: { "page" => "x" * 1100 }) }
      end

      test "forbidden properties raise even when named like an allowed one" do
        %w[phone name code ip user_agent number answer invitation_code].each do |key|
          assert_raises(ArgumentError, key) { build(name: "visit_landed", properties: { key => "x" }) }
        end
        assert_includes Event::FORBIDDEN_PROPERTIES, "phone"
      end

      test "a role outside the list raises, nil is anonymous" do
        assert_nil build(role: nil).role
        assert_raises(ArgumentError) { build(role: "parent") }
      end

      test "a dedup key over 80 characters raises" do
        assert_raises(ArgumentError) { build(dedup_key: "k" * 81) }
        assert_equal "k" * 80, build(dedup_key: "k" * 80).dedup_key
      end

      test "occurred_at must be a time" do
        assert_raises(ArgumentError) { build(occurred_at: nil) }
      end

      test "active_day builds the daily marker with its dedup key" do
        event = Event.active_day(user_id: 7, role: "student", school_id: 3, at: Time.utc(2026, 12, 2, 8))

        assert_equal [ "active_day", "active:7:2026-12-02", 7, "student", 3, {} ],
                     [ event.name, event.dedup_key, event.user_id, event.role, event.school_id, event.properties ]
      end

      # ADR-XXXX-evenements-d-usage-v2 §4.1 : cinq noms de la vague 1 ; chacun refuse une propriété interdite et une inconnue.
      test "the v2 names accept their own properties" do
        {
          "followup_viewed" => { "object" => "assignment" },
          "reminder_sent" => { "assignment_id" => 4, "count" => 3, "channel" => "whatsapp" },
          "class_link_shared" => { "channel" => "copy", "kind" => "classroom" },
          "school_joined" => { "via" => "code" },
          "exercise_abandoned" => { "exercise_id" => 9, "answered" => 2, "assigned" => true }
        }.each { |name, properties| assert_equal properties, build(name:, properties:).properties, name }
      end

      test "the v2 names refuse a forbidden or unknown property" do
        %w[followup_viewed reminder_sent class_link_shared school_joined exercise_abandoned].each do |name|
          %w[phone name code ip user_agent text].each do |key|
            assert_raises(ArgumentError, "#{name} #{key}") { build(name:, properties: { key => "x" }) }
          end
          assert_raises(ArgumentError, name) { build(name:, properties: { "destination" => "https://wa.me" }) }
        end
      end

      # ADR-XXXX-evenements-d-usage-v2 §4.2 (vague 2, Lot 0) : seize noms P2, propriétés de evenements.md §3, élèves compris.
      P2_PROPERTIES = {
        "correction_opened" => { "exercise_id" => 9, "medal" => "gold" },
        "remediation_assigned" => { "exercise_id" => 9, "classroom_id" => 4 },
        "study_room_created" => { "kind" => "class", "size" => 3 },
        "study_room_joined" => { "kind" => "private", "size" => 2 },
        "study_room_session_completed" => { "kind" => "class", "size" => 5 },
        "study_room_reported" => { "kind" => "class", "size" => 5 },
        "announcement_published" => { "audience" => "teachers", "has_audio" => false },
        "announcement_viewed" => { "audience" => "all", "has_audio" => true },
        "offline_copy_downloaded" => { "exercise_id" => 9 },
        "offline_copy_synced" => { "exercise_id" => 9 },
        "push_opted_out" => { "motive" => "assignment" },
        "pin_reset_requested" => { "channel" => "whatsapp" },
        "pin_reset_completed" => { "channel" => "whatsapp" },
        "help_requested" => { "screen" => "classroom_home" },
        "feature_interest" => { "feature" => "littera" },
        "empty_state_seen" => { "screen" => "classroom_home" }
      }.freeze

      test "the P2 names accept their own properties and no others, students included" do
        assert_equal 16, P2_PROPERTIES.size
        P2_PROPERTIES.each do |name, properties|
          assert_equal properties, build(name:, role: "student", properties:).properties, name
          assert_equal properties.keys, Event::ALLOWED_PROPERTIES.fetch(name), name
        end
      end

      test "each P2 name refuses a forbidden or unknown property" do
        P2_PROPERTIES.each_key do |name|
          %w[phone number name first_name email code pin ip ip_address user_agent answer text].each do |key|
            assert_raises(ArgumentError, "#{name} #{key}") { build(name:, properties: { key => "x" }) }
          end
          assert_raises(ArgumentError, name) { build(name:, properties: { "destination" => "https://wa.me" }) }
          assert_raises(ArgumentError, name) { build(name:, properties: { "notes" => { "a" => 1 } }) }
        end
      end

      test "link_shared builds the share fact with its daily key" do
        event = Event.link_shared(user_id: 7, role: "teacher", school_id: 3, kind: "classroom", channel: "copy", at: Time.utc(2026, 12, 2, 8))

        assert_equal [ "class_link_shared", "share:7:classroom:copy:2026-12-02", { "kind" => "classroom", "channel" => "copy" } ],
                     [ event.name, event.dedup_key, event.properties ]
      end

      test "an event is immutable" do
        assert_predicate build, :frozen?
        assert_predicate build.properties, :frozen?
      end
    end
  end
end
