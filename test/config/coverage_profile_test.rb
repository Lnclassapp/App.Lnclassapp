require "test_helper"
require_relative "../coverage_profile"

# ADR-0158: the coverage of the whole suite is a report. The sentence names what is under the target, and nothing else.
class CoverageProfileTest < ActiveSupport::TestCase
  test "at the target there is nothing to say" do
    assert_nil LnclassCoverage.shortfall(line: 100.0, branch: 100.0)
  end

  test "below the target the criterion is named, never rounded up to 100" do
    assert_equal "Couverture sous la cible : branch 99.99 % (cible 100 %)", LnclassCoverage.shortfall(line: 100.0, branch: 99.999)
  end
end
