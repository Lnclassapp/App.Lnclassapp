require "test_helper"

# Pilotage produit, vague 2, Lot H : mise en forme de l'accueil de l'équipe, sans lecture.
module Teams
  class TeamHomeHelperTest < ActionView::TestCase
    NOW = Time.zone.local(2026, 12, 8, 10)

    def item(kind, since: NOW - 3.days, reference: "ref_1") = Entities::Analytics::InboxItem.new(kind:, reference:, account: "Aya", since:)

    test "each kind leads to the screen that treats it" do
      assert_equal teams_study_room_reports_path, team_inbox_path(item(:study_room_report))
      assert_equal school_path("sch_1"), team_inbox_path(item(:pending_teacher, reference: "sch_1"))
      assert_equal teams_deletion_requests_path, team_inbox_path(item(:deletion_request))
    end

    test "every kind has an icon and a tint" do
      assert_equal Entities::Analytics::InboxItem::KINDS.sort, TeamHomeHelper::INBOX_ICONS.keys.sort
    end

    test "the age reads « reçu aujourd'hui » before a full day, then in days" do
      assert_equal I18n.t("teams.homes.show.inbox.age_today"), team_inbox_age(item(:pending_teacher, since: NOW - 5.hours), NOW)
      assert_equal I18n.t("teams.homes.show.inbox.age", count: 1), team_inbox_age(item(:pending_teacher, since: NOW - 1.day), NOW)
      assert_equal I18n.t("teams.homes.show.inbox.age", count: 3), team_inbox_age(item(:pending_teacher), NOW)
    end

    test "a deletion request is due thirty days after its reception, soon from the 25th day, late from the 31st" do
      received = item(:deletion_request, since: Date.new(2026, 12, 1).in_time_zone)

      assert_equal({ due_on: Date.new(2026, 12, 31), stage: :on_time }, team_inbox_due(received, Date.new(2026, 12, 8)))
      assert_equal :soon, team_inbox_due(received, Date.new(2026, 12, 26))[:stage]
      assert_equal :late, team_inbox_due(received, Date.new(2027, 1, 1))[:stage]
    end

    test "the days of the pulse run from Monday to today, one day on a Monday" do
      assert_equal "lun.–mar.", team_pulse_days(Entities::Analytics::WeekPulse.new(today: Date.new(2026, 12, 8)))
      assert_equal "lun.", team_pulse_days(Entities::Analytics::WeekPulse.new(today: Date.new(2026, 12, 7)))
    end

    test "the change says its sign and its arrow in text, a dash without comparison" do
      nbsp = CockpitHelper::NBSP

      assert_equal "↑ +4#{nbsp}%", team_pulse_change(4)
      assert_equal "↓ #{CockpitHelper::MINUS}50#{nbsp}%", team_pulse_change(-50)
      assert_equal "0#{nbsp}%", team_pulse_change(0)
      assert_equal "—", team_pulse_change(nil)
    end

    test "the date of the day is a capitalised day, number and month" do
      assert_equal "Mardi 8 décembre", team_home_date(Date.new(2026, 12, 8))
    end
  end
end
