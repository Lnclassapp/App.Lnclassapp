require "test_helper"

# ADR-0153 : l'équipe instruit les signalements de la Salle de révision (masquer ou classer).
class Teams::StudyRoomReportsControllerTest < ActionDispatch::IntegrationTest
  setup do
    classroom = create_classroom(study_room_pilot: true)
    @author = create_student(classroom:)
    @reporter = create_student(classroom:)
    @post = Orm::StudyRoomPost.create!(classroom:, kind: "message", body: "À instruire", author_id: @author.id)
    @report = Orm::StudyRoomReport.create!(study_room_post: @post, reporter: @reporter)
    @team = create_team_member
    sign_in_as @team
  end

  test "hide masks the post and resolves its reports" do
    patch teams_study_room_report_path(@post), params: { operation: "hide" }

    assert_redirected_to teams_study_room_reports_path
    assert_equal @team.id, @post.reload.hidden_by_id
    assert_equal @team.id, @report.reload.resolved_by_id
  end

  test "dismiss resolves the reports and keeps the post visible" do
    patch teams_study_room_report_path(@post), params: { operation: "dismiss" }

    assert_redirected_to teams_study_room_reports_path
    assert_nil @post.reload.hidden_at
    assert_equal @team.id, @report.reload.resolved_by_id
  end

  test "hiding an already hidden post keeps its first moderator" do
    @post.update!(hidden_at: 1.day.ago, hidden_by_id: @author.id)

    patch teams_study_room_report_path(@post), params: { operation: "hide" }

    assert_equal @author.id, @post.reload.hidden_by_id
    assert_equal @team.id, @report.reload.resolved_by_id
  end

  test "an unknown post is not found" do
    patch teams_study_room_report_path("inconnu"), params: { operation: "hide" }

    assert_response :not_found
  end

  test "an unknown operation is refused and nothing changes" do
    patch teams_study_room_report_path(@post), params: { operation: "delete" }

    assert_response :unprocessable_content
    assert_nil @post.reload.hidden_at
    assert_nil @report.reload.resolved_at
  end

  test "a post without pending report is not found" do
    @report.update!(resolved_at: Time.current, resolved_by_id: @team.id)

    patch teams_study_room_report_path(@post), params: { operation: "hide" }

    assert_response :not_found
    assert_nil @post.reload.hidden_at
  end
end
