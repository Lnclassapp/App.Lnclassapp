# 🧠 DOMAINE · Entities::Classroom::StudyRoomScoring
# Rôle : la note sur 20 d'une séance de révision : barème réparti à parts égales entre les questions, note = somme des parts des questions justes, classement des participants
# ADR  : 0153
module Entities
  module Classroom
    module StudyRoomScoring
      OUT_OF = 20.0
      RankEntry = Data.define(:rank, :name, :mark, :own)

      # Les 20 points à parts égales, au demi-point, le reste sur la dernière question (cinq questions au plus : le reste reste positif).
      def self.manual_scale(keys)
        return {} if keys.empty?

        share = (OUT_OF / keys.size * 2).round / 2.0
        keys.each_with_index.to_h { |key, index| [ key, index == keys.size - 1 ? OUT_OF - share * (keys.size - 1) : share ] }
      end

      # Sujet corrigé seul : les 20 points sont répartis entre les seules questions qui se corrigent (les autres en sortent).
      def self.auto_scale(questions, corrections)
        manual_scale(questions.select { StudyRoomGrading.gradable?(it, corrections.fetch(it["key"], {})) }.pluck("key"))
      end

      # verdicts : { "q1" => :correct, "q2" => :wrong } → la somme des parts des questions justes ; nil sans aucune question jugée.
      def self.mark(scale, verdicts)
        return if verdicts.empty?

        verdicts.sum { |key, verdict| verdict == :correct ? scale.fetch(key) : 0.0 }
      end

      # rows : [{ name:, mark:, own: }] → note décroissante, égalités au même rang (1, 2, 2, 4), sans note en bas et sans rang.
      def self.rank(rows)
        marked, unmarked = rows.partition { it[:mark] }
        ordered = marked.sort_by { [ -it[:mark], it[:name].to_s ] }
        ranked = ordered.map { |row| RankEntry.new(rank: 1 + ordered.count { it[:mark] > row[:mark] }, name: row[:name], mark: row[:mark], own: row[:own]) }
        ranked + unmarked.sort_by { it[:name].to_s }.map { RankEntry.new(rank: nil, name: it[:name], mark: nil, own: it[:own]) }
      end
    end
  end
end
