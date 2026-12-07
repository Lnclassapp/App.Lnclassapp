# 🌐 DELIVERY · StudyRoomWindow — la salle de révision servie dans la fenêtre centrale de la liste (Turbo Frame)
# Rôle : reconnaît la requête du frame « study_room_window » et lui donne le layout qui enveloppe l'écran dans ce frame ; une adresse ouverte directement garde son layout
# UDR  : 0197 · chantier ux-salle-de-revision, lot W
module StudyRoomWindow
  extend ActiveSupport::Concern

  FRAME = "study_room_window".freeze
  LAYOUT = "study_room_window".freeze

  private

  def study_room_window? = request.headers["Turbo-Frame"] == FRAME
end
