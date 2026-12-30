# Des états que les autres parties n'ont pas. Toujours en dernier, et par ajout à la fin : les ids des autres parties ne bougent pas.
class ReferenceSeed
  def extras
    full_classroom
    at("2026-12-01 09:00") do
      Orm::ClassroomStudent.create!(classroom: ref(:trois2), student: ref(:ancienne), primary: false, joined_at: 1.month.ago, joined_via: "code", left_at: Time.current,
                                    removed_at: Time.current, removed_by: ref(:koffi))
    end
    # La cellule, « Toute la leçon » : la seule copie en cours d'Aminata, et la question à indice de la leçon.
    start(:aminata, exercises_of(ref(:cellule)).select { |exercise| exercise.status == "published" }[2], "2026-12-16 09:00", restart: true)
    practice_campaign
    exchanges
  end

  # Une classe pleine : une place, une élève. Elle garde son code et son lien.
  def full_classroom
    at("2026-10-21 09:00") do
      room = keep(:pleine, create_classroom(school: ref(:palmiers), level: level("3ème"), name: "3ème 8", max_students: 1, public_id: pid("C3ePleine")))
      create_student(classroom: room, joined_via: "code", contact: "0100000040", last_name: "Brou", first_name: "Nadia", gender: "female", public_id: pid("ElevePleine"))
    end
  end

  # Une campagne dont la notion a un exercice sur sa fiche, et deux pages de numéros laissés.
  def practice_campaign
    at("2026-12-02 10:00") do
      campaign = create_revision_campaign(essential: ref(:poids).essentials.order(:position)[2], short_path: "poids", author: ref(:contenu))
      campaign.update_columns(public_id: pid("CampPoids"))
      Orm::RevisionCampaignDestination.where(revision_campaign_id: campaign.id).order(:id).each { |row| row.update_columns(public_id: pid("Dest#{row.id}")) }
      26.times { |index| Orm::RevisionCampaignContact.create!(revision_campaign_id: campaign.id, phone: format("01000001%02d", index)) }
    end
  end

  # Le journal d'un établissement sur deux pages.
  def exchanges
    22.times do |index|
      at("2026-11-#{format('%02d', index + 1)} 14:00") do
        Orm::CrmInteraction.create!(school: ref(:flamboyants), author: ref(:terrain), kind: index.even? ? "call" : "visit", occurred_at: Time.current,
                                    outcome: index.even? ? "neutral" : "positive", note: "Échange n° #{index + 1}.", public_id: pid("EchSuite#{index + 1}z"))
      end
    end
  end
end
