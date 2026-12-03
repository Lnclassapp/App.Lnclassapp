require "test_helper"

# Anciennes visites d'arrivée (ADR attribution-premier-contact) : source de la liste fermée, sinon « unknown » ; campagne
# gardée seulement si elle est un texte court et sûr.
module Orm
  class GrowthVisitTest < ActiveSupport::TestCase
    test "a known source is kept, whatever its case, with a safe campaign" do
      visit = GrowthVisit.record(source: "WhatsApp", campaign: "bac_2026")

      assert_equal [ "whatsapp", "bac_2026" ], [ visit.source, visit.campaign ]
    end

    test "a source that is not text or not in the list is unknown, and an unsafe campaign is dropped" do
      assert_equal [ "unknown", nil ], GrowthVisit.record(source: :whatsapp, campaign: 12).then { [ it.source, it.campaign ] }
      assert_equal [ "unknown", nil ], GrowthVisit.record(source: "radio", campaign: "<script>").then { [ it.source, it.campaign ] }
    end
  end
end
