# 🧠 DOMAINE · Entities::Identity::AuditAction
# Rôle : liste fermée des actions écrites dans le journal d'audit
# ADR  : 0031, 0032, 0035, 0036 (amendement 2), 0038, 0045, 0050, 0055, 0058, 0071, 0074, 0077, 0078, 0092, 0094, 0095, 0103, 0126 (§4.10), XXXX (contexte crm), XXXX-suppression-d-une-lecon-sans-activite-eleve
module Entities
  module Identity
    module AuditAction
      ALL = %w[
        login.locked totp.enrolled totp.reset backup_code.used
        pin.recovery_code_issued pin.reset invitation.sent invitation.accepted team_role.changed
        content.published content.archived content.corrected content.deleted taxonomy.changed school.changed import.run classroom_plan.changed
        profile.name_changed contact.changed pin.changed
        profile.photo_changed profile.photo_removed profile.materials_changed
        teacher.detached teacher.reinstated teacher.left
        user.anonymized user.deletion_requested user.deletion_request_cancelled
        article.created article.updated article.published article.archived
        school_staff.registered school_staff.archived school_staff.restored school_staff.deleted school_staff.position_set
        message.published message.withdrawn
        classroom.student_moved
        study_room.pilot_changed
        billing.relay_point_saved billing.card_batch_created billing.card_activated billing.card_cancelled
        billing.remittance_recorded billing.card_batch_printed
        crm.stage_changed crm.owner_changed
      ].freeze

      def self.valid?(action) = ALL.include?(action)
    end
  end
end
