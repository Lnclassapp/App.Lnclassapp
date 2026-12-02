# Chantier dashboard-aarrr, Lot K (ADR journal d'événements §4.6) : un agrégat par élève, réécrit par le rollup de 1 h 10.
# Table neuve : aucune colonne retirée ni copiée, l'ancien code l'ignore.
# Pas de clé étrangère sur user_id : exception voulue, comme analytics_events (l'agrégat survit au compte).
# La table ne contient aucune donnée personnelle (pas de nom, ni contact) ; elle suivra la future règle
# d'effacement du journal analytics_events (aujourd'hui rien n'est purgé).
class CreateAnalyticsStudentFacts < ActiveRecord::Migration[8.1]
  def change
    create_table :analytics_student_facts do |t|
      t.bigint :user_id, null: false
      t.bigint :school_id
      t.bigint :classroom_id
      t.date :signed_up_on, null: false
      t.datetime :signed_up_at, null: false
      t.date :first_lesson_on
      t.date :first_exercise_on
      t.boolean :activated, null: false, default: false
      t.boolean :active_week_2, null: false, default: false
      t.boolean :active_day_7, null: false, default: false
      t.date :card_activated_on
      t.date :last_active_on
      t.integer :active_offsets, array: true, null: false, default: []
      t.integer :active_weeks, array: true, null: false, default: []
    end

    add_index :analytics_student_facts, :user_id, unique: true
    add_index :analytics_student_facts, :signed_up_on
    add_index :analytics_student_facts, %i[school_id signed_up_on]
  end
end
