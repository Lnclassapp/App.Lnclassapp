require "test_helper"

# Pilotage produit, Lot 0 : le jeu standard porte deux périodes de vacances fictives et des faits de suivi, de relance et de partage
# fictifs pour ses enseignants, afin que chaque onglet du Cockpit ait des chiffres ; rejoué, rien ne double.
class StandardPilotageTest < ActiveSupport::TestCase
  SEEDS = Rails.root.join("db/seeds")
  KEYS = %w[STANDARD_LESSONS_LIMIT STANDARD_ACTIVITY_SIZE STANDARD_QUIET].freeze
  NOW = Time.zone.local(2026, 12, 9, 10)

  setup do
    %w[catalog school].each { load SEEDS.join("#{it}.rb").to_s, true }
    @previous = ENV.values_at(*KEYS)
    ENV.update("STANDARD_LESSONS_LIMIT" => "3", "STANDARD_ACTIVITY_SIZE" => "reduite", "STANDARD_QUIET" => "1")
    capture_io { load SEEDS.join("standard.rb").to_s, true }
  end

  teardown { KEYS.zip(@previous) { |key, value| ENV[key] = value } }

  def play = travel_to(NOW) { capture_io { load SEEDS.join("standard/pilotage.rb").to_s, true } }
  def seeded = Orm::AnalyticsEvent.where("dedup_key LIKE 'seed:%' OR name = 'class_link_shared'")

  test "two fictitious holiday periods, one past and Christmas 2026, are written once" do
    play
    play

    assert_equal [ [ "Toussaint 2026 (fictives)", Date.new(2026, 10, 19), Date.new(2026, 11, 1) ],
                   [ "Noël 2026 (fictives)", Date.new(2026, 12, 21), Date.new(2027, 1, 3) ] ],
                 Orm::SchoolHoliday.order(:starts_on).pluck(:label, :starts_on, :ends_on)
  end

  test "the teachers of the set get follow-ups, reminders and a link share, over 12 weeks up to yesterday, and a replay doubles nothing" do
    play
    first = seeded.count
    play

    assert_operator first, :>, 0
    assert_equal first, seeded.count
    assert_equal %w[class_link_shared followup_viewed reminder_sent], seeded.distinct.order(:name).pluck(:name)
    assert_equal [ "teacher" ], seeded.distinct.pluck(:role)
    assert_empty seeded.where("user_id NOT IN (?)", Orm::TeacherProfile.where(joined_via: "standard").select(:user_id))
    assert_operator seeded.maximum(:occurred_on), :<=, Date.new(2026, 12, 8)
    assert_operator seeded.minimum(:occurred_on), :>=, Date.new(2026, 12, 7) - (7 * 12)
  end

  test "once rolled up, the last closed week counts some active teachers (follow-up and reminder alone make them active)" do
    play
    week = Entities::Analytics::SchoolWeek.last_closed(NOW.to_date)

    Queries::Analytics::RollupWeeklyActives.new.call(weeks: [ week ])

    assert_operator Repositories::Analytics::WeeklyActivesReadRepository.new.teachers(week:), :>, 0
  end
end
