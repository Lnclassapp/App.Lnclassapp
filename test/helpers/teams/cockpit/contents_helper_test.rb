require "test_helper"

# UDR « cockpit de l'équipe » § Contenus : pourcentages et variation en points dits en texte, raison de chaque ligne à corriger,
# tableau de couverture niveau × matière avec « — » pour une matière absente du niveau.
module Teams
  module Cockpit
    class ContentsHelperTest < ActionView::TestCase
      NBSP = Teams::CockpitHelper::NBSP
      MINUS = Teams::CockpitHelper::MINUS

      test "a percentage is rounded with a non-breaking space, an absent one is a dash" do
        assert_equal "14#{NBSP}%", contents_percent(14.4)
        assert_equal "—", contents_percent(nil)
      end

      test "the variation in points says the sign and the arrow, and is a dash without a comparison" do
        assert_equal "↑ +2 pts vs 30 j précédents", contents_points_delta(16.0, 14.0)
        assert_equal "↑ +1 pt vs 30 j précédents", contents_points_delta(15.0, 14.0)
        assert_equal "↓ #{MINUS}3 pts vs 30 j précédents", contents_points_delta(11.0, 14.0)
        assert_equal "0 pt vs 30 j précédents", contents_points_delta(14.2, 14.0)
        assert_equal "—", contents_points_delta(nil, 14.0)
        assert_equal "—", contents_points_delta(14.0, nil)
      end

      test "the period reads from day to day" do
        assert_equal "30 derniers jours, du 7 nov. au 6 déc.", contents_period_label(Date.new(2026, 11, 7), Date.new(2026, 12, 6))
      end

      test "the badge shows the correct rate when it is low, otherwise the abandonment" do
        low = contents_badge({ correct_rate: 12.0, abandonment_rate: 50.0 })
        long = contents_badge({ correct_rate: 70.0, abandonment_rate: 38.0 })

        assert_equal "12#{NBSP}%", low[:text]
        assert_equal "Bonnes réponses : 12#{NBSP}%", low[:label]
        assert_includes low[:class], "bg-tint-pink"
        assert_equal "38#{NBSP}%", long[:text]
        assert_equal "Abandon : 38#{NBSP}%", long[:label]
        assert_includes long[:class], "bg-tint-yellow"
      end

      test "the details name each rate in default, then the lost sessions" do
        both = { sessions: 214, correct_rate: 12.0, abandonment_rate: 40.0, lost_sessions: 90 }
        only_abandonment = { sessions: 24, correct_rate: 70.0, abandonment_rate: 38.0, lost_sessions: 1 }

        assert_equal "12#{NBSP}% de bonnes réponses sur 214 séances · 40#{NBSP}% d'abandon sur 214 séances · 90 séances perdues",
                     contents_details(both)
        assert_equal "38#{NBSP}% d'abandon sur 24 séances · 1 séance perdue", contents_details(only_abandonment)
        assert_equal "12#{NBSP}% de bonnes réponses sur 30 séances · 9 séances perdues",
                     contents_details({ sessions: 30, correct_rate: 12.0, abandonment_rate: 30.0, lost_sessions: 9 })
      end

      test "the coverage table orders levels and materials by program, keeps only those with a lesson, dashes an absent pair" do
        labels = { levels: [ { slug: "6eme", name: "6ème" }, { slug: "3eme", name: "3ème" }, { slug: "tle", name: "Tle" } ],
                   materials: [ { slug: "maths", name: "Maths" }, { slug: "svt", name: "SVT" }, { slug: "philo", name: "Philo" } ] }
        coverage = [ { level: "6eme", material: "maths", done: 5, published: 9 }, { level: "3eme", material: "maths", done: 10, published: 12 },
                     { level: "3eme", material: "svt", done: 0, published: 3 } ]

        table = contents_coverage_table(coverage, labels)

        assert_equal %w[Maths SVT], table[:materials]
        assert_equal [ { level: "6ème", cells: [ "5 / 9", "—" ] }, { level: "3ème", cells: [ "10 / 12", "0 / 3" ] } ], table[:rows]
      end
    end
  end
end
