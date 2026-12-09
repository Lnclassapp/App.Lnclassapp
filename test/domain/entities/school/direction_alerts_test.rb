require "test_helper"

# UDR accueil direction §3.5 : les alertes de classe de « À surveiller », dans un ordre fixe, chacune présente seulement si son
# compte est positif ; une alerte de classe nomme ses trois premières classes, dans l'ordre reçu, puis compte les autres.
# D3 : plus d'alerte « peu d'activité » (rouge) ; une classe sans devoir depuis 7 jours est « inactive », en ambre.
module Entities
  module School
    class DirectionAlertsTest < ActiveSupport::TestCase
      Facts = DirectionAlerts::ClassroomFacts
      Alert = DirectionAlerts::Alert

      def facts(name, students: 20, teachers: 2, assignments: 1, level: "3eme") = Facts.new(public_id: "c-#{name}", name:, level_slug: level,
                                                                                         students_count: students, teachers_count: teachers,
                                                                                         assignments_in_window: assignments)

      def alerts(school_active: true, classrooms: []) = DirectionAlerts.call(school_active:, classrooms:)

      test "an active school whose classrooms are taught, filled and given work this week has no alert" do
        assert_empty alerts(classrooms: [ facts("6ème 1"), facts("3ème 2", assignments: 4) ])
        assert_empty alerts
      end

      test "the four alerts come in order: inactive, without teacher, without students, idle classrooms" do
        found = alerts(school_active: false,
                       classrooms: [ facts("6ème 1", teachers: 0), facts("5ème 1", students: 0, assignments: 0), facts("3ème 2", assignments: 0) ])

        assert_equal %i[inactive without_teacher without_students idle_classrooms], found.map(&:kind)
        assert_equal [ [], [ "6ème 1" ], [ "5ème 1" ], [ "3ème 2" ] ], found.map(&:names)
      end

      test "an inactive school alone gives the inactive alert alone, with no classroom to lead to" do
        assert_equal [ Alert.new(kind: :inactive, names: [], others: 0, count: 1, lead: nil) ], alerts(school_active: false)
      end

      test "an alert names three classrooms at most, in the order received, and counts the others" do
        names = [ "6ème 1", "6ème 2", "5ème 1", "4ème 3", "3ème 2" ]

        { 2 => [ names.first(2), 0 ], 3 => [ names.first(3), 0 ], 4 => [ names.first(3), 1 ], 5 => [ names.first(3), 2 ] }
          .each do |size, (named, others)|
          alert = alerts(classrooms: names.first(size).map { facts(it, teachers: 0) }).sole

          assert_equal [ :without_teacher, named, others, size ], alert.to_h.values_at(:kind, :names, :others, :count), "#{size} classrooms"
        end
      end

      test "the alert leads to its first classroom" do
        alert = alerts(classrooms: [ facts("6ème 1", teachers: 0, level: "6eme"), facts("5ème 1", teachers: 0, level: "5eme") ]).sole

        assert_equal [ "c-6ème 1", "6eme" ], [ alert.lead.public_id, alert.lead.level_slug ]
      end

      test "a classroom with students and no assignment in the window is idle; without students, it is not idle but empty" do
        found = alerts(classrooms: [ facts("A", assignments: 0), facts("B", assignments: 1), facts("C", students: 0, assignments: 0) ])

        assert_equal [ [ :without_students, [ "C" ] ], [ :idle_classrooms, [ "A" ] ] ], found.map { [ it.kind, it.names ] }
      end

      test "a classroom can be in several alerts" do
        found = alerts(classrooms: [ facts("6ème 1", teachers: 0, students: 0, assignments: 0) ])

        assert_equal %i[without_teacher without_students], found.map(&:kind)
      end
    end
  end
end
