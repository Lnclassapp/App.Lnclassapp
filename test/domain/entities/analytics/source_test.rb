require "test_helper"

module Entities
  module Analytics
    # ADR-XXXX (attribution au premier contact) §4 : liste fermée, « direct » sans paramètre, « unknown » sinon.
    class SourceTest < ActiveSupport::TestCase
      test "known sources are kept, whatever the case and the spaces" do
        assert_equal "whatsapp", Source.normalize("whatsapp")
        assert_equal "facebook", Source.normalize("  Facebook ")
      end

      test "no parameter is direct" do
        assert_equal "direct", Source.normalize(nil)
        assert_equal "direct", Source.normalize("")
        assert_equal "direct", Source.normalize("   ")
      end

      test "any other label, or a too long one, is unknown" do
        assert_equal "unknown", Source.normalize("newsletter")
        assert_equal "unknown", Source.normalize("x" * 200)
        assert_equal "unknown", Source.normalize([ "whatsapp" ])
      end

      test "ALL lists the stored values within the 24 characters of the column" do
        assert_equal %w[facebook tiktok whatsapp ecole linkedin direct unknown], Source::ALL
        assert Source::ALL.all? { it.length <= 24 }
        assert Source::ALL.frozen?
      end
    end
  end
end
