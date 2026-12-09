# 🌐 UI · SchoolAdmin::DirectionHomeHelper — mots de l'accueil de la direction
# Rôle : « 27 sur 38 » (« — » sans dénominateur), l'écart d'un enseignant en semaines ou en mois, jamais en jours
# UDR  : accueil-direction-adoption-des-enseignants (§3.2, §3.3) · le calcul des valeurs est fait en amont (domaine, query)
module SchoolAdmin
  module DirectionHomeHelper
    # ratio : Queries::School::DirectionHomeQuery::Ratio, ou tout objet à done et total. → String
    def direction_ratio(ratio) = ratio.total.zero? ? t("school_admin.classrooms.figures.none") : direction_sur(ratio.done, ratio.total)

    # → String : « 27 sur 38 », dit en toutes lettres aussi aux lecteurs d'écran.
    def direction_sur(done, total) = t("school_admin.classrooms.figures.ratio", done:, total:)

    # gap : Entities::School::TeacherAdoption::Gap (semaines ou mois). → String : « 3 semaines », « 2 mois »
    def school_admin_gap_text(gap)
      gap.unit == :months ? t("school_admin.classrooms.adoption.gap.months", count: gap.count) : t("school_admin.classrooms.adoption.gap.weeks", count: gap.count)
    end

    # change : écart en élèves avec les 7 jours d'avant, ou nil. → String | nil : « ↑ 13 de plus », « ↓ 2 de moins », « = autant… »
    def direction_change_text(change)
      return if change.nil?
      return t("school_admin.classrooms.figures.change.same") if change.zero?

      t("school_admin.classrooms.figures.change.#{change.positive? ? 'up' : 'down'}", count: change.abs)
    end
  end
end
