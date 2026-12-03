require "test_helper"

# Lot J (dashboard-aarrr), revue tests : lire une leçon puis rendre un exercice le même jour d'Abidjan écrit une seule clé
# active:<élève>:<jour>, quel que soit le chemin qui l'écrit en premier.
module Analytics
  class SameDayActiveDayTest < ActionDispatch::IntegrationTest
    setup do
      @exercise = create_exercise(title: "Méiose", questions: 1)
      @course = @exercise.essential.course
      @student = create_student_for(@course)
      @session = create_exercise_session(student: @student, exercise: @exercise)
    end

    def active_days = Orm::AnalyticsEvent.where(name: "active_day", user_id: @student.id)

    test "reading the lesson then handing in an exercise the same day writes one active_day key" do
      question = @exercise.questions.sole
      right = question.answers.where(correct: true).order(:id).pluck(:id)
      shuffled = Entities::Assessment::AnswerShuffle.for(session_id: @session.id, question_id: question.id, ids: question.answers.pluck(:id))
      sign_in_as @student

      get course_path(@course.slug)
      assert_equal 1, Orm::AnalyticsEvent.where(name: "lesson_read", user_id: @student.id).count
      assert_equal 1, active_days.count

      post exercise_session_copy_path(@session.public_id),
           params: { copy: { answers: { question.id.to_s => { display_order: right.map { shuffled.index(it).to_s } } } } }

      assert_redirected_to exercise_session_result_path(@session.public_id)
      assert_equal 1, Orm::AnalyticsEvent.where(name: "exercise_completed", user_id: @student.id).count
      assert_equal 1, active_days.count
      assert_match(/\Aactive:#{@student.id}:\d{4}-\d{2}-\d{2}\z/, active_days.sole.dedup_key)
    end
  end
end
