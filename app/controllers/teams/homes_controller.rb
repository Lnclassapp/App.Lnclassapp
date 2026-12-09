# 🌐 DELIVERY · Teams::HomesController
# Rôle : accueil équipe (TR-09, CA-25) : « À traiter », pouls de la semaine, trois chiffres, « Créer », recherches, relances et directions retirées
# ADR  : 0026, 0028, 0036 (amendement 2), 0038, 0074, 0077, XXXX (contexte crm), XXXX (événements d'usage v2) · UDR : 0006, 0018, 0067, 0070, XXXX (pipeline et relances), XXXX (cockpit de l'équipe)
module Teams
  class HomesController < BaseController
    ARCHIVED_STAFF_SHOWN = 5
    # « À traiter » : au plus INBOX_CAP lignes lues ; les INBOX_SHOWN premières s'affichent, les autres se replient sous « Voir plus (n) ».
    INBOX_CAP = 20
    INBOX_SHOWN = 3

    def show
      load_inbox
      load_pulse
      # « Inviter un membre » ne s'affiche qu'à qui la policy de l'invitation laisse passer : un admin (ADR-0038).
      @can_invite = Policies::Identity::InviteTeamPolicy.new.call(actor: current_actor).success?
      # UDR-0067 §3.1 : « Blog » pour qui gère le blog (admin, content) ; la vue reçoit le booléen, jamais le rôle.
      @can_manage_blog = Policies::Communication::ManageArticlesPolicy.new.call(actor: current_actor).success?
      # UDR-XXXX (pipeline et relances) : la carte « À relancer » n'existe que pour `admin` et `field`.
      @can_manage_crm = Policies::Crm::ManageCrmPolicy.new.call(actor: current_actor).success?
      # UDR-0070 §3.5 : les directions retirées, pour qui peut les restaurer (admin, field).
      @archived_staff = Queries::School::SchoolStaffQuery.new.archived if Policies::School::RestoreSchoolStaffPolicy.new.call(actor: current_actor).success?
    end

    private

    # Une ligne de plus que le plafond, pour savoir s'il y en a au-delà.
    def load_inbox
      items = inbox.pending_items(limit: INBOX_CAP + 1)
      @inbox_capped = items.size > INBOX_CAP
      @inbox_items = items.first(INBOX_CAP)
      @inbox_shown = @inbox_items.first(INBOX_SHOWN)
      @inbox_folded = @inbox_items.drop(INBOX_SHOWN)
    end

    # La semaine en cours jusqu'à aujourd'hui contre les mêmes jours de S-1 ; enseignants actifs de la semaine en cours (cumul de la nuit) ;
    # établissements à risque de la dernière semaine close, comme l'onglet « Établissements » du Cockpit.
    def load_pulse
      @today = Date.current
      @pulse = Entities::Analytics::WeekPulse.new(today: @today)
      @learners = inbox.learners_between(from: @pulse.current.begin, to: @pulse.current.end)
      @previous_learners = inbox.learners_between(from: @pulse.previous.begin, to: @pulse.previous.end)
      @change = @pulse.change(@learners, @previous_learners)
      @signups = inbox.signups_on(date: @today)
      teachers = Repositories::Analytics::WeeklyActivesReadRepository.new.teachers(week: Entities::Analytics::SchoolWeek.containing(@today))
      @active_teachers = teachers.positive? ? teachers : nil
      @at_risk = inbox.at_risk_schools_count(week: Entities::Analytics::SchoolWeek.last_closed(@today))
    end

    # Un membre qui ne peut pas traiter les demandes de suppression (seul `admin`, ADR-0038) ne les voit pas dans « À traiter ».
    def inbox
      kinds = Entities::Analytics::InboxItem::KINDS
      kinds -= %i[deletion_request] if Policies::Identity::DeleteUserPolicy.new.call(actor: current_actor).failure?
      @inbox_repository ||= Repositories::Analytics::TeamInboxReadRepository.new(kinds:)
    end
  end
end
