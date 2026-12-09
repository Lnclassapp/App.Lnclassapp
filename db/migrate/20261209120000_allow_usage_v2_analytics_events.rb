# ADR-XXXX-evenements-d-usage-v2 §4.1, §6 : cinq noms de la vague 1 rejoignent le journal existant (la contrainte CHECK est élargie).
class AllowUsageV2AnalyticsEvents < ActiveRecord::Migration[8.1]
  PREVIOUS = %w[visit_landed signup_started signup_completed classroom_joined login_succeeded lesson_read exercise_started exercise_completed class_created assignment_created active_day app_opened pwa_installed push_sent push_opened share_clicked invite_opened referral_signup card_activated card_cancelled remittance_recorded revision_sheet_opened notion_practice_started notion_practice_completed revision_contact_submitted revision_pdf_requested whatsapp_group_clicked].freeze
  ADDITIONAL = %w[followup_viewed reminder_sent class_link_shared school_joined exercise_abandoned].freeze
  CONSTRAINT = "analytics_events_name_values"

  def up = apply(PREVIOUS + ADDITIONAL)

  def down = apply(PREVIOUS)

  private

  def apply(names)
    remove_check_constraint :analytics_events, name: CONSTRAINT
    add_check_constraint :analytics_events, "name IN (#{names.map { "'#{it}'" }.join(", ")})", name: CONSTRAINT, validate: false
  end
end
