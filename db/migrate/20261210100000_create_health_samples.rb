# ADR-0155 §4.1 (pilotage produit, vague 4, Lot L1) : les mesures de santé technique, une ligne par heure, type et clé.
# Aucune colonne d'utilisateur, d'établissement, d'URL, d'IP ni de message : la clé est `contrôleur#action`, une classe de job ou d'erreur.
# Chaque colonne `le_*` compte les durées de sa classe (]borne précédente, borne], en ms), `gt_10000` celles au-delà de 10 s.
# Les contraintes sont posées sans validation ici et validées par la migration suivante (deux temps, comme le journal d'usage).
class CreateHealthSamples < ActiveRecord::Migration[8.1]
  HISTOGRAM = %i[le_100 le_200 le_300 le_500 le_750 le_1000 le_1500 le_2000 le_3000 le_10000 gt_10000].freeze

  def change
    create_table :health_samples do |t|
      t.datetime :hour, null: false
      t.string :kind, limit: 8, null: false
      t.string :key, limit: 120, null: false
      t.integer :count, null: false
      t.integer :failures, null: false, default: 0
      t.bigint :duration_ms_sum, null: false, default: 0
      t.integer :duration_ms_max, null: false, default: 0
      HISTOGRAM.each { |column| t.integer column, null: false, default: 0 }
      t.index %i[hour kind key], unique: true, name: "index_health_samples_on_hour_and_kind_and_key"
      t.index %i[kind hour], name: "index_health_samples_on_kind_and_hour"
    end
    add_check_constraint :health_samples, "kind IN ('request', 'job', 'error')", name: "health_samples_kind_values", validate: false
    add_check_constraint :health_samples, "key !~ '[?=]'", name: "health_samples_key_is_not_a_url", validate: false
  end
end
