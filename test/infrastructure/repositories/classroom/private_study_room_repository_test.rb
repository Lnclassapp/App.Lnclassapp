require "test_helper"

module Repositories
  module Classroom
    # ADR-0153 : salles privées, invitations temporaires et gestion des membres.
    class PrivateStudyRoomRepositoryTest < ActiveSupport::TestCase
      setup do
        @owner = create_student
        @guest = create_student
        @repository = PrivateStudyRoomRepository.new
        @room = @repository.create(owner_id: @owner.id, name: "Maths").value
        @now = Time.current
      end

      def actor(user, role = :student) = Entities::Identity::Actor.new(user_id: user.id, role:)

      def issue(role: "student", guest_name: nil, by: @owner, expires_at: @now + 1.day)
        @repository.issue(actor: actor(by), room_id: @room.public_id, role:, guest_name:, expires_at:,
                          policy: Policies::Classroom::PrivateStudyRoomPolicy.method(:manage?)).value
      end

      def join(user = @guest)
        @repository.redeem(code: issue.code, actor: actor(user), at: @now).tap { assert_predicate it, :success? }
        @room.memberships.find_by!(student_id: user.id)
      end

      test "create stores the room for its owner" do
        assert_equal [ @owner.id, "Maths" ], [ @room.owner_id, @room.name ]
      end

      test "issue builds a 16 hex code for a student and a 48 hex code for a teacher, stored as a digest" do
        student = issue
        teacher = issue(role: "teacher", guest_name: "Mme Durand")

        assert_match(/\A\h{16}\z/, student.code)
        assert_match(/\A\h{48}\z/, teacher.code)
        assert_equal Digest::SHA256.hexdigest(student.code), student.invitation.code_digest
      end

      test "issue is refused for a stranger and for an unknown room" do
        stranger = actor(create_student)

        assert_equal :not_found, @repository.issue(actor: stranger, room_id: @room.public_id, role: "student", guest_name: nil,
                                                   expires_at: @now + 1.day, policy: Policies::Classroom::PrivateStudyRoomPolicy.method(:manage?)).code
        assert_equal :not_found, @repository.issue(actor: actor(@owner), room_id: "inconnue", role: "student", guest_name: nil,
                                                   expires_at: @now + 1.day, policy: Policies::Classroom::PrivateStudyRoomPolicy.method(:manage?)).code
      end

      test "invitation_for ignores malformed, unknown, revoked and expired codes" do
        valid = issue
        revoked = issue.tap { it.invitation.update!(revoked_at: @now) }
        expired = issue(expires_at: @now - 1)

        assert_equal valid.invitation, @repository.invitation_for(code: valid.code, at: @now)
        assert_nil @repository.invitation_for(code: "pas-un-code", at: @now)
        assert_nil @repository.invitation_for(code: "a" * 16, at: @now)
        assert_nil @repository.invitation_for(code: revoked.code, at: @now)
        assert_nil @repository.invitation_for(code: expired.code, at: @now)
      end

      test "a student redeeming enrolls once and the owner is not enrolled" do
        code = issue.code

        2.times { assert_predicate @repository.redeem(code:, actor: actor(@guest), at: @now), :success? }
        assert_predicate @repository.redeem(code:, actor: actor(@owner), at: @now), :success?

        assert_equal [ @guest.id ], @room.memberships.pluck(:student_id)
      end

      test "redeeming is refused for an unknown code, a visitor, a teacher account or a removed member" do
        code = issue.code

        assert_equal :not_found, @repository.redeem(code: "a" * 16, actor: actor(@guest), at: @now).code
        assert_equal :forbidden, @repository.redeem(code:, actor: nil, at: @now).code
        assert_equal :forbidden, @repository.redeem(code:, actor: actor(@guest, :teacher), at: @now).code

        join.update!(revoked_at: @now)
        assert_equal :forbidden, @repository.redeem(code:, actor: actor(@guest), at: @now).code
      end

      test "redeeming a code revoked while being read is not found" do
        issued = issue
        stale = Orm::PrivateStudyRoomInvitation.find(issued.invitation.id)
        stale.update_columns(revoked_at: @now)
        repository = @repository
        repository.define_singleton_method(:invitation_for) { |**| Orm::PrivateStudyRoomInvitation.find(stale.id).tap { it.revoked_at = nil } }

        assert_equal :not_found, repository.redeem(code: issued.code, actor: actor(@guest), at: @now).code
        assert_empty @room.memberships
      end

      test "a teacher invitation activates once" do
        issued = issue(role: "teacher", guest_name: "Mme Durand")

        assert_predicate @repository.redeem(code: issued.code, actor: nil, at: @now), :success?
        assert_not_nil issued.invitation.reload.activated_at
        assert_equal :not_found, @repository.redeem(code: issued.code, actor: nil, at: @now).code
      end

      test "revoke_invitation revokes once and keeps the first date" do
        invitation = issue.invitation
        revoke = ->(id, at) { @repository.revoke_invitation(actor: actor(@owner), room_id: @room.public_id, invitation_id: id, at:) }

        assert_predicate revoke.call(invitation.public_id, @now), :success?
        assert_predicate revoke.call(invitation.public_id, @now + 1.hour), :success?
        assert_in_delta @now, invitation.reload.revoked_at, 1
        assert_equal :not_found, revoke.call("inconnue", @now).code
      end

      test "update_member promotes, demotes and removes for the owner" do
        membership = join
        update = ->(operation) {
          @repository.update_member(actor: actor(@owner), room_id: @room.public_id, student_public_id: @guest.public_id, operation:, at: @now)
        }

        assert_predicate update.call("promote"), :success?
        assert membership.reload.admin
        assert_predicate update.call("demote"), :success?
        assert_not membership.reload.admin
        assert_equal :invalid, update.call("explode").code
        assert_predicate update.call("remove"), :success?
        assert_not_nil membership.reload.revoked_at
        assert_equal :not_found, update.call("remove").code
      end

      test "an admin member can remove but not promote" do
        join.update!(admin: true)
        other = create_student
        join(other)
        update = ->(operation) {
          @repository.update_member(actor: actor(@guest), room_id: @room.public_id, student_public_id: other.public_id, operation:, at: @now)
        }

        assert_equal :forbidden, update.call("promote").code
        assert_predicate update.call("remove"), :success?
        assert_not_nil @room.memberships.find_by!(student_id: other.id).revoked_at
      end
    end
  end
end
