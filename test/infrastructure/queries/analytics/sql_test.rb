require "test_helper"

module Queries
  module Analytics
    # Une date lue en base arrive en Date ou, selon le pilote, en texte ISO : les deux donnent la même Date.
    class SqlTest < ActiveSupport::TestCase
      test "a date read as ISO text or as a Date is the same Date" do
        assert_equal Date.new(2026, 3, 1), Sql.date("2026-03-01")
        assert_equal Date.new(2026, 3, 1), Sql.date(Date.new(2026, 3, 1))
      end
    end
  end
end
