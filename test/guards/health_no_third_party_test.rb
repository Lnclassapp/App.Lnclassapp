require "test_helper"

# ADR-0155 §7 : la santé technique se mesure dans l'application ; aucune gemme de suivi de performance (données de mineurs hors de Lnclass).
class HealthNoThirdPartyTest < ActiveSupport::TestCase
  TRACKERS = /sentry|appsignal|skylight|newrelic|scout_apm|datadog|honeybadger|rollbar/i

  test "neither the Gemfile nor its lock names a performance-tracking service" do
    %w[Gemfile Gemfile.lock].each do |file|
      assert_empty Rails.root.join(file).read.lines.grep(TRACKERS), file
    end
  end
end
