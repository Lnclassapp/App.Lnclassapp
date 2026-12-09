require "test_helper"

# ADR-0155 §4.3 : la collecte est éteinte en test et dans les environnements de PR, allumée ailleurs ; ses abonnés ne sont posés qu'une fois.
class HealthInitializerTest < ActiveSupport::TestCase
  INITIALIZER = Rails.root.join("config/initializers/health.rb")
  PR_ENV = { "PR_BASE_ENVIRONMENT" => "Develop", "RAILWAY_ENVIRONMENT_NAME" => "lnclass-pr-276" }.freeze
  OTHER_ENV = { "PR_BASE_ENVIRONMENT" => nil, "RAILWAY_ENVIRONMENT_NAME" => "production" }.freeze

  def settings = Rails.configuration.x.health

  # Recharge l'initializateur comme s'il tournait dans `rails_env`, avec ces variables, puis le remet comme il était.
  def booted_as(rails_env, variables)
    saved = variables.keys.to_h { |name| [ name, ENV[name] ] }
    variables.each { |name, value| ENV[name] = value }
    stub_method(Rails, :env, -> { ActiveSupport::EnvironmentInquirer.new(rails_env) }) { load INITIALIZER }
    yield
  ensure
    saved.each { |name, value| ENV[name] = value }
    load INITIALIZER
  end

  test "in test it is off and has no flusher, so that no thread starts and nothing is written" do
    assert_equal [ false, nil ], [ settings.enabled, settings.flush_every ]
  end

  test "in production, development and staging it is on, with a write every 60 seconds" do
    %w[production development].each do |rails_env|
      booted_as(rails_env, OTHER_ENV) { assert_equal [ true, 60 ], [ settings.enabled, settings.flush_every ], rails_env }
    end
  end

  test "in a PR environment it is off, whatever the Rails environment" do
    booted_as("production", PR_ENV) { assert_equal false, settings.enabled }
  end

  test "loading the initializer twice subscribes once" do
    before = Rails.error.instance_variable_get(:@subscribers).size
    load INITIALIZER

    assert_equal before, Rails.error.instance_variable_get(:@subscribers).size
  end
end
