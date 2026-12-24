require "test_helper"

module Entities
  module Assessment
    class GradingTest < ActiveSupport::TestCase
      # ADR-0106 : la note affichée sur 20 décide. Bronze dès 10/20 (48 %), Argent dès 14/20 (68 %), Or dès 16/20 (78 %).
      test "badge aux bornes des paliers, lus sur la note sur 20" do
        # Décision du porteur (2026-11-08) : tout exercice traité donne au moins Bronze, même à 0 %.
        assert_equal :bronze, Grading.badge_for(47)
        assert_equal :bronze, Grading.badge_for(0)
        { 48 => :bronze, 67 => :bronze, 68 => :silver, 77 => :silver, 78 => :gold, 97 => :gold, 99 => :gold,
          100 => :diamond }.each { |score, badge| assert_equal badge, Grading.badge_for(score), score.to_s }
      end

      test "reaches? compare les notes sur 20 : chaque seuil est atteint à sa borne, pas un point avant" do
        { Grading::PASS_THRESHOLD => [ 47, 48 ], Grading::MASTERY_THRESHOLD => [ 67, 68 ],
          Grading::GOLD_THRESHOLD => [ 77, 78 ] }.each do |threshold, (below, at)|
          assert_not Grading.reaches?(below, threshold), "#{below} sous #{threshold}"
          assert Grading.reaches?(at, threshold), "#{at} sur #{threshold}"
          assert_equal Grading.grade_on_20(at), Grading.grade_on_20(threshold)
        end
        assert Grading.reaches?(100, Grading::PERFECT_THRESHOLD)
        assert_not Grading.reaches?(0, Grading::PASS_THRESHOLD)
      end

      test "le Diamant est le sans-faute, pas une note : 98 % s'affiche 20/20 sans Diamant" do
        assert_equal [ 20, 20, 20 ], [ 98, 99, 100 ].map { Grading.grade_on_20(it) }
        assert_equal [ false, false, true ], [ 98, 99, 100 ].map { Grading.perfect?(it) }
        assert_equal [ :gold, :gold, :diamond ], [ 98, 99, 100 ].map { Grading.badge_for(it) }
      end

      test "9 bonnes réponses sur 10 donnent 90 et Or, jamais Diamant" do
        score = Grading.score_percent(correct: 9, total: 10)

        assert_equal 90, score
        assert_equal :gold, Grading.badge_for(score)
      end

      # UDR enseignant §3.2 (CA-G3) : le badge d'un élève dans une classe, sur ses exercices faits (notes retenues, sur 100).
      test "class_badge_for: Diamant seulement si au moins un exercice est fait et tous sans faute" do
        assert_equal :diamond, Grading.class_badge_for(scores: [ 100 ], all_perfect: true, has_medal: true)
        assert_equal :diamond, Grading.class_badge_for(scores: [ 100, 100, 100 ], all_perfect: true, has_medal: true)
        assert_equal :gold, Grading.class_badge_for(scores: [ 100, 98 ], all_perfect: false, has_medal: true)
      end

      test "class_badge_for: Or, Argent, Bronze selon la moyenne, lue sur la note sur 20" do
        { [ 78 ] => :gold, [ 90, 70 ] => :gold, [ 77 ] => :silver, [ 68 ] => :silver, [ 67 ] => :bronze, [ 48 ] => :bronze,
          [ 60, 40 ] => :bronze }.each do |scores, badge|
          assert_equal badge, Grading.class_badge_for(scores:, all_perfect: false, has_medal: true), scores.inspect
        end
      end

      # PRD §3 : aucun exercice médaillé (copies vides seulement) → « Pas encore », quelles que soient les notes.
      test "class_badge_for: nil (« Pas encore ») sans médaille, même avec des notes ; avec une médaille, Bronze au moins" do
        assert_nil Grading.class_badge_for(scores: [], all_perfect: false, has_medal: false)
        assert_nil Grading.class_badge_for(scores: [ 0 ], all_perfect: false, has_medal: false)
        assert_nil Grading.class_badge_for(scores: [ 70 ], all_perfect: false, has_medal: false)
        assert_nil Grading.class_badge_for(scores: [ 100 ], all_perfect: true, has_medal: false)
        assert_equal :bronze, Grading.class_badge_for(scores: [], all_perfect: false, has_medal: true)
        assert_equal :bronze, Grading.class_badge_for(scores: [ 30 ], all_perfect: false, has_medal: true)
        assert_equal :bronze, Grading.class_badge_for(scores: [ 0, 40 ], all_perfect: false, has_medal: true)
        assert_equal :bronze, Grading.class_badge_for(scores: [ 47 ], all_perfect: false, has_medal: true)
        assert_equal :silver, Grading.class_badge_for(scores: [ 70 ], all_perfect: false, has_medal: true)
        assert_equal :diamond, Grading.class_badge_for(scores: [ 100 ], all_perfect: true, has_medal: true)
      end

      test "session_medal : le palier du score si la copie gagne une médaille, rien sinon" do
        assert_nil Grading.session_medal(0, earned: false)
        assert_nil Grading.session_medal(100, earned: false)
        assert_equal :bronze, Grading.session_medal(0, earned: true)
        assert_equal :bronze, Grading.session_medal(47, earned: true)
        assert_equal :gold, Grading.session_medal(80, earned: true)
      end

      # UDR-0205 : sous 10/20, au moins la moitié des questions répondues ; dès 10/20 affiché, une réponse suffit.
      test "medal_earned? : une copie presque vide ne gagne rien, sauf si elle atteint 10/20" do
        earned = ->(score, answered, count) { Grading.medal_earned?(score, answered:, question_count: count) }

        assert_equal [ false, false, true, true ], [ 0, 4, 5, 10 ].map { earned.(0, it, 10) }
        assert_equal [ false, true ], [ 2, 3 ].map { earned.(0, it, 5) }, "un nombre impair : plus de la moitié"
        assert_equal [ false, true ], [ 47, 48 ].map { earned.(it, 1, 10) }, "47 % s'affiche 9/20, 48 % 10/20"
        assert_not earned.(100, 0, 10), "une copie vide ne gagne jamais rien"
      end

      test "le score est une division entière, arrondie vers le bas" do
        assert_equal 66, Grading.score_percent(correct: 2, total: 3)
        assert_equal 0, Grading.score_percent(correct: 0, total: 0)
      end

      def points(*pairs) = pairs.map { |value, correct| [ BigDecimal(value.to_s), correct ] }

      # CA-14 : 1 + 2 + 3 points, justes aux questions de 1 et 3 points : 4 sur 6, soit 66 %, soit 13/20.
      test "points_percent : les points des questions justes sur ceux des questions corrigées, arrondi vers le bas" do
        score = Grading.points_percent(points([ 1, true ], [ 2, false ], [ 3, true ]))

        assert_equal [ 66, 13 ], [ score, Grading.grade_on_20(score) ]
        assert_equal 100, Grading.points_percent(points([ 1.5, true ], [ 0.5, true ]))
        assert_equal 0, Grading.points_percent(points([ 2, false ], [ 0.5, false ]))
        assert_equal 25, Grading.points_percent(points([ 0.5, true ], [ 1.5, false ]))
      end

      # CA-15 : 8 points justes sur 11 corrigés automatiquement ; la réponse rédigée de 4 points n'entre pas dans la liste.
      test "points_percent : 8 points sur 11 donnent 72 et 14/20" do
        score = Grading.points_percent(points([ 3, true ], [ 5, true ], [ 3, false ]))

        assert_equal [ 72, 14 ], [ score, Grading.grade_on_20(score) ]
      end

      test "points_percent : sans question corrigée automatiquement, le score est 0, jamais une division par zéro" do
        assert_equal 0, Grading.points_percent([])
      end

      # CA-16 : un exercice existant, toutes ses questions à 1 point, garde exactement sa note.
      test "points_percent à 1 point la question égale l'ancien score, pour 1 à 30 questions" do
        (1..30).each do |total|
          (0..total).each do |correct|
            graded = Array.new(total) { |index| [ BigDecimal("1"), index < correct ] }

            assert_equal Grading.score_percent(correct:, total:), Grading.points_percent(graded), "#{correct}/#{total}"
          end
        end
        assert_equal 70, Grading.points_percent(Array.new(10) { |index| [ BigDecimal("1"), index < 7 ] })
        assert_equal 14, Grading.grade_on_20(70)
      end

      test "note sur 20 et maîtrise, lues sur la note affichée" do
        assert_equal 14, Grading.grade_on_20(70)
        assert_equal 13, Grading.grade_on_20(66)
        assert_equal 20, Grading.grade_on_20(100)
        { 47 => :struggling, 48 => :fragile, 67 => :fragile, 68 => :acquired, 70 => :acquired }.each do |score, mastery|
          assert_equal mastery, Grading.mastery_for(score), score.to_s
        end
      end

      test "un badge ne monte que vers un palier strictement supérieur" do
        assert Grading.upgrade?(nil, :bronze)
        assert Grading.upgrade?("bronze", :gold)
        assert_not Grading.upgrade?(:gold, :gold)
        assert_not Grading.upgrade?(:gold, :silver)
        assert_not Grading.upgrade?(:gold, nil)
      end

      # ADR cases §4 et §6 : une question rapporte points × cases justes / cases ; le pourcentage est arrondi une seule fois, vers le bas.
      def multi_question(blanks)
        answers = (0...blanks).map { |blank| Answer.new(id: blank + 1, position: blank + 1, content: "1", correct: true, blank:) }
        Question.new(id: 1, position: 1, content: "___", explanation: nil, question_type: "numeric", answers:)
      end

      def attempt(correct:, results: [])
        QuestionAttempt.new(session_id: 1, question_id: 1, selected_answer_ids: [], correct:, answered_at: Time.current, blank_results: results)
      end

      test "share : une case vaut 1 si juste, 0 sinon, 0 sans tentative" do
        single = multi_question(1)

        assert_equal Rational(1), Grading.share(single, attempt(correct: true))
        assert_equal Rational(0), Grading.share(single, attempt(correct: false))
        assert_equal Rational(0), Grading.share(single, nil)
      end

      test "share : plusieurs cases, les cases justes sur les cases" do
        three = multi_question(3)

        assert_equal Rational(2, 3), Grading.share(three, attempt(correct: false, results: [ true, false, true ]))
        assert_equal Rational(1), Grading.share(three, attempt(correct: true, results: [ true, true, true ]))
        assert_equal Rational(0), Grading.share(three, attempt(correct: false, results: []))
        assert_equal Rational(0), Grading.share(three, nil)
      end

      # CA-11 : 2 cases sur 2 points, une juste, donnent 1 point sur 2.
      test "points_percent : 2 cases sur 2 points, une juste, valent 50 %" do
        assert_equal 50, Grading.points_percent([ [ BigDecimal("2"), Rational(1, 2) ] ])
      end

      test "points_percent : l'arrondi se fait une seule fois, à la fin, vers le bas" do
        assert_equal 66, Grading.points_percent([ [ BigDecimal("1"), Rational(2, 3) ] ])
        assert_equal 33, Grading.points_percent([ [ BigDecimal("1"), Rational(1, 3) ] ])
        # Trois questions à trois cases, une case juste chacune : 3/9 = 33 %, et non 3 × arrondi(33,33) = 99 %.
        assert_equal 33, Grading.points_percent(Array.new(3) { [ BigDecimal("1"), Rational(1, 3) ] })
        assert_equal 100, Grading.points_percent([ [ BigDecimal("0.5"), Rational(1) ], [ BigDecimal("1.5"), Rational(1) ] ])
      end

      test "points_percent : une question à une case donne les mêmes valeurs qu'avant, que la part soit un booléen ou 0/1" do
        assert_equal Grading.points_percent([ [ BigDecimal("1"), true ], [ BigDecimal("2"), false ], [ BigDecimal("3"), true ] ]),
                     Grading.points_percent([ [ BigDecimal("1"), Rational(1) ], [ BigDecimal("2"), Rational(0) ], [ BigDecimal("3"), Rational(1) ] ])
        assert_equal 66, Grading.points_percent([ [ BigDecimal("1"), true ], [ BigDecimal("2"), false ], [ BigDecimal("3"), true ] ])
        assert_kind_of Integer, Grading.points_percent([ [ BigDecimal("1"), Rational(1, 3) ] ])
      end
    end
  end
end
