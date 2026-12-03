require "test_helper"

# Chantier mp-fiches-invitees, lot 0 (ADR-0152 « Adresse de publication », CA-07) : l'adresse courte d'une campagne,
# un seul segment en minuscules, lettres ASCII, chiffres et tirets, jamais un chemin réservé par Lnclass.
module Entities
  module Catalog
    class RevisionShortPathTest < ActiveSupport::TestCase
      test "normalizes to lowercase, without spaces or a leading slash" do
        assert_equal "revision-fractions", RevisionShortPath.normalize("  /Revision-Fractions ")
        assert_equal "", RevisionShortPath.normalize(nil)
      end

      test "accepts ASCII letters, digits and inner hyphens only" do
        %w[r1 r12 revision-fractions bac2027 a].each { assert_nil RevisionShortPath.error(it), it }
        %w[-r1 r1- r_1 révision r.1 r/1 a--b].each { assert_equal :invalid, RevisionShortPath.error(it), it }
        assert_equal :invalid, RevisionShortPath.error("a" * (RevisionShortPath::MAX + 1))
        assert_equal :blank, RevisionShortPath.error("")
      end

      test "refuses a path reserved by Lnclass" do
        %w[login student teams r i blog assets android admin].each { assert_equal :reserved, RevisionShortPath.error(it), it }
      end

      test "the next automatic path follows the highest rN already taken" do
        assert_equal "r1", RevisionShortPath.next_auto([])
        assert_equal "r3", RevisionShortPath.next_auto(%w[r2 revision-fractions r1])
        assert_equal "r11", RevisionShortPath.next_auto(%w[r10 r9 r01x])
      end
    end
  end
end
