require "test_helper"

# ADR-0155 §4.4, UDR 0201 : chiffres de « Support et santé » en texte, « — » sans mesure, libellé d'un écran par sa route nommée.
module Teams
  module Health
    class OverviewsHelperTest < ActionView::TestCase
      NBSP = OverviewsHelper::NBSP

      def overview(**facts)
        Entities::Health::Overview.new(now: Time.utc(2026, 12, 9, 10), since: Time.utc(2026, 12, 2, 10), first_sample_at: nil, screens: [], requests: 0,
                                       server_errors: 0, failed_jobs: [], push: {}, nightly_day: nil, nightly_run_failed: nil, **facts)
      end

      test "a percentage is rounded to the unit, an absent one is a dash" do
        assert_equal "92#{NBSP}%", health_percent(91.6)
        assert_equal "0#{NBSP}%", health_percent(0.0)
        assert_equal "—", health_percent(nil)
      end

      test "an error rate keeps one decimal, reads under 0.1 when there are errors below a tenth, and 0 without error" do
        assert_equal "0,3#{NBSP}%", health_error_percent(0.31, errors: 3)
        assert_equal "2#{NBSP}%", health_error_percent(2.0, errors: 20)
        assert_equal "< 0,1#{NBSP}%", health_error_percent(0.02, errors: 1)
        assert_equal "0#{NBSP}%", health_error_percent(0.0, errors: 0)
        assert_equal "—", health_error_percent(nil, errors: 0)
      end

      test "a duration is in milliseconds under a second and in seconds with a comma above" do
        assert_equal "95#{NBSP}ms", health_duration(95.4)
        assert_equal "999#{NBSP}ms", health_duration(999)
        assert_equal "1,0#{NBSP}s", health_duration(1000)
        assert_equal "3,4#{NBSP}s", health_duration(3400)
      end

      test "the day the measure began is written with the short month" do
        assert_equal "4 déc.", health_day(Time.utc(2026, 12, 4, 8))
        assert_equal "20 nov.", health_day(Time.utc(2026, 11, 20, 23))
      end

      test "a screen is read by its label, or by its route name when it has none, or as it is when it is not a route name" do
        assert_equal "Fiche de cours", health_screen_label("catalog/courses#show")
        assert_equal "teams/cockpit/contents#show", health_screen_label("teams/cockpit/contents#show")
        assert_equal "a.b#c", health_screen_label("a.b#c")
        assert_equal "<script>#x", health_screen_label("<script>#x")
      end

      test "every label of the screens is the name of a route served in GET, so a renamed route does not keep a dead label" do
        served = Rails.application.routes.routes.select { it.defaults[:controller] && it.verb.split("|").include?("GET") }
                      .to_set { "#{it.defaults[:controller]}##{it.defaults[:action]}" }

        labels = I18n.t("teams.health.routes").flat_map { |controller, actions| actions.keys.map { "#{controller}##{it}" } }

        assert_operator labels.size, :>=, 20
        assert_empty labels - served.to_a
      end

      test "no label says « leçon »: the word of the cockpit is « fiche de cours »" do
        assert_no_match(/leçon/i, I18n.t("teams.health.routes").to_s)
        assert_no_match(/leçon/i, I18n.t("teams.health.overviews").to_s)
      end

      test "the nightly tile says OK, the delay in days, the failure of the last run, or a dash" do
        assert_equal "OK", health_nightly_value(overview(nightly_day: Date.new(2026, 12, 8), nightly_run_failed: false))
        assert_equal "Retard de 1 jour", health_nightly_value(overview(nightly_day: Date.new(2026, 12, 7), nightly_run_failed: false))
        assert_equal "Retard de 3 jours", health_nightly_value(overview(nightly_day: Date.new(2026, 12, 5), nightly_run_failed: false))
        assert_equal "Dernière exécution en échec", health_nightly_value(overview(nightly_day: Date.new(2026, 12, 8), nightly_run_failed: true))
        assert_equal "—", health_nightly_value(overview)
      end
    end
  end
end
