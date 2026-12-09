# 🌐 UI · Classroom::TeacherHomeHelper — petits formats de l'accueil enseignant
# Rôle : le sigle unique de la pastille d'une classe (« TD », « 1A1 », « 3e1 ») ; la règle et l'icône des pastilles de niveau ; « échu lundi » ; les copies rendues de la semaine par classe ; le catalogue d'un niveau
# UDR  : ux-compte-enseignant (accueil enseignant, Lots A et G), accueil-enseignant-a-faire-aujourd-hui (§3.2, §3.4)
module Classroom
  module TeacherHomeHelper
    # 8 pastilles au plus, toutes comptées : les pastilles fixes (« Révisions », « Inviter ») et « Plus » en font partie.
    LEVEL_PASTILLES_LIMIT = 8
    # Une icône par niveau, lue dans le début de son slug (« 6eme », « 2nde », « 1ere », « tle ») ; les séries la partagent.
    LEVEL_ICONS = { "6" => "pencil", "5" => "ruler", "4" => "calculator", "3" => "trophy", "2" => "book-open",
                    "1" => "light-bulb", "t" => "academic-cap" }.freeze

    # « Tle A 2 » → « TA2 », « 1re D » → « 1D », « 2nde C » → « 2C », « 3ème 1 » → « 3e1 », « 6ème » → « 6e » : l'initiale du niveau, la lettre de
    # la série et le numéro ; sans série, le nom court du niveau et le numéro. Deux classes distinctes n'ont jamais le même sigle.
    def classroom_sigle(name, level_name)
      words = name.to_s.scan(/[[:alnum:]]+/)
      # « Tle A 2 », mais aussi « Tle D1 » : la lettre de la série, collée ou non à son numéro.
      return "#{words[0][0]}#{words[1]}#{words[2]}" if words.size > 1 && words[1].match?(/\A[[:alpha:]]\d*\z/)

      short = Entities::Classroom::LevelShortName.for(level: level_name.to_s).first(3).presence || name.to_s.first(2)
      "#{short}#{words[1] if words.size > 1 && words[1].match?(/\A\d+\z/)}"
    end

    # → [niveaux montrés, « Plus » ?] : `fixed` = le nombre de pastilles fixes affichées. Si niveaux + fixes ≤ 8, tout s'affiche ;
    # sinon autant de niveaux que possible pour que niveaux + fixes + « Plus » = 8.
    def course_level_pastilles(levels, fixed: 1)
      return [ levels, false ] if levels.size + fixed <= LEVEL_PASTILLES_LIMIT

      [ levels.first([ LEVEL_PASTILLES_LIMIT - fixed - 1, 0 ].max), true ]
    end

    # « échu lundi » jusqu'à 7 jours, « échu le 1 déc. » au-delà : le jour d'Abidjan (config.time_zone).
    WEEKDAY_DAYS = 7

    def overdue_when(due_on, today: Date.current)
      if (today - due_on).to_i > WEEKDAY_DAYS
        t("classroom.teacher_homes.today.chase.due_on", date: l(due_on, format: "%-d %b"))
      else
        t("classroom.teacher_homes.today.chase.due_day", day: l(due_on, format: "%A"))
      end
    end

    # Le catalogue d'un niveau (et de sa série, de sa matière seule), le chemin d'assignation existant (UDR-0069) ; sans niveau, tout le catalogue.
    def level_catalogue_path(level_slug, series_slug, material_slug)
      courses_path({ level: level_slug, series: series_slug, material: material_slug }.compact)
    end

    # { classroom_public_id => [copies rendues, copies attendues] } sur les devoirs de la semaine de l'Historique (TeacherFollowUpsQuery::Row).
    def week_returns(history)
      history.group_by(&:classroom_public_id).transform_values { |rows| [ rows.sum(&:done), rows.sum(&:present) ] }
    end

    def level_icon(level_slug) = LEVEL_ICONS.fetch(level_slug.to_s.first, "academic-cap")
  end
end
