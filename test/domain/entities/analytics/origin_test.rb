require "test_helper"

module Entities
  module Analytics
    # ADR attribution-premier-contact : sans cookie lisible, « direct » ; une source hors liste ne passe jamais.
    class OriginTest < ActiveSupport::TestCase
      test "a known source is kept with its campaign and visitor" do
        origin = Origin.resolve(source: "whatsapp", campaign: "bac", visitor_id: "v-1", seen_at: nil)

        assert_equal [ "whatsapp", "bac", "v-1" ], [ origin.source, origin.campaign, origin.visitor_id ]
      end

      test "no origin, or a source outside the closed list, is direct" do
        assert_equal Source::DIRECT, Origin.resolve(nil).source
        assert_equal Source::DIRECT, Origin.resolve(source: "evil", campaign: nil).source
      end
    end
  end
end
