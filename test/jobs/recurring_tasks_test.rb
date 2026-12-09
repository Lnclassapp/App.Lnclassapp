require "test_helper"

class RecurringTasksTest < ActiveSupport::TestCase
  test "every recurring task of production points to an existing job or command" do
    tasks = Rails.application.config_for(:recurring, env: "production")

    assert_not_empty tasks
    tasks.each do |key, options|
      task = SolidQueue::RecurringTask.from_configuration(key, **options)
      assert task.valid?, "#{key} : #{task.errors.full_messages.to_sentence}"
    end
  end

  # ADR-0077 §4.5 : les comptes direction archivés depuis 30 jours sont supprimés chaque nuit.
  test "the purge of archived school staff runs every day at 4am on the default queue" do
    task = Rails.application.config_for(:recurring, env: "production").fetch(:purge_archived_staff)

    assert_equal({ class: "School::PurgeArchivedStaffJob", queue: "default", schedule: "every day at 4am" }, task)
  end

  # RI-05, ADR-0080 : l'IP du journal d'audit est effacée après 12 mois, chaque nuit.
  test "the erasure of old audit IPs runs every day at 4:30am on the default queue" do
    task = Rails.application.config_for(:recurring, env: "production").fetch(:erase_audit_ips)

    assert_equal({ class: "Identity::EraseAuditIpsJob", queue: "default", schedule: "every day at 4:30am" }, task)
  end

  # ADR-0147, amendement du 2026-11-27 (II) : un seul passage, toutes les 15 minutes ; plus de passage de 12 h 20.
  test "the push pass runs every 15 minutes, with no extra pass" do
    tasks = Rails.application.config_for(:recurring, env: "production")

    assert_equal({ class: "Communication::DeliverPushNotificationsJob", queue: "default", schedule: "every 15 minutes" },
                 tasks.fetch(:deliver_push_notifications))
    assert_equal [ :deliver_push_notifications ], tasks.select { |_, task| task[:class] == "Communication::DeliverPushNotificationsJob" }.keys
  end

  # ADR-0155 §4.1 : les mesures de santé de plus de 90 jours sont purgées chaque nuit.
  test "the purge of health samples runs every day at 5:45am on the default queue" do
    task = Rails.application.config_for(:recurring, env: "production").fetch(:purge_health_samples)

    assert_equal({ class: "Health::PurgeSamplesJob", queue: "default", schedule: "every day at 5:45am" }, task)
  end
end
