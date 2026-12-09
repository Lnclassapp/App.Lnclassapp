require "test_helper"

# ADR-0155 §4.1, §6, §7 : les mesures de plus de 90 jours sont supprimées chaque jour ; le nombre supprimé est journalisé, zéro compris.
class Health::PurgeSamplesJobTest < ActiveJob::TestCase
  def sample(age, key) = Orm::HealthSample.create!(hour: (Time.current - age).beginning_of_hour, kind: "request", key:, count: 1)

  test "an hour of 91 days is deleted, one of 89 days stays" do
    sample(91.days, "old#show")
    sample(89.days, "recent#show")

    assert_equal 1, Health::PurgeSamplesJob.perform_now
    assert_equal [ "recent#show" ], Orm::HealthSample.pluck(:key)
  end

  test "the number deleted is logged, zero included" do
    sample(91.days, "old#show")

    logs = [ capture_log { Health::PurgeSamplesJob.perform_now }, capture_log { Health::PurgeSamplesJob.perform_now } ]

    assert_includes logs.first, "[Health::PurgeSamplesJob] 1 health sample(s) older than 90 days deleted"
    assert_includes logs.last, "[Health::PurgeSamplesJob] 0 health sample(s) older than 90 days deleted"
  end
end
