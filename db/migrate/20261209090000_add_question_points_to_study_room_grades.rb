class AddQuestionPointsToStudyRoomGrades < ActiveRecord::Migration[8.1]
  def change
    # Les points d'un correcteur par question d'un sujet libre ({ "q1" => 6.5 }) ; `mark` en est la somme, sur 20.
    # Colonne neuve avec défaut constant : aucune réécriture de table, aucun verrou long.
    add_column :study_room_grades, :question_points, :jsonb, null: false, default: {}
    add_check_constraint :study_room_grades, "jsonb_typeof(question_points) = 'object'", name: "study_grades_points_object"
  end
end
