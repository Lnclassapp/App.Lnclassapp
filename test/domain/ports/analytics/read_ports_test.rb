require "test_helper"

module Ports
  module Analytics
    # Pilotage produit, V1-suites puis vague 2 : les ports de lecture du Cockpit restent abstraits tant qu'un repository ne les implémente pas.
    class ReadPortsTest < ActiveSupport::TestCase
      {
        CockpitReadPort => { activation: { weeks: [] }, retention: { weeks: [] }, active_classes: { weeks: [] }, inflow: { week: nil } },
        TeacherFunnelReadPort => { funnel: { week: nil } },
        RetentionReadPort => { cohorts: { population: :students, as_of: nil } },
        # Vague 2, Lot 0 : les trois ports gelés pour les lots F, G et H.
        FeatureUsageReadPort => { adoption: { segment: :students, from: nil, to: nil }, retention_s4: { segment: :students, week: nil },
                                  interest: { from: nil, to: nil } },
        ContentStatsReadPort => { weak_exercises: { from: nil, to: nil, limit: 3 }, totals: { from: nil, to: nil }, coverage: { from: nil, to: nil } },
        TeamInboxReadPort => { pending_items: { limit: 3 }, signups_on: { date: nil }, learners_between: { from: nil, to: nil },
                               at_risk_schools_count: { week: nil } }
      }.each do |port, methods|
        methods.each do |name, arguments|
          test "#{port.name.demodulize}##{name} raises NotImplementedError naming the class" do
            subject = Class.new { include port }.new

            error = assert_raises(NotImplementedError) { subject.public_send(name, **arguments) }

            assert_includes error.message, "##{name}"
          end
        end
      end

      test "the segments of the feature usage port are students and teachers" do
        assert_equal %i[students teachers], FeatureUsageReadPort::SEGMENTS
        assert_predicate FeatureUsageReadPort::SEGMENTS, :frozen?
      end
    end
  end
end
