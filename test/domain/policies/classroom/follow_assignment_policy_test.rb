require "test_helper"

module Policies
  module Classroom
    # ADR-0072 §4.5 : la liste nominative des retardataires, à l'enseignant de la classe et à l'équipe seulement.
    class FollowAssignmentPolicyTest < ActiveSupport::TestCase
      def call(actor, status: "active", assignment_material_id: 11, teacher_material_ids: [ 11 ])
        classroom = Entities::Classroom::Classroom.new(teacher_ids: [ 1 ], status:, school_id: 7)
        FollowAssignmentPolicy.new.call(actor:, classroom:, assignment_material_id:, teacher_material_ids:)
      end

      def actor(role, user_id: 1, school_id: 7) = Entities::Identity::Actor.new(user_id:, role:, school_id:)

      # ADR-0094 (amendement du 2026-10-16) : depuis un autre de ses établissements, il ne suit pas cette classe.
      test "refuse son enseignant quand un autre de ses établissements est courant" do
        result = call(actor(:teacher, school_id: 8))

        assert_equal [ :forbidden, { base: [ :other_school ] } ], [ result.code, result.errors ]
      end

      test "l'enseignant de la classe et l'équipe suivent l'exercice, classe active ou archivée" do
        %w[active archived].each do |status|
          assert call(actor(:teacher), status:).success?, status
          assert call(actor(:team, user_id: 9), status:).success?, status
        end
      end

      test "refuse l’enseignant de la classe quand la matière du devoir n’est pas dans son établissement" do
        assert_equal :forbidden, call(actor(:teacher), teacher_material_ids: [ 12 ]).code
      end

      test "refuse l’enseignant de la classe sans matière déclarée ou sans matière lisible sur le devoir" do
        assert_equal :forbidden, call(actor(:teacher), teacher_material_ids: []).code
        assert_equal :forbidden, call(actor(:teacher), teacher_material_ids: nil).code
        assert_equal :forbidden, call(actor(:teacher), assignment_material_id: nil, teacher_material_ids: [ nil ]).code
      end

      test "l’équipe conserve le suivi sans matière déclarée" do
        assert call(actor(:team), assignment_material_id: nil, teacher_material_ids: []).success?
      end

      test "refuse un élève de la classe, un autre enseignant, la direction et le visiteur" do
        [ actor(:student), actor(:teacher, user_id: 2), actor(:school_admin), nil ].each do |someone|
          assert_equal :forbidden, call(someone).code, someone.inspect
        end
      end
    end
  end
end
