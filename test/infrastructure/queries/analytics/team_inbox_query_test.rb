require "test_helper"

module Queries
  module Analytics
    # Pilotage produit, vague 2, Lot H : ce que l'équipe doit traiter, les inscrits du jour, les apprenants d'une période et les établissements à risque.
    class TeamInboxQueryTest < ActiveSupport::TestCase
      NOW = Time.zone.local(2026, 12, 9, 10)

      def query = TeamInboxQuery.new

      def report(author:, at:, resolved: false)
        classroom = create_classroom(study_room_pilot: true)
        post = Orm::StudyRoomPost.create!(classroom:, kind: "message", body: "À instruire", author_id: author.id)
        Orm::StudyRoomReport.create!(study_room_post: post, reporter: create_student(classroom:), created_at: at,
                                     resolved_at: (at if resolved), resolved_by_id: (author.id if resolved))
        post
      end

      def deletion(student, on, status: "pending")
        closed = status == "pending" ? {} : { closed_at: Time.current, closed_by: student }
        Orm::AccountDeletionRequest.create!(user: student, requested_on: on, recorded_by: student, status:, **closed)
      end

      test "the three kinds come back oldest first, each with its account, its reference and its date" do
        travel_to NOW do
          author = create_student(first_name: "Aya", last_name: "Koné")
          post = report(author:, at: 2.days.ago)
          school = create_school(name: "Lycée de Bouaké")
          teacher = create_teacher(school: nil, first_name: "Kofi", last_name: "Yao")
          create_join_request(school:, teacher:, created_at: 6.days.ago)
          pupil = create_student(first_name: "Ama", last_name: "Diallo")
          deletion(pupil, Date.new(2026, 12, 4))

          items = query.pending_items(limit: 10)

          assert_equal %i[pending_teacher deletion_request study_room_report], items.map(&:kind)
          assert_equal [ school.public_id, pupil.public_id, post.public_id ], items.map(&:reference)
          assert_equal [ "Kofi Yao · Lycée de Bouaké", "Ama Diallo", "Aya Koné" ], items.map(&:account)
          assert_equal Date.new(2026, 12, 4).in_time_zone, items[1].since
          assert_in_delta 2.days.ago.to_f, items.last.since.to_f, 1
        end
      end

      test "what is already treated waits for nobody: resolved reports, decided requests, closed deletions" do
        author = create_student
        report(author:, at: 3.days.ago, resolved: true)
        create_join_request(status: "approved")
        create_join_request(status: "rejected")
        deletion(create_student, Date.current - 3, status: "processed")
        deletion(create_student, Date.current - 3, status: "cancelled")

        assert_empty query.pending_items(limit: 10)
      end

      test "several reports of one post make one line, as old as the first of them" do
        travel_to NOW do
          author = create_student
          post = report(author:, at: 3.days.ago)
          Orm::StudyRoomReport.create!(study_room_post: post, reporter: create_student, created_at: 1.day.ago)

          item = query.pending_items(limit: 10).sole

          assert_equal post.public_id, item.reference
          assert_in_delta 3.days.ago.to_f, item.since.to_f, 1
        end
      end

      test "a post written by an invited teacher names the guest, one by an invited student has no name" do
        room = Orm::PrivateStudyRoom.create!(owner: create_student, name: "Salle")
        teacher = room.invitations.create!(role: "teacher", guest_name: "Mme Durand", code_digest: "d1", expires_at: 1.day.from_now)
        student = room.invitations.create!(role: "student", code_digest: "d2", expires_at: 1.day.from_now)
        [ [ teacher, 2.days.ago ], [ student, 1.day.ago ] ].each do |invitation, at|
          post = Orm::StudyRoomPost.create!(private_study_room: room, kind: "message", body: "Bonjour", author_invitation: invitation)
          Orm::StudyRoomReport.create!(study_room_post: post, reporter: create_student, created_at: at)
        end

        assert_equal [ "Mme Durand", nil ], query.pending_items(limit: 10).map(&:account)
      end

      test "the limit keeps the oldest across the three sources" do
        travel_to NOW do
          report(author: create_student, at: 1.day.ago)
          report(author: create_student, at: 9.days.ago)
          create_join_request(created_at: 7.days.ago)
          deletion(create_student, Date.new(2026, 12, 8))
          deletion(create_student, Date.new(2026, 12, 1))

          items = query.pending_items(limit: 3)

          assert_equal %i[study_room_report deletion_request pending_teacher], items.map(&:kind)
          assert_equal [ 9, 8, 7 ], items.map { it.age_days(Time.current) }
        end
      end

      test "only the asked kinds are read" do
        report(author: create_student, at: 1.day.ago)
        create_join_request
        deletion(create_student, Date.current - 1)

        assert_equal %i[deletion_request], query.pending_items(limit: 10, kinds: %i[deletion_request]).map(&:kind)
        assert_empty query.pending_items(limit: 10, kinds: [])
      end

      test "the inbox is read in three queries, however many lines" do
        3.times do
          report(author: create_student, at: 1.day.ago)
          create_join_request
          deletion(create_student, Date.current - 1)
        end

        count = 0
        counter = ->(*, payload) { count += 1 unless payload[:name] == "SCHEMA" || payload[:cached] }

        ActiveSupport::Notifications.subscribed(counter, "sql.active_record") { query.pending_items(limit: 20) }

        assert_equal 3, count
      end

      test "signups of a day count the signup events of every role on that day, and no other day" do
        log_signup(1, at: Date.new(2026, 12, 9), role: "student")
        log_signup(2, at: Date.new(2026, 12, 9), role: "teacher")
        log_signup(3, at: Date.new(2026, 12, 8), role: "student")
        log_event("lesson_read", at: Date.new(2026, 12, 9), user_id: 4)

        assert_equal 2, query.signups_on(date: Date.new(2026, 12, 9))
        assert_equal 0, query.signups_on(date: Date.new(2026, 12, 10))
      end

      test "learners between two days are the distinct students with a finished exercise, nil when there is none" do
        from = Date.new(2026, 12, 7)
        to = Date.new(2026, 12, 8)
        log_event("exercise_completed", at: from, user_id: 1)
        log_event("exercise_completed", at: to, user_id: 1)
        log_event("exercise_completed", at: to, user_id: 2)
        log_event("exercise_completed", at: to, user_id: 3, role: "teacher")
        log_event("exercise_completed", at: Date.new(2026, 12, 9), user_id: 4)
        log_event("lesson_read", at: to, user_id: 5)

        assert_equal 2, query.learners_between(from:, to:)
        assert_nil query.learners_between(from: Date.new(2026, 11, 30), to: Date.new(2026, 12, 1))
      end

      test "at risk schools are those the school health marks at risk for the week" do
        week = Entities::Analytics::SchoolWeek.new(monday: Date.new(2026, 11, 30))
        risk = create_school
        steady = create_school
        [ risk, steady ].each { |school| log_event("assignment_created", at: week.sunday, user_id: 9, role: "teacher", school_id: school.id) }
        10.times { |i| Orm::AnalyticsWeeklyActive.create!(week_start: week.shift(-4).monday, user_id: 100 + i, role: "student", school_id: risk.id) }
        3.times { |i| Orm::AnalyticsWeeklyActive.create!(week_start: week.monday, user_id: 100 + i, role: "student", school_id: risk.id) }
        2.times { |i| Orm::AnalyticsWeeklyActive.create!(week_start: week.monday, user_id: 200 + i, role: "student", school_id: steady.id) }

        assert_equal 1, query.at_risk_schools_count(week:)
      end
    end
  end
end
