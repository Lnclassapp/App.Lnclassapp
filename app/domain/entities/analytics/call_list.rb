# 🧠 DOMAINE · Entities::Analytics::CallList
# Rôle : tire les « 10 personnes à appeler cette semaine » : 4 gros utilisateurs, 3 nouveaux, 3 décrocheurs ; stable toute la semaine (graine = lundi)
# ADR  : XXXX (temps passé et suivi des entretiens) · UDR : XXXX (onglet « Utilisateurs » du Cockpit) §3.6
module Entities
  module Analytics
    module CallList
      Entry = Data.define(:usage, :reason)
      SIZE = 10
      QUOTAS = { heavy: 4, new: 3, dropped: 3 }.freeze

      module_function

      # candidates : { heavy: [UserUsage], new: [...], dropped: [...] } ; → [Entry], 10 au plus, une personne au plus une fois.
      # Une raison qui manque de candidats est complétée par les autres, dans l'ordre gros, nouveaux, décrocheurs.
      def draw(candidates:, week_monday:)
        random = Random.new(week_monday.jd)
        shuffled = QUOTAS.keys.to_h { [ it, candidates.fetch(it, []).shuffle(random:) ] }
        picked = []
        QUOTAS.each { |reason, quota| take(picked, shuffled.fetch(reason), reason, quota) }
        QUOTAS.each_key { |reason| take(picked, shuffled.fetch(reason), reason, SIZE - picked.size) }
        picked.shuffle(random:)
      end

      def take(picked, pool, reason, count)
        pool.each do |usage|
          break if count <= 0
          next if picked.any? { it.usage.public_id == usage.public_id }

          picked << Entry.new(usage:, reason:)
          count -= 1
        end
      end
      private_class_method :take
    end
  end
end
