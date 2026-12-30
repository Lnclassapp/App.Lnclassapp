-- Base de l'essai, jetable. Les tables sont recréées à chaque db:reset.
DROP TABLE IF EXISTS reports, copies, lessons, exercises, attempts, sessions, students CASCADE;

CREATE TABLE students (
  public_id text PRIMARY KEY,
  first_name text NOT NULL,
  contact text NOT NULL UNIQUE,
  pin_digest text NOT NULL
);

CREATE TABLE sessions (
  token_digest bytea PRIMARY KEY,
  student_public_id text NOT NULL REFERENCES students ON DELETE CASCADE,
  created_at timestamptz NOT NULL,
  last_used_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE INDEX ON sessions (student_public_id);

-- key est une empreinte : ni numéro ni adresse IP en clair.
CREATE TABLE attempts (
  key text PRIMARY KEY,
  count integer NOT NULL,
  window_started_at timestamptz NOT NULL
);

CREATE TABLE exercises (
  public_id text PRIMARY KEY,
  title text NOT NULL,
  subject text NOT NULL,
  published boolean NOT NULL,
  questions jsonb NOT NULL
);

CREATE TABLE lessons (
  public_id text PRIMARY KEY,
  position integer NOT NULL UNIQUE,
  title text NOT NULL,
  subject text NOT NULL,
  level text NOT NULL,
  minutes integer NOT NULL,
  html text NOT NULL,
  exercise_public_id text NOT NULL UNIQUE REFERENCES exercises
);

-- answers et results en json, pas en jsonb : jsonb refuse l'octet nul et un emoji coupé en deux, et la copie serait
-- alors refusée « error » à chaque envoi, sans fin.
CREATE TABLE copies (
  student_public_id text NOT NULL REFERENCES students ON DELETE CASCADE,
  client_copy_id uuid NOT NULL,
  exercise_public_id text NOT NULL REFERENCES exercises,
  percent double precision NOT NULL CHECK (percent BETWEEN 0 AND 100),
  answers json NOT NULL,
  results json NOT NULL,
  started_at timestamptz NOT NULL,
  submitted_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL,
  PRIMARY KEY (student_public_id, client_copy_id),
  CHECK (started_at <= submitted_at AND submitted_at <= received_at)
);

-- Les mesures d'un téléphone. Ni élève ni adresse IP : rien ne relie un rapport à une personne.
CREATE TABLE reports (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  device_id text NOT NULL,
  received_at timestamptz NOT NULL,
  report json NOT NULL
);
