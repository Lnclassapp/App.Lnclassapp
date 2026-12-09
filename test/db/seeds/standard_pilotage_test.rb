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
  # Les faits d'enseignants de la vague 1 (suivi, relance, partage, démarrage) ; les faits P2 de la vague 2 ont leurs propres tests.
  WAVE_ONE = %w[class_created class_link_shared followup_viewed reminder_sent school_joined].freeze
  def wave_one = seeded.where(name: WAVE_ONE)
  def wave_two = seeded.where.not(name: WAVE_ONE)

  test "two fictitious holiday periods, one past and Christmas 2026, are written once" do
    play
    play

    assert_equal [ [ "Toussaint 2026 (fictives)", Date.new(2026, 10, 19), Date.new(2026, 11, 1) ],
                   [ "Noël 2026 (fictives)", Date.new(2026, 12, 21), Date.new(2027, 1, 3) ] ],
                 Orm::SchoolHoliday.order(:starts_on).pluck(:label, :starts_on, :ends_on)
  end

  test "the teachers of the set get follow-ups, reminders and a link share, over 12 weeks up to yesterday, and a replay doubles nothing" do
    play
    first = wave_one.count
    play

    assert_operator first, :>, 0
    assert_equal first, wave_one.count
    assert_equal WAVE_ONE, wave_one.distinct.order(:name).pluck(:name)
    assert_equal [ "teacher" ], wave_one.distinct.pluck(:role)
    assert_empty wave_one.where("user_id NOT IN (?)", Orm::TeacherProfile.where(joined_via: "standard").select(:user_id))
    assert_operator wave_one.maximum(:occurred_on), :<=, Date.new(2026, 12, 8)
    assert_operator wave_one.minimum(:occurred_on), :>=, Date.new(2026, 12, 7) - (7 * 12)
  end

  test "once rolled up, the last closed week counts some active teachers (follow-up and reminder alone make them active)" do
    play
    week = Entities::Analytics::SchoolWeek.last_closed(NOW.to_date)

    Queries::Analytics::RollupWeeklyActives.new.call(weeks: [ week ])

    assert_operator Repositories::Analytics::WeeklyActivesReadRepository.new.teachers(week:), :>, 0
  end

  # Étalement des inscriptions (V1-suites, point 7) : le jeu inscrit tout le monde au chargement ; le pilotage les répartit sur les 10 dernières semaines closes.
  def students = Orm::User.where(role: "student", id: Orm::ClassroomStudent.where(joined_via: "standard").select(:student_id))
  def teachers = Orm::User.where(role: "teacher", id: Orm::TeacherProfile.where(joined_via: "standard").select(:user_id))
  def monday(user) = user.created_at.to_date.beginning_of_week
  def backfill = Queries::Analytics::BackfillEvents.new.call(only: %w[users])

  test "students and teachers of the set sign up over the last 10 closed weeks, the same way at every replay" do
    play
    first = students.order(:id).pluck(:id, :created_at)
    last_monday = Entities::Analytics::SchoolWeek.last_closed(NOW.to_date).monday

    weeks = students.map { monday(it) }.uniq.sort
    assert_equal 10, weeks.size
    assert_equal last_monday - 63, weeks.first
    assert_equal last_monday, weeks.last
    assert_operator students.maximum(:created_at).to_date, :<=, last_monday + 6
    assert_operator teachers.map { monday(it) }.uniq.size, :>=, 6

    play
    assert_equal first, students.order(:id).pluck(:id, :created_at)
  end

  test "the journal signs students up on their spread date, even when a first load had already written them" do
    backfill # première reprise : tous inscrits au chargement
    play
    backfill

    spread = Orm::AnalyticsEvent.where(name: "signup_completed", user_id: students.select(:id)).distinct.pluck(:occurred_on)
    assert_operator spread.map(&:beginning_of_week).uniq.size, :>=, 6
    assert_equal students.map { it.created_at.to_date }.sort, Orm::AnalyticsEvent.where(name: "signup_completed", user_id: students.select(:id)).pluck(:occurred_on).sort
  end

  test "no fictitious fact of a teacher precedes their signup, and the teacher funnel has its first three steps filled" do
    play
    backfill
    signups = teachers.to_h { [ it.id, it.created_at ] }

    assert_empty seeded.where(role: "teacher").select { it.occurred_at < signups.fetch(it.user_id) }
    assert_empty wave_two.where(role: "student").select { it.occurred_at < Orm::User.find(it.user_id).created_at }
    week = Entities::Analytics::SchoolWeek.last_closed(NOW.to_date)
    steps = Queries::Analytics::TeacherFunnelQuery.new.funnel(week:).fetch(:steps)

    assert_operator steps.first(3).map { it[:count] }.min, :>, 0, steps.inspect
  end

  # Vague 2, Lot 0 : la garde du seed et les événements P2 fictifs.
  def with_environment(name, railway: nil, pr_base: nil)
    original = Rails.method(:env)
    saved = ENV.values_at("RAILWAY_ENVIRONMENT_NAME", "PR_BASE_ENVIRONMENT")
    Rails.define_singleton_method(:env) { ActiveSupport::EnvironmentInquirer.new(name) }
    ENV.update("RAILWAY_ENVIRONMENT_NAME" => railway, "PR_BASE_ENVIRONMENT" => pr_base)
    yield
  ensure
    Rails.define_singleton_method(:env, original)
    %w[RAILWAY_ENVIRONMENT_NAME PR_BASE_ENVIRONMENT].zip(saved) { |key, value| ENV[key] = value }
  end

  test "the seed refuses production and Staging, and any environment it does not know, before writing anything" do
    before = [ Orm::AnalyticsEvent.count, Orm::SchoolHoliday.count ]

    [ [ "production", "production" ], [ "production", "Staging" ], [ "production", " staging " ], [ "production", "preview" ], [ "production", nil ] ].each do |rails_env, railway|
      with_environment(rails_env, railway:) do
        error = assert_raises(RuntimeError, "#{rails_env} #{railway.inspect}") { play }

        assert_match "db/seeds/standard/pilotage.rb est réservé", error.message
      end
    end

    assert_equal before, [ Orm::AnalyticsEvent.count, Orm::SchoolHoliday.count ]
  end

  test "the seed plays in development and test, on Develop, on Demo and in a PR environment" do
    [ [ "development", nil, nil ], [ "test", nil, nil ], [ "production", "develop", nil ], [ "production", "Demo", nil ],
      [ "production", "pr-9", "Develop" ] ].each do |rails_env, railway, pr_base|
      with_environment(rails_env, railway:, pr_base:) do
        assert_nothing_raised { play }
      end
    end
  end

  P2_BY_STUDENT = %w[correction_opened offline_copy_downloaded offline_copy_synced study_room_joined study_room_session_completed
                     announcement_viewed help_requested feature_interest empty_state_seen push_opened notion_practice_started].freeze
  P2_BY_TEACHER = %w[remediation_assigned announcement_published announcement_viewed study_room_created push_opted_out pin_reset_requested
                     pin_reset_completed help_requested feature_interest].freeze

  test "the P2 events of the set cover every feature of the Cockpit, for students and for teachers, on 12 weeks up to yesterday" do
    play

    assert_equal P2_BY_STUDENT.sort, wave_two.where(role: "student").distinct.pluck(:name).sort
    assert_equal P2_BY_TEACHER.sort, wave_two.where(role: "teacher").distinct.pluck(:name).sort
    covered = wave_two.distinct.pluck(:name).filter_map { Entities::Analytics::FeatureCatalog.feature_for(it) }.uniq
    assert_equal Entities::Analytics::Feature::ALL.sort, covered.sort
    assert_operator wave_two.maximum(:occurred_on), :<=, Date.new(2026, 12, 8)
    assert_operator wave_two.minimum(:occurred_on), :>=, Date.new(2026, 12, 7) - (7 * 12)
  end

  test "the P2 events are valid events: names of the closed list, properties allowed, one fact per dedup key, a replay doubles nothing" do
    play
    first = wave_two.count
    play

    assert_operator first, :>, 1000
    assert_equal first, wave_two.count
    assert_empty wave_two.pluck(:name).uniq - Entities::Analytics::Event::NAMES
    wave_two.find_each do |row|
      allowed = Entities::Analytics::Event::ALLOWED_PROPERTIES.fetch(row.name)

      assert_empty row.properties.keys - allowed, row.name
    end
    assert_equal wave_two.count, wave_two.distinct.count(:dedup_key)
  end

  test "the interest of the doors is counted for every door, students included, and each feature reads in both segments" do
    play
    doors = wave_two.where(name: "feature_interest").pluck(Arel.sql("properties->>'feature'")).tally

    assert_equal Entities::Analytics::Door::ALL.sort, doors.keys.sort
    assert_equal [ "student", "teacher" ], wave_two.where(name: "feature_interest").distinct.pluck(:role).sort
    student_features = wave_two.where(role: "student").distinct.pluck(:name).filter_map { Entities::Analytics::FeatureCatalog.feature_for(it) }.uniq
    teacher_features = wave_two.where(role: "teacher").distinct.pluck(:name).filter_map { Entities::Analytics::FeatureCatalog.feature_for(it) }.uniq
    assert_equal %i[announcements notifications offline_copies practice revision_sheets study_rooms], student_features.sort
    assert_equal %i[announcements assignments study_rooms], teacher_features.sort
  end

  test "a feature used four weeks ago and again this week gives the S+4 retention a cohort to read" do
    play
    week = Entities::Analytics::SchoolWeek.last_closed(NOW.to_date)
    users = ->(feature, monday) do
      Orm::AnalyticsEvent.where(name: Entities::Analytics::FeatureCatalog.events_for(feature), occurred_on: monday..(monday + 6), role: "student")
                         .where("dedup_key LIKE 'seed:%'").distinct.pluck(:user_id)
    end
    before = users.call(:study_rooms, week.shift(-4).monday)
    now = users.call(:study_rooms, week.monday)

    assert_not_empty before
    assert_not_empty before & now, "some come back"
    assert_not_empty before - now, "some do not"
  end
end
