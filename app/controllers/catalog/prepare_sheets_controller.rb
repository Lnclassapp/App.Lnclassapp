# 🌐 DELIVERY · Catalog::PrepareSheetsController
# Rôle : une feuille « Prépare interros » ou « Prépare devoirs » de la leçon : son sujet en lecture (show), puis la feuille à remplir (fill) ; mêmes refus que la leçon
# ADR  : 0121, 0028, 0035 · UDR : feuilles-en-cases-lues-avant-de-commencer §3, ux-assignation-enseignant (cartes de l'élève et de l'équipe), 0149 §3, XXXX refaire-ou-continuer §3 · :redo (fill) = l'exercice à refaire, vérifié parmi ceux de la feuille ; :sheet = l'ancre de la feuille (notion-<slug>, toute-la-lecon, sujet-<n>)
module Catalog
  class PrepareSheetsController < AuthenticatedController
    include ReadsOwnLevel

    # Le sujet complet, champs désactivés ; pour l'enseignant, ses bascules d'envoi et le bandeau (comme sur la leçon).
    def show
      open_sheet do
        @assignment_success = assignment_success_by_classroom if current_actor.teacher?
        @student_results = student_results if current_actor.student?
        @students_done = students_done if current_actor.team?
        @study_room_available = Queries::Classroom::StudyRoomPilotQuery.new.call(actor: current_actor).exists?
        render :show
      end
    end

    # La feuille d'aujourd'hui, pour l'élève ; l'enseignant et l'équipe ne remplissent pas : ils lisent.
    def fill
      open_sheet do
        next redirect_to course_sheet_path(params[:course_slug], params[:sheet]) unless fillable?

        @redo = redo_of(@sheet)
        render :fill
      end
    end

    private

    helper_method :sheet_mode

    # Mêmes refus que Catalog::CoursesController#show : leçon inconnue ou hors niveau (404), non publiée (404 hors équipe).
    def open_sheet(&)
      @detail = Queries::Catalog::CourseDetailQuery.new.call(slug: params[:course_slug], actor: current_actor)
      return render_not_found if @detail.nil?
      return if refuse_out_of_level(course_slug: params[:course_slug]) || refuse_out_of_material(course_slug: params[:course_slug])

      render_result Policies::Catalog::ReadPublishedPolicy.new.call(actor: current_actor, content: @detail.course),
                    success: ->(_) { load_sheet(&) }
    end

    # Une feuille retirée ou une ancre inconnue : la leçon, avec son message, jamais une erreur.
    def load_sheet
      @prepare = Queries::Catalog::PrepareSheetsQuery.new.call(course_slug: params[:course_slug], actor: current_actor)
      @sheet = @prepare.sheet(params[:sheet])
      return redirect_to course_path(params[:course_slug]), alert: t("catalog.courses.sheets.gone"), status: :see_other if @sheet.nil?

      yield
    end

    # La carte de l'élève : sa médaille et sa note sur les exercices de la feuille, les devoirs de sa classe à rendre ; lui seul, jamais un autre élève.
    def student_results
      Queries::Assessment::StudentSheetResultsQuery.new.call(
        student_id: current_actor.user_id, exercise_public_ids: @sheet.exercises.map(&:public_id),
        due_public_ids: @sheet.exercises.select(&:due).map(&:public_id)
      )
    end

    # La carte de l'équipe : « N élèves l'ont fait », une requête groupée pour la feuille ; l'équipe seule la lit.
    def students_done
      Queries::Assessment::ExerciseStudentsDoneQuery.new.call(exercise_public_ids: @sheet.exercises.map(&:public_id))
    end

    def assignment_success_by_classroom
      return {} unless @prepare.targets

      exercise_ids = @sheet.exercises.map(&:public_id)
      states = @prepare.targets.states.keys.select { |_, exercise_id| exercise_ids.include?(exercise_id) }
      query = Queries::Assessment::ClassExerciseSuccessQuery.new
      states.group_by(&:first).to_h do |classroom_id, pairs|
        [ classroom_id, query.call(classroom_public_id: classroom_id, exercise_ids: pairs.map(&:last)) ]
      end
    end

    # refaire-ou-continuer (UDR §3) : l'exercice à remettre à blanc, seulement s'il est de la feuille ; toute autre valeur est ignorée.
    def redo_of(sheet)
      requested = params[:redo]
      requested if requested.is_a?(String) && sheet.exercises.any? { it.public_id == requested }
    end

    # AuthenticatedController : un acteur est toujours connecté ici.
    def fillable? = sheet_mode == :student

    def sheet_mode
      if current_actor.student? then :student
      elsif current_actor.team? then :team
      else :teacher
      end
    end
  end
end
