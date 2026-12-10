require "test_helper"

# PRD « suivi d'entretien » : PATCH /teams/dashboard/users/:public_id/interview : équipe seule (404 sinon, rien d'écrit), 303 + toast, 422 au-delà de 2 000.
class Teams::Cockpit::UserInterviewsControllerTest < ActionDispatch::IntegrationTest
  setup do
    travel_to Time.zone.local(2026, 12, 10, 14, 5)
    @member = create_team_member(first_name: "Fatou")
    @student = create_student(classroom: create_classroom(school: create_school), first_name: "Awa", last_name: "Koné", contact: "0701020304")
  end

  def row = Orm::AnalyticsUserInterview.find_by(user_id: @student.id)
  # La fiche envoie la version lue à l'ouverture ; par défaut, celle de la ligne actuelle.
  def version = row&.updated_at&.utc&.iso8601(6).to_s
  def patch_step(step, notes: nil, id: @student.public_id, version: self.version) = patch(team_dashboard_user_interview_path(id), params: { step:, notes:, version: }.compact)

  test "contacted: 303 to the sheet anchor with the toast, the row is written with the actor" do
    sign_in_as @member
    patch_step("contacted")

    assert_redirected_to "#{team_dashboard_user_url(@student.public_id)}#interview"
    assert_equal 303, response.status
    assert_equal "Suivi enregistré", flash[:notice]
    assert_not_nil row.contacted_at
    assert_nil row.interviewed_at
    assert_equal @member.id, row.updated_by_id
  end

  test "interviewed with notes writes both" do
    sign_in_as @member
    patch_step("interviewed", notes: "Veut plus de quiz")

    assert_equal 303, response.status
    assert_equal "Veut plus de quiz", row.notes
    assert_not_nil row.interviewed_at
    assert_not_nil row.contacted_at
  end

  test "contacted with text in the notes area writes the notes too" do
    sign_in_as @member
    patch_step("contacted", notes: "Rappeler jeudi")

    assert_equal [ "Rappeler jeudi", true ], [ row.notes, row.contacted_at.present? ]
  end

  test "two members saving from the same reading: the second gets a 409, the sheet reloaded, the first notes kept" do
    sign_in_as @member
    patch_step("notes", notes: "Base")
    opened = version
    travel 1.minute
    patch_step("notes", notes: "Version de Fatou", version: opened)
    travel 1.minute
    patch_step("notes", notes: "Version de l'autre", version: opened)

    assert_response :conflict
    assert_equal "Version de Fatou", row.notes
    assert_select "#interview-conflict[role=alert]", text: /Un autre équipier a modifié cette fiche/
    assert_select "textarea[name=notes]", text: /Version de Fatou/
    assert_select "input[type=hidden][name=version][value='#{version}']"
  end

  test "notes alone keep the state" do
    sign_in_as @member
    patch_step("notes", notes: "À rappeler")

    assert_equal "À rappeler", row.notes
    assert_nil row.contacted_at
  end

  test "2 001 characters render the sheet in 422, the text stays, the message is linked to the field, nothing is written" do
    sign_in_as @member
    patch_step("notes", notes: "a" * 2001)

    assert_response :unprocessable_entity
    assert_nil row
    assert_select "h1", /Awa Koné/
    assert_select "textarea[name=notes][aria-invalid=true][aria-describedby=interview-notes-error]", text: /\Aa{2001}\z/
    assert_select "p#interview-notes-error.text-danger", text: /\A2 000 caractères au plus\z/
  end

  test "a refused note whose sheet cannot be read again answers 500, not 422" do
    sign_in_as @member
    repository = Repositories::Analytics::UserUsageReadRepository
    original = repository.instance_method(:find)
    calls = 0
    repository.define_method(:find) do |**args|
      (calls += 1) > 1 ? raise(ActiveRecord::StatementInvalid, "boom") : original.bind_call(self, **args)
    end
    begin
      patch_step("notes", notes: "a" * 2001)
    ensure
      repository.define_method(:find, original)
    end

    assert_response :internal_server_error
    assert_nil row
  end

  test "a refused note whose person is gone at the re-read answers 404" do
    sign_in_as @member
    use_case = UseCases::Analytics::ShowUser
    original = use_case.instance_method(:call)
    use_case.define_method(:call) { |**| Shared::Result.failure(:not_found) }
    begin
      patch_step("notes", notes: "a" * 2001)
    ensure
      use_case.define_method(:call, original)
    end

    assert_response :not_found
    assert_nil row
  end

  test "an unreadable version matches no row: the save is a conflict and nothing is overwritten" do
    Orm::AnalyticsUserInterview.create!(user_id: @student.id, notes: "à garder", updated_at: Time.current)
    sign_in_as @member
    patch_step("notes", notes: "écrasé ?", version: "pas une date")

    assert_response :conflict
    assert_equal "à garder", row.notes
  end

  test "the notes step without a text keeps what was written: absent or not a text is refused, an empty text is a wanted erasure" do
    Orm::AnalyticsUserInterview.create!(user_id: @student.id, notes: "à garder", updated_at: Time.current)
    sign_in_as @member

    patch team_dashboard_user_interview_path(@student.public_id), params: { step: "notes" }
    assert_response :unprocessable_entity
    patch team_dashboard_user_interview_path(@student.public_id), params: { step: "notes", notes: [ "x" ] }
    assert_response :unprocessable_entity
    assert_equal "à garder", row.notes

    patch_step("notes", notes: "")
    assert_equal 303, response.status
    assert_equal "", row.notes
  end

  test "an unknown step is rejected without writing" do
    sign_in_as @member
    patch_step("deleted")

    assert_response :unprocessable_entity
    assert_nil row
  end

  test "a teacher, a direction and a student get 404 and nothing is written" do
    [ create_teacher, create_school_admin, create_student ].each do |user|
      sign_in_as user
      patch_step("contacted")

      assert_response :not_found
      sign_out
    end
    assert_nil row
  end

  test "an unknown, anonymized or team person is 404" do
    anonymous = create_student(anonymized_at: Time.current)
    sign_in_as @member

    [ "nope", anonymous.public_id, @member.public_id ].each do |id|
      patch_step("contacted", id:)

      assert_response :not_found
    end
    assert_equal 0, Orm::AnalyticsUserInterview.count
  end

  test "a visitor is sent to log in" do
    patch_step("contacted")

    assert_redirected_to new_session_path
    assert_nil row
  end
end
