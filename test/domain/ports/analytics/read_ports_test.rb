require "test_helper"

module Ports
  module Analytics
    # Pilotage produit, V1-suites : les trois ports de lecture du Cockpit restent abstraits tant qu'un repository ne les implémente pas.
    class ReadPortsTest < ActiveSupport::TestCase
      {
        CockpitReadPort => { activation: { weeks: [] }, retention: { weeks: [] }, active_classes: { weeks: [] }, inflow: { week: nil } },
        TeacherFunnelReadPort => { funnel: { week: nil } },
        RetentionReadPort => { cohorts: { population: :students, as_of: nil } }
      }.each do |port, methods|
        methods.each do |name, arguments|
          test "#{port.name.demodulize}##{name} raises NotImplementedError naming the class" do
            subject = Class.new { include port }.new

            error = assert_raises(NotImplementedError) { subject.public_send(name, **arguments) }

            assert_includes error.message, "##{name}"
          end
        end
      end
    end
  end
end
