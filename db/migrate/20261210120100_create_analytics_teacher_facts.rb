# Cockpit « Activité », Lot 0 (ADR « agrégat d'activité quotidienne » §4.2) : un fait par enseignant, sur le modèle d'analytics_student_facts.
# Table neuve, réécrite par le cumul nocturne ; sans clé étrangère sur user_id (exception voulue, comme le journal) ;
# effacée avec le compte par UsageDataEraser ; aucune donnée personnelle (ni nom, ni contact).
class CreateAnalyticsTeacherFacts < ActiveRecord::Migration[8.1]
  def change
    create_table :analytics_teacher_facts do |t|
      t.bigint :user_id, null: false
      t.bigint :school_id
      t.date :signed_up_on, null: false
      t.integer :active_offsets, array: true, null: false, default: []
    end

    add_index :analytics_teacher_facts, :user_id, unique: true
    add_index :analytics_teacher_facts, :signed_up_on
    add_index :analytics_teacher_facts, %i[school_id signed_up_on]
  end
end
