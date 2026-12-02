require "test_helper"

module Repositories
  module Identity
    class UserRepositoryTest < ActiveSupport::TestCase
      setup { @repository = UserRepository.new }

      test "find, find_by_public_id and find_by_contact map the account without its PIN" do
        record = create_student(last_name: "Kouassi", first_name: "Jean Marc", gender: "male", contact: "0102030405")

        [ @repository.find(id: record.id), @repository.find_by_public_id(public_id: record.public_id),
          @repository.find_by_contact(contact: "0102030405") ].each do |user|
          assert_instance_of Entities::Identity::User, user
          assert_equal [ record.id, record.public_id, "Kouassi", "Jean Marc", "0102030405", "male", "student", nil ],
                       [ user.id, user.public_id, user.last_name, user.first_name, user.contact, user.gender, user.role, user.team_role ]
          assert_not user.respond_to?(:pin)
        end
      end

      test "oldest_active_team_actor is the team member created first by created_at, not by id, ignoring other roles and anonymized accounts" do
        assert_nil @repository.oldest_active_team_actor

        created_first = create_team_member(team_role: "field", second_factor: false)
        oldest = create_team_member(team_role: "content", second_factor: false)
        create_student.update_columns(created_at: 30.days.ago)
        create_team_member(second_factor: false).update_columns(created_at: 20.days.ago, anonymized_at: 5.days.ago)
        created_first.update_columns(created_at: 2.days.ago)
        oldest.update_columns(created_at: 10.days.ago)

        actor = @repository.oldest_active_team_actor

        assert_equal [ oldest.id, :team, "content" ], [ actor.user_id, actor.role, actor.team_role ]
      end

      test "mark_app_opened dates the last opening from the installed app, and only on that account (ADR-0082 §4.3)" do
        student = create_student
        other = create_student
        at = Time.zone.parse("2026-10-07 08:15:00")

        assert_nil Orm::User.find(student.id).app_opened_at
        assert @repository.mark_app_opened(user_id: student.id, at:)
        assert_equal at, Orm::User.find(student.id).app_opened_at
        assert_nil Orm::User.find(other.id).app_opened_at
      end

      test "mark_app_opened dates the column of its channel only (ADR-0084 §4.6)" do
        student = create_student
        at = Time.zone.parse("2026-10-08 09:00:00")

        assert @repository.mark_app_opened(user_id: student.id, at:, channel: :android)
        assert_equal [ nil, at ], Orm::User.where(id: student.id).pick(:app_opened_at, :android_opened_at)
        assert @repository.mark_app_opened(user_id: student.id, at:, channel: :pwa)
        assert_equal [ at, at ], Orm::User.where(id: student.id).pick(:app_opened_at, :android_opened_at)
        assert_raises(KeyError) { @repository.mark_app_opened(user_id: student.id, at:, channel: :ios) }
      end

      test "record_origin writes the first-touch origin once and never rewrites it (ADR attribution-premier-contact)" do
        student = create_student
        other = create_student
        visitor = SecureRandom.uuid
        seen_at = Time.utc(2026, 9, 27)

        assert @repository.record_origin(user_id: student.id, source: "whatsapp", campaign: "bac", visitor_id: visitor, seen_at:)
        assert @repository.record_origin(user_id: student.id, source: "facebook", campaign: nil, visitor_id: SecureRandom.uuid, seen_at: Time.utc(2026, 10, 1))
        assert_equal [ "whatsapp", "bac", visitor, seen_at ],
                     Orm::User.where(id: student.id).pick(:origin_source, :origin_campaign, :origin_visitor_id, :origin_seen_at)
        assert_nil Orm::User.find(other.id).origin_source
      end

      test "an unknown account is nil" do
        assert_nil @repository.find(id: 0)
        assert_nil @repository.find_by_public_id(public_id: "inconnu")
        assert_nil @repository.find_by_contact(contact: "0100000000")
      end

      test "authenticate checks the PIN by bcrypt" do
        record = create_student(pin: "1357")

        assert_equal record.id, @repository.authenticate(contact: record.contact, pin: "1357").id
        assert_nil @repository.authenticate(contact: record.contact, pin: "2468")
        assert_nil @repository.authenticate(contact: "0199999999", pin: "1357")
      end

      test "update_pin replaces the PIN" do
        record = create_student(pin: "1357")

        assert @repository.update_pin(user_id: record.id, pin: "9753")
        assert @repository.authenticate(contact: record.contact, pin: "9753")
        assert_nil @repository.authenticate(contact: record.contact, pin: "1357")
      end

      test "actor_for gives no actor to an anonymized account, whatever its role" do
        admin = create_team_member(team_role: "admin", second_factor: false)
        assert_equal :team, @repository.actor_for(user_id: admin.id).role

        admin.update_columns(anonymized_at: Time.current)

        assert_nil @repository.actor_for(user_id: admin.id)
      end

      test "actor_for gives the teacher their primary school" do
        school = create_school
        teacher = create_teacher(school:)

        actor = @repository.actor_for(user_id: teacher.id)

        assert_equal Entities::Identity::Actor.new(user_id: teacher.id, role: :teacher, school_id: school.id), actor
      end

      # ADR-0094 §4.2 : l'établissement courant de la session s'il y est rattaché, sinon le principal, sinon aucun.
      test "actor_for gives the teacher the current school of their session while they are attached to it" do
        primary, other = create_school, create_school
        teacher = create_teacher(school: primary)
        Orm::TeacherSchool.create!(teacher:, school: other, primary: false)

        assert_equal other.id, @repository.actor_for(user_id: teacher.id, current_school_id: other.id).school_id
        assert_equal primary.id, @repository.actor_for(user_id: teacher.id, current_school_id: primary.id).school_id
      end

      test "actor_for falls back on the primary school when the session names a school the teacher left" do
        primary, left, stranger = create_school, create_school, create_school
        teacher = create_teacher(school: primary)

        assert_equal primary.id, @repository.actor_for(user_id: teacher.id, current_school_id: left.id).school_id
        assert_equal primary.id, @repository.actor_for(user_id: teacher.id, current_school_id: stranger.id).school_id
      end

      test "actor_for gives a teacher without any school no school, whatever the session says" do
        teacher = create_teacher(school: nil)

        assert_nil @repository.actor_for(user_id: teacher.id, current_school_id: create_school.id).school_id
      end

      test "actor_for ignores the session's school for a school admin" do
        school = create_school
        admin = create_school_admin(school:)

        assert_equal school.id, @repository.actor_for(user_id: admin.id, current_school_id: create_school.id).school_id
      end

      # ADR-0065 : une direction se connecte par PIN, et son acteur porte l'établissement de son rattachement. ED-05 (ADR-0092) :
      # et sa fonction ; tout autre rôle n'en a pas.
      test "ED-05: a school admin signs in by PIN and their actor carries their school and their position" do
        school = create_school
        admin = create_school_admin(school:, pin: "1357", position: "educator")

        assert_equal admin.id, @repository.authenticate(contact: admin.contact, pin: "1357").id
        assert_equal Entities::Identity::Actor.new(user_id: admin.id, role: :school_admin, school_id: school.id, staff_position: "educator"),
                     @repository.actor_for(user_id: admin.id)
        [ create_teacher(school:), create_student, create_team_member(second_factor: false) ].each do |user|
          assert_nil @repository.actor_for(user_id: user.id).staff_position, user.role
        end
      end

      # ADR-0077 §4.2 : un compte direction archivé reçoit le refus d'un mauvais PIN ; une session survivante mène à l'attente.
      test "an archived school admin is not authenticated by their right PIN and their actor has no school" do
        admin = create_school_admin(pin: "1357", archived_at: 1.day.ago)

        assert_nil @repository.authenticate(contact: admin.contact, pin: "1357")
        assert_equal Entities::Identity::Actor.new(user_id: admin.id, role: :school_admin, school_id: nil),
                     @repository.actor_for(user_id: admin.id)
      end

      test "a restored school admin signs in again and finds their school" do
        school = create_school
        admin = create_school_admin(school:, pin: "1357", archived_at: 1.day.ago)
        admin.school_staff.update!(archived_at: nil, archived_by: nil)

        assert_equal admin.id, @repository.authenticate(contact: admin.contact, pin: "1357").id
        assert_equal school.id, @repository.actor_for(user_id: admin.id).school_id
      end

      test "actor_for gives a school admin without attachment no school" do
        admin = create_user(role: "school_admin")

        assert_nil @repository.actor_for(user_id: admin.id).school_id
      end

      test "actor_for carries the team role and no school" do
        member = create_team_member(team_role: "content")

        assert_equal Entities::Identity::Actor.new(user_id: member.id, role: :team, team_role: "content"),
                     @repository.actor_for(user_id: member.id)
      end

      test "update_name replaces the last and first names" do
        record = create_student(last_name: "Kouassi", first_name: "Aya")

        assert @repository.update_name(user_id: record.id, first_name: "Aya Marie", last_name: "Koné")
        assert_equal [ "Koné", "Aya Marie" ], @repository.find(id: record.id).then { [ it.last_name, it.first_name ] }
      end

      test "update_contact replaces the number the account signs in with" do
        record = create_student(contact: "0102030405", pin: "1357")

        assert @repository.update_contact(user_id: record.id, contact: "0711223344").success?
        assert_equal record.id, @repository.authenticate(contact: "0711223344", pin: "1357").id
        assert_nil @repository.find_by_contact(contact: "0102030405")
      end

      # The unique index refuses inside a savepoint: the transaction of the caller stays usable (reload below).
      test "update_contact is a conflict on a number held by another account, and writes nothing" do
        record = create_student(contact: "0102030405")
        create_student(contact: "0711223344")

        result = @repository.update_contact(user_id: record.id, contact: "0711223344")

        assert_equal [ :conflict, { contact: [ :taken ] } ], [ result.code, result.errors ]
        assert_equal "0102030405", record.reload.contact
      end

      # ADR-0036 §4: the number is freed, the PIN is a random secret nobody knows, the name says the account is gone.
      test "anonymize renames the account, frees its number, replaces its PIN and dates the anonymization" do
        record = create_student(contact: "0102030405", pin: "2468")
        at = Time.current.change(usec: 0)

        assert @repository.anonymize(user_id: record.id, first_name: "Compte", last_name: "supprimé", at:)

        record.reload
        assert_equal [ "Compte", "supprimé", nil, at ], [ record.first_name, record.last_name, record.contact, record.anonymized_at ]
        assert_not record.authenticate_pin("2468")
        assert_nil @repository.authenticate(contact: "0102030405", pin: "2468")
        assert create_student(contact: "0102030405").persisted?
      end

      # ADR-0036, ADR-0082 §4.3 : on ne garde pas de trace d'usage d'un compte anonymisé.
      test "anonymize forgets when the account last opened the installed app" do
        record = create_student
        @repository.mark_app_opened(user_id: record.id, at: Time.current.change(usec: 0))
        @repository.mark_app_opened(user_id: record.id, at: Time.current.change(usec: 0), channel: :android)

        @repository.anonymize(user_id: record.id, first_name: "Compte", last_name: "supprimé", at: Time.current)

        assert_nil record.reload.app_opened_at
        assert_nil record.android_opened_at
      end
    end
  end
end
