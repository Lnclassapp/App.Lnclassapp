require "test_helper"

module Entities
  module Classroom
    class StudyRoomGradingTest < ActiveSupport::TestCase
      Grading = StudyRoomGrading

      def question(input, extra = {}) = { "key" => "q1", "input" => input, "points" => 2.0 }.merge(extra)

      test "single choice is right only with the one correct option" do
        q = question("choice_one", "options" => [ { "id" => "o1", "text" => "Juste" }, { "id" => "o2", "text" => "Faux" } ])
        correction = { "correct" => [ "o1" ] }

        assert_equal :correct, Grading.verdict(q, correction, "o1")
        assert_equal :wrong, Grading.verdict(q, correction, "o2")
        assert_equal :wrong, Grading.verdict(q, correction, [ "o1" ])
        assert_equal :blank, Grading.verdict(q, correction, nil)
        assert_equal :blank, Grading.verdict(q, correction, "  ")
        assert_equal "Juste", Grading.expected(q, correction)
      end

      test "multiple choice compares the sets whatever the order" do
        q = question("choice_many", "options" => [ { "id" => "o1", "text" => "A" }, { "id" => "o2", "text" => "B" }, { "id" => "o3", "text" => "C" } ])
        correction = { "correct" => %w[o1 o3] }

        assert_equal :correct, Grading.verdict(q, correction, %w[o3 o1])
        assert_equal :wrong, Grading.verdict(q, correction, %w[o1])
        assert_equal :wrong, Grading.verdict(q, correction, "o1")
        assert_equal :blank, Grading.verdict(q, correction, [ "", " " ])
        assert_equal "A · C", Grading.expected(q, correction)
      end

      test "a text blank ignores case, accents and spaces and a wrong answer is wrong" do
        q = question("blanks_text", "type" => "fill_blank")
        correction = { "accepted" => [ [ "Yamoussoukro", "Yakro" ], [ "Été" ] ] }

        assert_equal :correct, Grading.verdict(q, correction, [ " yamoussoukro ", "ete" ])
        assert_equal :correct, Grading.verdict(q, correction, %w[Yakro été])
        assert_equal :wrong, Grading.verdict(q, correction, %w[Abidjan été])
        assert_equal :wrong, Grading.verdict(q, correction, %w[Yakro])
        assert_equal "Yamoussoukro / Yakro · Été", Grading.expected(q, correction)
      end

      test "a number is read without its unit and within the tolerance" do
        q = question("blanks_text", "type" => "numeric", "unit" => "cm")
        correction = { "values" => [ "4,5" ], "tolerance" => 0.5 }

        assert_equal :correct, Grading.verdict(q, correction, [ "4,8 cm" ])
        assert_equal :correct, Grading.verdict(q, correction, [ "4" ])
        assert_equal :wrong, Grading.verdict(q, correction, [ "6" ])
        assert_equal :wrong, Grading.verdict(q, correction, [ "beaucoup" ])
        assert_equal "4,5 cm", Grading.expected(q, correction)
        assert_equal "4,5", Grading.expected(q.merge("unit" => ""), correction)
      end

      test "a select blank compares the chosen proposition of each blank" do
        q = question("blanks_select", "blank_options" => [ [ { "id" => "o1", "text" => "rouge" }, { "id" => "o2", "text" => "bleu" } ], [ { "id" => "o1", "text" => "un" }, { "id" => "o2", "text" => "deux" } ] ])
        correction = { "correct" => %w[o2 o1] }

        assert_equal :correct, Grading.verdict(q, correction, %w[o2 o1])
        assert_equal :wrong, Grading.verdict(q, correction, %w[o1 o1])
        assert_equal :wrong, Grading.verdict(q, correction, "o2")
        assert_equal "bleu · un", Grading.expected(q, correction)
        assert_equal "", Grading.expected(q, { "correct" => %w[o9] })
      end

      test "an ordering needs every rank right" do
        q = question("order", "options" => [ { "id" => "o1", "text" => "troisième" }, { "id" => "o2", "text" => "premier" }, { "id" => "o3", "text" => "deuxième" } ])
        correction = { "order" => %w[o2 o3 o1] }

        assert_equal :correct, Grading.verdict(q, correction, { "o2" => "1", "o3" => "2", "o1" => "3" })
        assert_equal :wrong, Grading.verdict(q, correction, { "o2" => "2", "o3" => "1", "o1" => "3" })
        assert_equal :wrong, Grading.verdict(q, correction, [ "o2" ])
        assert_equal :blank, Grading.verdict(q, correction, { "o2" => "", "o3" => "", "o1" => "" })
        assert_equal "premier → deuxième → troisième", Grading.expected(q, correction)
      end

      test "a matching needs every pair right" do
        q = question("match", "options" => [ { "id" => "l1", "text" => "gauche" }, { "id" => "l2", "text" => "bas" } ], "choices" => [ { "id" => "r1", "text" => "droite" }, { "id" => "r2", "text" => "haut" } ])
        correction = { "pairs" => { "l1" => "r2", "l2" => "r1" } }

        assert_equal :correct, Grading.verdict(q, correction, { "l1" => "r2", "l2" => "r1" })
        assert_equal :wrong, Grading.verdict(q, correction, { "l1" => "r1", "l2" => "r2" })
        assert_equal "gauche → haut · bas → droite", Grading.expected(q, correction)
      end

      test "a written answer has no verdict and shows its criteria when there are some" do
        q = question("long_text")

        assert_nil Grading.verdict(q, {}, "texte")
        assert_equal "Citer deux exemples", Grading.expected(q, { "criteria" => "Citer deux exemples" })
        assert_nil Grading.expected(q, { "criteria" => nil })
      end

      test "the score adds the points of the right questions and ignores written ones" do
        one = question("choice_one", "key" => "q1", "options" => [])
        two = question("choice_one", "key" => "q2", "points" => 1.0, "options" => [])
        text = question("long_text", "key" => "q3")
        corrections = { "q1" => { "correct" => [ "o1" ] }, "q2" => { "correct" => [ "o1" ] } }
        score = Grading.score([ one, two, text ], corrections, { "q1" => "o1", "q2" => "o2", "q3" => "x" })

        assert_equal [ 2.0, 3.0 ], [ score.earned, score.total ]
        assert_nil Grading.score([ text ], {}, {})
      end

      test "a question whose correction is missing or incomplete has no verdict whatever the answer, and leaves the total" do
        cases = {
          "choice_one" => [ {}, { "correct" => nil }, { "correct" => [] }, { "correct" => [ nil ] } ],
          "choice_many" => [ {}, { "correct" => [] } ],
          "blanks_select" => [ {}, { "correct" => nil }, { "correct" => [ nil ] }, { "correct" => [ "o1", nil ] } ],
          "order" => [ {}, { "order" => [] } ],
          "match" => [ {}, { "pairs" => {} } ]
        }
        cases.each do |input, corrections|
          corrections.each do |correction|
            assert_nil Grading.verdict(question(input), correction, "o1"), [ input, correction ].inspect
            assert_nil Grading.verdict(question(input), correction, nil), [ input, correction ].inspect
          end
        end
        numeric = question("blanks_text", "type" => "numeric")
        [ {}, { "values" => [] }, { "values" => [ "" ] }, { "values" => [ "3", " " ] } ].each { assert_nil Grading.verdict(numeric, it, [ "3" ]), it.inspect }
        text = question("blanks_text", "type" => "fill_blank")
        [ {}, { "accepted" => [] }, { "accepted" => [ [] ] }, { "accepted" => [ [ "" ] ] }, { "accepted" => [ [ "a" ], [ "  " ] ] } ].each { assert_nil Grading.verdict(text, it, [ "a", "b" ]), it.inspect }
      end

      test "the score leaves out the questions that cannot be corrected, and is nil when none can" do
        ok = question("choice_one", "key" => "q1", "points" => 1.0)
        broken = question("choice_one", "key" => "q2", "points" => 5.0)
        corrections = { "q1" => { "correct" => [ "o1" ] } }
        score = Grading.score([ ok, broken ], corrections, { "q1" => "o1", "q2" => "o1" })

        assert_equal [ 1.0, 1.0 ], [ score.earned, score.total ]
        assert_nil Grading.score([ broken ], corrections, { "q2" => "o1" })
      end

      test "the expected text never fails on a missing correction" do
        %w[choice_one choice_many order match long_text].each { assert Grading.expected(question(it), {}).blank?, it }
        assert_equal "", Grading.expected(question("blanks_select"), {})
        assert_equal "", Grading.expected(question("blanks_text", "type" => "numeric"), {})
        assert_equal "", Grading.expected(question("blanks_text", "type" => "fill_blank"), {})
      end

      test "an unknown input kind is a programming error, not a wrong answer" do
        assert_raises(ArgumentError) { Grading.verdict(question("hologram"), { "x" => 1 }, "a") }
      end

      test "a question without points is a data error" do
        assert_raises(KeyError) { Grading.score([ { "key" => "q1", "input" => "choice_one" } ], { "q1" => { "correct" => [ "o1" ] } }, {}) }
      end
    end
  end
end
