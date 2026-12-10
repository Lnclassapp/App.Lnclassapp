require "test_helper"

# Garde-fou n° 6 : the phone contact, the PIN and every one-time secret never reach the logs
# (ADR-0002, ADR-0025, ADR-0031, ADR-0032, ADR-0038, ADR-0041).
class ParameterFilteringTest < ActiveSupport::TestCase
  test "contact and PIN are filtered from logged parameters" do
    filter = ActiveSupport::ParameterFilter.new(Rails.application.config.filter_parameters)

    filtered = filter.filter("session" => { "contact" => "0700000000", "pin" => "1234", "pin_confirmation" => "1234", "classroom" => "6e A" })

    assert_equal({ "contact" => "[FILTERED]", "pin" => "[FILTERED]", "pin_confirmation" => "[FILTERED]", "classroom" => "6e A" }, filtered["session"])
  end

  test "second factor, recovery and invitation secrets are filtered" do
    filter = ActiveSupport::ParameterFilter.new(Rails.application.config.filter_parameters)
    secrets = %w[new_pin code otp backup_code token].index_with("secret")

    assert_equal secrets.transform_values { "[FILTERED]" }, filter.filter(secrets)
  end

  test "the TOTP secret carried by the enrollment form is filtered" do
    filter = ActiveSupport::ParameterFilter.new(Rails.application.config.filter_parameters)

    filtered = filter.filter("second_factor" => { "code" => "123456", "secret" => "JBSWY3DP", "secret_uri" => "otpauth://totp/x" })

    assert_equal({ "code" => "[FILTERED]", "secret" => "[FILTERED]", "secret_uri" => "[FILTERED]" }, filtered["second_factor"])
  end

  test "the Web Push subscription address and keys are filtered, nested in keys too" do
    filter = ActiveSupport::ParameterFilter.new(Rails.application.config.filter_parameters)

    filtered = filter.filter("endpoint" => "https://fcm.googleapis.com/x", "keys" => { "p256dh" => "BP", "auth" => "a" }, "author" => "Awa")

    assert_equal({ "endpoint" => "[FILTERED]", "keys" => { "p256dh" => "[FILTERED]", "auth" => "[FILTERED]" }, "author" => "Awa" }, filtered)
  end

  test "the interview notes of the team are filtered" do
    filter = ActiveSupport::ParameterFilter.new(Rails.application.config.filter_parameters)

    filtered = filter.filter("step" => "notes", "notes" => "Parent inquiet, rappeler")

    assert_equal({ "step" => "notes", "notes" => "[FILTERED]" }, filtered)
  end
end
