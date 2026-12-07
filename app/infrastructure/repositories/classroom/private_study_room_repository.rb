# 🔌 INFRA · Repositories::Classroom::PrivateStudyRoomRepository
# Rôle : écrire salles, adhésions et invitations dans le périmètre de la salle
# ADR : 0153
module Repositories
  module Classroom
    class PrivateStudyRoomRepository
      Issued = Data.define(:invitation, :code)

      def create(owner_id:, name:)
        ::Shared::Result.success(Orm::PrivateStudyRoom.create!(owner_id:, name:))
      end

      def issue(actor:, room_id:, role:, guest_name:, expires_at:, policy:)
        with_manager(actor:, room_id:, policy:) do |room|
          code = SecureRandom.hex(role == "teacher" ? 24 : 8)
          invitation = room.invitations.create!(role:, guest_name:, code_digest: digest(code), expires_at:)
          ::Shared::Result.success(Issued.new(invitation:, code:))
        end
      end

      def invitation_for(code:, at:)
        return unless code.match?(/\A(?:[0-9a-f]{16}|[0-9a-f]{48})\z/)

        Orm::PrivateStudyRoomInvitation.valid_at(at).find_by(code_digest: digest(code))
      end

      def redeem(code:, actor:, at:)
        invitation = invitation_for(code:, at:)
        return ::Shared::Result.failure(:not_found) unless invitation

        invitation.private_study_room.with_lock do
          invitation.reload
          next ::Shared::Result.failure(:not_found) if invitation.revoked_at || invitation.expires_at <= at

          if invitation.teacher?
            activate_guest(invitation, at:)
          else
            enroll_student(invitation, actor:)
          end
        end
      end

      def revoke_invitation(actor:, room_id:, invitation_id:, at:)
        with_manager(actor:, room_id:) do |room|
          invitation = room.invitations.find_by(public_id: invitation_id)
          next ::Shared::Result.failure(:not_found) unless invitation

          invitation.update!(revoked_at: at) unless invitation.revoked_at
          ::Shared::Result.success
        end
      end

      def update_member(actor:, room_id:, student_public_id:, operation:, at:)
        with_manager(actor:, room_id:) do |room|
          membership = room.memberships.active.joins(:student).find_by(users: { public_id: student_public_id })
          next ::Shared::Result.failure(:not_found) unless membership
          next ::Shared::Result.failure(:forbidden) if operation != "remove" && actor.user_id != room.owner_id

          case operation
          when "remove" then membership.update!(revoked_at: at, admin: false)
          when "promote" then membership.update!(admin: true)
          when "demote" then membership.update!(admin: false)
          else next ::Shared::Result.failure(:invalid)
          end
          ::Shared::Result.success
        end
      end

      private

      def digest(code) = Digest::SHA256.hexdigest(code)

      def with_manager(actor:, room_id:, policy: Policies::Classroom::PrivateStudyRoomPolicy.method(:manage?))
        room = Orm::PrivateStudyRoom.find_by(public_id: room_id)
        return ::Shared::Result.failure(:not_found) unless room

        room.with_lock do
          membership = room.memberships.find_by(student_id: actor.user_id)
          unless policy.call(actor:, owner_id: room.owner_id, membership:)
            next ::Shared::Result.failure(:not_found)
          end

          yield room
        end
      end

      def activate_guest(invitation, at:)
        return ::Shared::Result.failure(:not_found) if invitation.activated_at

        invitation.update!(activated_at: at)
        ::Shared::Result.success(invitation)
      end

      def enroll_student(invitation, actor:)
        return ::Shared::Result.failure(:forbidden) unless actor&.student?

        room = invitation.private_study_room
        return ::Shared::Result.success(invitation) if actor.user_id == room.owner_id

        membership = room.memberships.find_or_initialize_by(student_id: actor.user_id)
        return ::Shared::Result.failure(:forbidden) if membership.revoked_at

        membership.save! if membership.new_record?
        ::Shared::Result.success(invitation)
      end
    end
  end
end
