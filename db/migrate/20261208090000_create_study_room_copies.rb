class CreateStudyRoomCopies < ActiveRecord::Migration[8.1]
  def change
    add_column :study_room_sessions, :closed_at, :datetime

    # Le sujet figé au démarrage : les questions affichées et, à part, leur correction (jamais lue par une vue de composition).
    create_table :study_room_subjects do |t|
      t.references :study_room_session, null: false, foreign_key: { on_delete: :restrict }, index: { unique: true }
      t.jsonb :questions, null: false, default: []
      t.jsonb :corrections, null: false, default: {}
      t.datetime :frozen_at, null: false
      t.timestamps
    end

    # Le rendu d'un participant : la dernière version reçue avant l'échéance, figée à la clôture.
    create_table :study_room_copies do |t|
      t.references :study_room_session, null: false, foreign_key: { on_delete: :restrict }, index: false
      t.references :student, null: false, foreign_key: { to_table: :users, on_delete: :restrict }
      t.jsonb :answers, null: false, default: {}
      t.integer :revision, null: false, default: 0
      t.datetime :saved_at, null: false
      t.datetime :frozen_at
      t.timestamps
      t.index %i[study_room_session_id student_id], unique: true, name: "study_copies_session_student"
      t.check_constraint "revision >= 0", name: "study_copies_revision"
    end
  end
end
