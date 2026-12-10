require "test_helper"

module Queries
  module Analytics
    # PRD « Onglet Utilisateurs » : qui est listé, dans quelle classe/école, quel jour actif, quels chiffres, quels segments, les 10 à appeler.
    class UserUsageQueryTest < ActiveSupport::TestCase
      TODAY = Date.new(2026, 12, 10)
      NO_FILTERS = { school: nil, classroom: nil, segment: nil, app: nil }.freeze

      setup do
        @query = UserUsageQuery.new
        @school = create_school(name: "Lycée Alpha")
        @class_a = create_classroom(school: @school, name: "3ème A")
      end

      def student(classroom: @class_a, created: TODAY - 200, **) = create_student(classroom:, created_at: created.to_time(:utc) + 8.hours, **)

      def page(role = :students, page: 1, **filters) = @query.page(role:, filters: NO_FILTERS.merge(filters), page:, today: TODAY)

      def ids(result) = result[:rows].map(&:user_id)

      def active_day(user, on) = log_active_day(user.id, on:, role: user.role)

      def presence(user, day, seconds) = Orm::AnalyticsDailyPresence.create!(user_id: user.id, day:, seconds:, last_beat_at: day.to_time(:utc) + 1.hour)

      def row(user, **) = page(**).fetch(:rows).find { it.user_id == user.id }

      test "students are listed with their class and school, the newest activity first, nulls last, then the highest id" do
        a = student
        b = student
        c = student
        d = student
        active_day(a, TODAY - 5)
        active_day(b, TODAY - 1)
        log_event("lesson_read", at: TODAY - 3, user_id: c.id)

        result = page

        assert_equal 4, result[:total]
        assert_equal [ b.id, c.id, a.id, d.id ], ids(result)
        first = result[:rows].first
        assert_equal "3ème A", first.classroom_name
        assert_equal "Lycée Alpha", first.school_name
        assert_equal b.public_id, first.public_id
        assert_equal "student", first.role
        assert_equal b.contact, first.contact
      end

      test "anonymized accounts and the team are never listed, in no role" do
        kept = student
        gone = student
        gone.update_columns(anonymized_at: Time.current)
        member = create_team_member

        %i[students teachers school_admins].each do |role|
          listed = page(role)[:rows].map(&:user_id)

          refute_includes listed, gone.id
          refute_includes listed, member.id
        end
        assert_equal [ kept.id ], ids(page)
      end

      test "teachers and school admins have their own roles" do
        teacher = create_teacher(school: @school)
        admin = create_school_admin(school: @school)

        assert_equal [ teacher.id ], ids(page(:teachers))
        assert_equal [ admin.id ], ids(page(:school_admins))
        assert_equal "Lycée Alpha", page(:school_admins)[:rows].first.school_name
        assert_nil page(:school_admins)[:rows].first.exercises_completed
      end

      test "a teacher of two schools appears once, primary school first, with + 1, and is found by either school" do
        other = create_school(name: "Collège Beta")
        teacher = create_teacher(school: @school)
        add_teacher_school(teacher, other)

        result = page(:teachers)

        assert_equal [ teacher.id ], ids(result)
        assert_equal "Lycée Alpha", result[:rows].first.school_name
        assert_equal 1, result[:rows].first.other_schools_count
        assert_nil result[:rows].first.classroom_name
        assert_equal [ teacher.id ], ids(page(:teachers, school: other.public_id))
        assert_equal [ teacher.id ], ids(page(:teachers, school: @school.public_id))
      end

      test "a student in two current classes appears once with the primary class and is found by either" do
        club = create_classroom(school: @school, name: "Club Maths")
        one = student
        Orm::ClassroomStudent.create!(classroom: club, student: one, primary: false, joined_at: Time.current, joined_via: "standard")

        assert_equal [ one.id ], ids(page)
        assert_equal "3ème A", page[:rows].first.classroom_name
        assert_equal [ one.id ], ids(page(school: @school.public_id, classroom: club.public_id))
        assert_equal [ one.id ], ids(page(school: @school.public_id, classroom: @class_a.public_id))
      end

      test "a student who left a class shows the last class left, and only current classes filter" do
        gone = student
        Orm::ClassroomStudent.where(student: gone).update_all(left_at: 2.days.ago)
        other_class = create_classroom(school: @school, name: "4ème B")

        assert_equal "3ème A", page[:rows].first.classroom_name
        assert_empty page(school: @school.public_id, classroom: other_class.public_id)[:rows]
        assert_empty page(school: @school.public_id)[:rows]
      end

      test "filtering by school and class" do
        other_school = create_school(name: "Collège Beta")
        other_class = create_classroom(school: other_school, name: "6ème A")
        mine = student
        theirs = student(classroom: other_class)

        assert_equal [ mine.id ], ids(page(school: @school.public_id))
        assert_equal [ theirs.id ], ids(page(school: other_school.public_id, classroom: other_class.public_id))
        assert_equal [ mine.id, theirs.id ].sort, ids(page).sort
      end

      test "filtering by class keeps only that class when the school has two populated classes" do
        class_b = create_classroom(school: @school, name: "4ème B")
        in_a = student
        in_b = student(classroom: class_b)

        assert_equal [ in_a.id, in_b.id ].sort, ids(page(school: @school.public_id)).sort
        assert_equal [ in_a.id ], ids(page(school: @school.public_id, classroom: @class_a.public_id))
        assert_equal [ in_b.id ], ids(page(school: @school.public_id, classroom: class_b.public_id))
      end

      test "an active day is a fact of the journal or a presence with seconds, the last one is shown" do
        a = student
        b = student
        c = student
        log_event("lesson_read", at: TODAY - 4, user_id: a.id)
        presence(b, TODAY - 2, 60)
        presence(c, TODAY - 1, 0)

        assert_equal TODAY - 4, row(a).last_active_on
        assert_equal TODAY - 2, row(b).last_active_on
        assert_nil row(c).last_active_on
        assert_equal 1, row(a).active_days_30
        assert_equal 0, row(c).active_days_30
      end

      test "a notification sent to someone is not an active day" do
        a = student
        log_event("push_sent", at: TODAY - 1, user_id: a.id)

        assert_nil row(a).last_active_on
        assert_equal 0, row(a).active_days_30
      end

      test "active days over 30 days count distinct days, journal and presence together" do
        a = student
        3.times { |i| log_event("lesson_read", at: TODAY - i, user_id: a.id) }
        log_event("exercise_started", at: TODAY, user_id: a.id)
        presence(a, TODAY - 1, 120)
        presence(a, TODAY - 10, 60)
        log_event("lesson_read", at: TODAY - 30, user_id: a.id)

        assert_equal 4, row(a).active_days_30
        assert_equal TODAY, row(a).last_active_on
      end

      test "a student without a fact in the window keeps the last day of the student facts, flagged beyond 90 days" do
        old = student
        recent = student
        Orm::AnalyticsStudentFact.create!(user_id: old.id, signed_up_on: TODAY - 300, signed_up_at: (TODAY - 300).to_time(:utc), last_active_on: TODAY - 120)
        Orm::AnalyticsStudentFact.create!(user_id: recent.id, signed_up_on: TODAY - 300, signed_up_at: (TODAY - 300).to_time(:utc), last_active_on: TODAY - 80)

        assert_equal TODAY - 120, row(old).last_active_on
        assert row(old).last_active_beyond_window
        assert_equal TODAY - 80, row(recent).last_active_on
        refute row(recent).last_active_beyond_window
      end

      test "exercises completed count only completed sessions, for students only" do
        one = student
        create_exercise_session(student: one, status: "completed")
        create_exercise_session(student: one, status: "completed")
        create_exercise_session(student: one, status: "started")

        assert_equal 2, row(one).exercises_completed
        assert_equal 0, row(student).exercises_completed
      end

      test "time spent: sums over 7 and 30 days, nil for everyone while nothing is measured" do
        one = student
        assert_nil row(one).seconds_7
        assert_nil row(one).seconds_30
        assert_nil @query.measured_since

        presence(one, TODAY - 1, 600)
        presence(one, TODAY - 10, 1200)
        presence(one, TODAY - 40, 3000)
        other = student

        assert_equal 600, row(one).seconds_7
        assert_equal 1800, row(one).seconds_30
        assert_equal 0, row(other).seconds_7
        assert_equal 0, row(other).seconds_30
        assert_equal TODAY - 40, @query.measured_since
      end

      test "app: android before pwa before nothing, and its filter" do
        android = student
        pwa = student
        none = student
        android.update_columns(android_opened_at: Time.current, app_opened_at: Time.current)
        pwa.update_columns(app_opened_at: Time.current)

        assert_equal :android, row(android).app
        assert_equal :pwa, row(pwa).app
        assert_nil row(none).app
        assert_equal [ android.id, pwa.id ].sort, ids(page(app: :installed)).sort
        assert_equal [ none.id ], ids(page(app: :not_installed))
      end

      test "the interview state and the origin come with the row" do
        one = student(origin_source: "whatsapp", origin_campaign: "rentree")
        two = student
        three = student
        Orm::AnalyticsUserInterview.create!(user_id: one.id, contacted_at: Time.current)
        Orm::AnalyticsUserInterview.create!(user_id: two.id, contacted_at: Time.current, interviewed_at: Time.current)

        assert_equal :contacted, row(one).interview_state
        assert_equal :interviewed, row(two).interview_state
        assert_equal :none, row(three).interview_state
        assert_equal "whatsapp", row(one).origin_source
        assert_equal "rentree", row(one).origin_campaign
      end

      test "segments: new, active, inactive, never active, heavy" do
        fresh = student(created: TODAY - 3)
        active = student
        active_day(active, TODAY - 6)
        stale = student
        active_day(stale, TODAY - 14)
        middle = student
        active_day(middle, TODAY - 10)
        never = student(created: TODAY - 30)
        ancient = student(created: TODAY - 200)
        heavy = student
        (0..11).each { active_day(heavy, TODAY - it) }

        assert_equal [ fresh.id ], ids(page(segment: :new_7d))
        assert_equal [ heavy.id, active.id ].sort, ids(page(segment: :active)).sort
        assert_equal [ stale.id ], ids(page(segment: :inactive_14d))
        assert_equal [ fresh.id, never.id ].sort, ids(page(segment: :never_active)).sort
        assert_equal [ heavy.id ], ids(page(segment: :heavy))
        refute_includes ids(page(segment: :inactive_14d)), middle.id
        refute_includes ids(page(segment: :never_active)), ancient.id
      end

      test "segment bounds: heavy from 10 active days, new within the last 7 days" do
        nine = student
        ten = student
        (0..8).each { active_day(nine, TODAY - it) }
        (0..9).each { active_day(ten, TODAY - it) }
        seven_days = student(created: TODAY - 7)
        eight_days = student(created: TODAY - 8)

        assert_equal [ ten.id ], ids(page(segment: :heavy))
        assert_equal [ seven_days.id ], ids(page(segment: :new_7d))
        refute_includes ids(page(segment: :new_7d)), eight_days.id
      end

      test "pagination: 51 students make two pages of 50 and 1, one total" do
        51.times { student }

        first = page
        second = page(page: 2)

        assert_equal 51, first[:total]
        assert_equal 50, first[:rows].size
        assert_equal 1, second[:rows].size
        assert_equal 51, second[:total]
        assert_empty page(page: 3)[:rows]
        assert_equal 51, page(page: 3)[:total]
      end

      test "the filters offer the schools that have someone of the role, and the active classes of a school" do
        create_school(name: "École vide")
        archived = create_classroom(school: @school, name: "Ancienne", status: "archived")
        student
        create_teacher(school: create_school(name: "Collège Beta"))

        assert_equal [ { public_id: @school.public_id, name: "Lycée Alpha" } ], @query.schools(role: :students)
        assert_equal [ "Collège Beta" ], @query.schools(role: :teachers).map { it[:name] }
        assert_equal [ { public_id: @class_a.public_id, name: "3ème A" } ], @query.classrooms(school_public_id: @school.public_id)
        refute_includes @query.classrooms(school_public_id: @school.public_id).map { it[:public_id] }, archived.public_id
        assert_empty @query.classrooms(school_public_id: "NOPE")
      end

      test "call candidates: per reason, with a number, not interviewed, at most per_reason" do
        heavy = student
        (0..11).each { active_day(heavy, TODAY - it) }
        fresh = student(created: TODAY - 2)
        dropped = student
        active_day(dropped, TODAY - 20)
        interviewed = student(created: TODAY - 2)
        Orm::AnalyticsUserInterview.create!(user_id: interviewed.id, interviewed_at: Time.current)
        numberless = student(created: TODAY - 2)
        numberless.update_columns(contact: nil)

        result = @query.call_candidates(role: :students, today: TODAY)

        assert_equal [ heavy.id ], result[:heavy].map(&:user_id)
        assert_equal [ fresh.id ], result[:new].map(&:user_id)
        assert_equal [ dropped.id ], result[:dropped].map(&:user_id)
        assert_equal 1, @query.call_candidates(role: :students, today: TODAY, per_reason: 1)[:new].size
      end

      test "a page costs a handful of queries" do
        51.times { student }
        count = 0
        counter = ->(*args) { count += 1 unless args.last[:name] == "SCHEMA" }
        ActiveSupport::Notifications.subscribed(counter, "sql.active_record") { page }

        assert_operator count, :<=, 3
      end
    end
  end
end
