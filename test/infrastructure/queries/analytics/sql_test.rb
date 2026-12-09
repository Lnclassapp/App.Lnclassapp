require "test_helper"

module Queries
  module Analytics
    # Une date lue en base arrive en Date ou, selon le pilote, en texte ISO : les deux donnent la même Date.
    class SqlTest < ActiveSupport::TestCase
      test "a date read as ISO text or as a Date is the same Date" do
        assert_equal Date.new(2026, 3, 1), Sql.date("2026-03-01")
        assert_equal Date.new(2026, 3, 1), Sql.date(Date.new(2026, 3, 1))
      end

      test "the classroom filter only applies when the school is given" do
        assert_empty Sql.scope(school_id: nil, classroom_id: 3).strip
        assert_equal "AND school_id = :school_id", Sql.scope(school_id: 2, classroom_id: nil).strip
        assert_equal "AND school_id = :school_id AND classroom_id = :classroom_id", Sql.scope(school_id: 2, classroom_id: 3).strip
        assert_nil Sql.binds(school_id: nil, classroom_id: 3)[:classroom_id]
        assert_equal 3, Sql.binds(school_id: 2, classroom_id: 3)[:classroom_id]
      end
    end
  end
end
