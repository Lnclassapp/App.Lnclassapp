# ADR-0153 : ressources accessibles dans le périmètre de la salle et de son cookie invité.
scope "salle-de-revision/:kind/:room_public_id", constraints: { kind: /classe|privees|invite/ } do
  get "seances", to: "classroom/study_room_sessions#index", as: :study_room_sessions
  post "seances", to: "classroom/study_room_sessions#create"
  get "seances/nouvelle", to: "classroom/study_room_sessions#new", as: :new_study_room_session
  get "seances/:public_id", to: "classroom/study_room_sessions#show", as: :study_room_session
  get "seances/:public_id/copie", to: "classroom/study_room_copies#show", as: :study_room_copy
  patch "seances/:public_id/copie", to: "classroom/study_room_copies#update"
  get "seances/:public_id/resultats", to: "classroom/study_room_results#show", as: :study_room_results
  patch "seances/:public_id/corrige", to: "classroom/study_room_results#publish", as: :study_room_answer_key
  patch "seances/:public_id/notes/:student_public_id", to: "classroom/study_room_results#grade", as: :study_room_grade
  post "seances/:public_id/participation", to: "classroom/study_room_sessions#join", as: :join_study_room_session
  delete "seances/:public_id/participants/:student_public_id", to: "classroom/study_room_sessions#remove", as: :remove_study_room_participant
  get "recre", to: "classroom/study_room_posts#index", as: :study_room_recreation
  post "recre", to: "classroom/study_room_posts#create"
  delete "recre/:public_id", to: "classroom/study_room_posts#hide", as: :hide_study_room_post
  post "recre/:public_id/signalement", to: "classroom/study_room_posts#report", as: :report_study_room_post
  patch "recre/:public_id/suspension", to: "classroom/study_room_posts#mute", as: :mute_study_room_author
end

get "salle-de-revision/depuis-lecon/:course_slug/:sheet", to: "classroom/study_room_lesson_targets#show", as: :study_room_lesson_targets
get "teams/study-room-reports", to: "teams/study_room_reports#index", as: :teams_study_room_reports
patch "teams/study-room-reports/:post_public_id", to: "teams/study_room_reports#update", as: :teams_study_room_report
