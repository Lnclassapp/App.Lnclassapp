# 🧪 TEST · Queries::Analytics::BackfillEvents
# Rôle : la reprise de l'historique rend les mêmes clés que les lots A–E, une seule fois par fait, en jour d'Abidjan
# ADR  : XXXX (journal d'événements) §4.4
require "test_helper"

module Queries
  module Analytics
    class BackfillEventsTest < ActiveSupport::TestCase
      AT = Time.utc(2026, 3, 1, 23, 59, 30)

      setup do
        @classroom = create_classroom
        @student = create_student(classroom: @classroom, created_at: AT, origin_source: "whatsapp")
        @exercise = create_exercise
      end

      def backfill(**options) = BackfillEvents.new(batch_size: 2).call(**options)
      def events(name) = Orm::AnalyticsEvent.where(name:).order(:id)
      def key_of(name) = events(name).pluck(:dedup_key)

      test "signup, join, lesson read and sessions carry the keys of the live use cases" do
        essential = create_essential
        create_essential_read(student: @student, essential:, first_read_at: AT)
        session = create_exercise_session(student: @student, exercise: @exercise, status: "completed", started_at: AT - 60,
                                          completed_at: AT)

        backfill

        assert_equal [ "user:#{@student.id}" ], key_of("signup_completed")
        assert_equal [ "join:#{@student.id}:#{@classroom.id}" ], key_of("classroom_joined")
        assert_equal [ "read:#{@student.id}:#{essential.id}" ], key_of("lesson_read")
        assert_equal [ "start:#{session.public_id}" ], key_of("exercise_started")
        assert_equal [ "done:#{session.public_id}" ], key_of("exercise_completed")
        assert_equal [ "active:#{@student.id}:2026-03-01" ], key_of("active_day")
        assert_equal [ true ], Orm::AnalyticsEvent.distinct.pluck(:backfilled)
        done = events("exercise_completed").first
        assert_equal [ @classroom.school_id, @classroom.id, 60 ], [ done.school_id, done.classroom_id, done.properties["duration_s"] ]
      end

      test "an anonymized account is not brought back by the replay: no signup, no join (ADR événements d'usage v2 §5)" do
        @student.update!(anonymized_at: AT)

        backfill

        assert_equal 0, Orm::AnalyticsEvent.where(user_id: @student.id).count
      end

      test "no source brings back an anonymized account: assignment, referral, invitation, share, card, visit; no weekly row either" do
        teacher = create_teacher
        referee = create_teacher
        invited = create_student
        carded = create_student
        create_assignment(classroom: @classroom, by: teacher, batch_public_id: "Batch000000009", assigned_at: AT)
        create_referral(referrer: create_teacher, referee:, school_id: @classroom.school_id, source: "sponsor", created_at: AT)
        Orm::SignupAttribution.create!(student: invited, classroom: @classroom, source: "student_invite", inviter_id: create_student.id)
        create_referral_share(user: teacher, channel: "whatsapp", created_at: AT)
        Orm::GrowthVisit.create!(source: "whatsapp", campaign: "rentree", created_at: AT, student_id: carded.id)
        relay = Orm::Billing::RelayPoint.create!(name: "Boutique", location: "Marché", phone: "07 00 00 00 00")
        batch = Repositories::Billing::CardRepository.new.create_batch(relay_point_id: relay.id, quantity: 1, unit_price_xof: 10_000,
                                                                       valid_until: Date.new(2027, 7, 31), created_by_id: create_team_member.id, at: AT)
        Orm::Billing::ActivationCard.where(batch_id: batch.id).update_all(state: "activated", student_id: carded.id,
                                                                          school_id: @classroom.school_id, activated_at: AT)
        gone = [ teacher, referee, invited, carded ]
        gone.each { it.update!(anonymized_at: AT) }

        backfill
        Queries::Analytics::RollupWeeklyActives.new.call(weeks: [ Entities::Analytics::SchoolWeek.containing(AT.to_date) ])

        assert_equal 0, Orm::AnalyticsEvent.where(user_id: gone.map(&:id)).count
        assert_equal 0, Orm::AnalyticsWeeklyActive.where(user_id: gone.map(&:id)).count
      end

      test "the day is the Abidjan day, UTC+0" do
        backfill

        assert_equal Date.new(2026, 3, 1), events("signup_completed").first.occurred_on
      end

      test "a second run writes nothing more" do
        create_exercise_session(student: @student, exercise: @exercise)
        create_login_attempt(user: @student, succeeded: true, created_at: AT)
        backfill
        before = Orm::AnalyticsEvent.count

        assert_predicate before, :positive?
        backfill

        assert_equal before, Orm::AnalyticsEvent.count
      end

      test "a fact already logged live is not doubled" do
        Orm::AnalyticsEvent.insert_all!([ { name: "signup_completed", user_id: @student.id, role: "student", occurred_at: AT,
                                            occurred_on: AT.to_date, properties: {}, dedup_key: "user:#{@student.id}" } ])

        backfill

        assert_equal [ false ], events("signup_completed").pluck(:backfilled)
      end

      test "keyless facts stop at the first live event of the same name" do
        create_login_attempt(user: @student, succeeded: true, created_at: AT)
        create_login_attempt(user: @student, succeeded: false, created_at: AT + 1)
        create_login_attempt(user: @student, succeeded: true, created_at: AT + 3600)
        Orm::AnalyticsEvent.insert_all!([ { name: "login_succeeded", user_id: @student.id, role: "student", occurred_at: AT + 1800,
                                            occurred_on: AT.to_date, properties: { kind: "pin" } } ])

        backfill

        assert_equal [ true, false ], events("login_succeeded").reorder(:occurred_at).pluck(:backfilled)
      end

      test "an assignment batch gives one event per class, with its exercise count" do
        teacher = create_teacher
        2.times { create_assignment(classroom: @classroom, by: teacher, batch_public_id: "Batch000000001", assigned_at: AT) }

        backfill

        event = events("assignment_created").sole
        assert_equal "assign:Batch000000001:#{@classroom.id}", event.dedup_key
        assert_equal 2, event.properties["exercises"]
        assert_equal [ "active:#{teacher.id}:2026-03-01" ], key_of("active_day").grep(/#{teacher.id}/)
      end

      test "cards, remittances and deliveries are taken back with their frozen amounts" do
        team = create_team_member
        relay = Orm::Billing::RelayPoint.create!(name: "Boutique", location: "Marché", phone: "07 00 00 00 00")
        batch = Repositories::Billing::CardRepository.new.create_batch(relay_point_id: relay.id, quantity: 2, unit_price_xof: 10_000,
                                                                       valid_until: Date.new(2027, 7, 31), created_by_id: team.id, at: AT)
        on, off = Orm::Billing::ActivationCard.where(batch_id: batch.id).order(:id).to_a
        on.update_columns(state: "activated", student_id: @student.id, school_id: @classroom.school_id, activated_at: AT)
        off.update_columns(state: "cancelled", student_id: @student.id, school_id: @classroom.school_id, activated_at: AT,
                           cancelled_at: AT + 60, cancelled_by_id: team.id)
        remittance = Orm::Billing::Remittance.create!(relay_point: relay, amount_xof: 5_000, received_at: AT, recorded_by_id: team.id,
                                                      created_at: AT)
        delivery = create_push_delivery(user: @student, status: "delivered", sent_at: AT)
        create_push_delivery(user: @student, status: "failed", sent_at: AT)

        backfill

        assert_equal [ "card:#{on.public_id}:on", "card:#{off.public_id}:on" ].sort, key_of("card_activated").grep(/#{on.public_id}|#{off.public_id}/).sort
        assert_equal [ "card:#{off.public_id}:off" ], key_of("card_cancelled")
        assert_includes key_of("remittance_recorded"), "remit:#{remittance.id}"
        assert_equal 5_000, events("remittance_recorded").find_by!(dedup_key: "remit:#{remittance.id}").properties["amount_xof"]
        assert_equal 10_000, events("card_activated").first.properties["price_xof"]
        assert_equal [ "push:#{delivery.id}" ], key_of("push_sent")
      end

      test "classes, referrals, invitations, shares and visits are taken back, keyless ones once" do
        teacher = create_teacher
        referee = create_teacher
        create_referral(referrer: teacher, referee:, school_id: @classroom.school_id, source: "sponsor", created_at: AT)
        Orm::SignupAttribution.create!(student: @student, classroom: @classroom, source: "student_invite", inviter_id: create_student.id)
        create_referral_share(user: teacher, channel: "whatsapp", created_at: AT)
        Orm::GrowthVisit.create!(source: "whatsapp", campaign: "rentree", created_at: AT)

        2.times { backfill }

        assert_includes key_of("class_created"), "class:#{@classroom.id}"
        assert_includes key_of("referral_signup"), "referral:#{referee.id}"
        assert_includes key_of("referral_signup"), "referral:#{@student.id}"
        assert_equal [ "student" ], events("referral_signup").where(user_id: @student.id).pluck(Arel.sql("properties->>'inviter_role'"))
        assert_equal 1, events("share_clicked").count
        assert_equal 1, events("visit_landed").count
      end

      test "facts without a source are not taken back" do
        backfill

        assert_empty Orm::AnalyticsEvent.where(name: %w[push_opened pwa_installed invite_opened signup_started app_opened])
      end

      test "the rollup runs for the days taken back" do
        backfill(rollup: true)

        assert_includes Orm::AnalyticsDailyCount.distinct.pluck(:day), Date.new(2026, 3, 1)
      end

      test "an assignment given by a school admin is logged without an active day for them" do
        admin = create_school_admin(school: @classroom.school)
        create_assignment(classroom: @classroom, by: admin, batch_public_id: "Batch000000002", assigned_at: AT)

        backfill

        assert_equal 1, events("assignment_created").count
        assert_empty key_of("active_day").grep(/:#{admin.id}:/)
      end

      test "each batch is reported with its source, its last id and the events written so far" do
        reports = []

        BackfillEvents.new(batch_size: 2).call(only: %w[users], on_batch: ->(*report) { reports << report })

        assert_equal [ [ "users", @student.id, 1 ] ], reports
      end

      test "a run can be limited to some sources and resumed after an id" do
        backfill(only: %w[users])

        assert_equal [ "signup_completed" ], Orm::AnalyticsEvent.distinct.pluck(:name)
        assert_equal 0, BackfillEvents.new.call(only: %w[users], after: { "users" => @student.id }).fetch(:written)
      end
    end
  end
end
