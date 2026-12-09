# ADR-XXXX-evenements-d-usage-v2 §4.2, §6 : seize noms P2 de la vague 2 rejoignent le journal (la contrainte CHECK est élargie, sans validation immédiate).
class AllowUsageV2WaveTwoAnalyticsEvents < ActiveRecord::Migration[8.1]
  PREVIOUS = %w[visit_landed signup_started signup_completed classroom_joined login_succeeded lesson_read exercise_started exercise_completed class_created assignment_created active_day app_opened pwa_installed push_sent push_opened share_clicked invite_opened referral_signup card_activated card_cancelled remittance_recorded revision_sheet_opened notion_practice_started notion_practice_completed revision_contact_submitted revision_pdf_requested whatsapp_group_clicked followup_viewed reminder_sent class_link_shared school_joined exercise_abandoned].freeze
  ADDITIONAL = %w[correction_opened remediation_assigned study_room_created study_room_joined study_room_session_completed study_room_reported announcement_published announcement_viewed offline_copy_downloaded offline_copy_synced push_opted_out pin_reset_requested pin_reset_completed help_requested feature_interest empty_state_seen].freeze
  CONSTRAINT = "analytics_events_name_values"

  def up = apply(PREVIOUS + ADDITIONAL)

  def down = apply(PREVIOUS)

  private

  def apply(names)
    remove_check_constraint :analytics_events, name: CONSTRAINT
    add_check_constraint :analytics_events, "name IN (#{names.map { "'#{it}'" }.join(", ")})", name: CONSTRAINT, validate: false
  end
end
