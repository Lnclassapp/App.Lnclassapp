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
    assert_equal %w[class_created class_link_shared followup_viewed reminder_sent school_joined], seeded.distinct.order(:name).pluck(:name)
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

  def jeu_student_ids = Orm::ClassroomStudent.where(joined_via: "standard").distinct.pluck(:student_id)
  def jeu_teacher_ids = Orm::TeacherProfile.where(joined_via: "standard").pluck(:user_id)
  def monday_of(time) = Entities::Analytics::SchoolWeek.containing(time.to_date).monday

  test "the sign-up dates of the students and teachers of the set are spread over the last 8 closed weeks, the same way on every replay" do
    play
    first = Orm::User.where(id: jeu_student_ids + jeu_teacher_ids).order(:id).pluck(:id, :created_at)
    play

    assert_equal first, Orm::User.where(id: jeu_student_ids + jeu_teacher_ids).order(:id).pluck(:id, :created_at)
    last_monday = Entities::Analytics::SchoolWeek.last_closed(NOW.to_date).monday
    expected = (0..7).map { last_monday - (7 * it) }.sort

    [ jeu_student_ids, jeu_teacher_ids ].each do |ids|
      mondays = Orm::User.where(id: ids).pluck(:created_at).map { monday_of(it) }

      assert_equal expected, mondays.uniq.sort
      assert_operator Orm::User.where(id: ids).maximum(:created_at), :<=, NOW.to_date.beginning_of_day
    end
  end

  test "the journal replay reads those dates: sign-ups of the set land on 8 weeks, and a journal already replayed is moved" do
    capture_io { Queries::Analytics::BackfillEvents.new.call(only: [ "users" ]) } # le journal d'avant, aux dates de création du jeu (aujourd'hui)
    assert_equal 1, Orm::AnalyticsEvent.where(name: "signup_completed").distinct.pluck(:occurred_on).size
    play
    capture_io { Queries::Analytics::BackfillEvents.new.call(only: [ "users" ]) }

    signups = Orm::AnalyticsEvent.where(name: "signup_completed", user_id: jeu_student_ids + jeu_teacher_ids)
    last_monday = Entities::Analytics::SchoolWeek.last_closed(NOW.to_date).monday

    assert_equal 8, signups.pluck(:occurred_on).map { monday_of(it) }.uniq.size
    assert_equal jeu_student_ids.size + jeu_teacher_ids.size, signups.count
    assert_operator signups.minimum(:occurred_on), :>=, last_monday - (7 * 7)
    assert_operator signups.maximum(:occurred_on), :<=, NOW.to_date - 1
  end

  test "the teacher funnel of the last closed week has figures beyond the sign-ups: a school joined and classes chosen" do
    play
    capture_io { Queries::Analytics::BackfillEvents.new.call(only: [ "users" ]) }
    week = Entities::Analytics::SchoolWeek.last_closed(NOW.to_date)

    steps = Queries::Analytics::TeacherFunnelQuery.new.funnel(week:)[:steps].to_h { [ it[:step], it[:count] ] }

    assert_operator steps[:signed_up], :>, 0
    assert_operator steps[:school_joined], :>, 0
    assert_operator steps[:classes_chosen], :>, 0
    assert_operator steps[:classes_chosen], :<=, steps[:school_joined]
  end
end
