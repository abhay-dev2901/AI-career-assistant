CREATE TABLE "interview_sessions" (
  "id" TEXT NOT NULL,
  "user_id" INTEGER NOT NULL,
  "domain" VARCHAR(80) NOT NULL,
  "difficulty" VARCHAR(16) NOT NULL,
  "duration" INTEGER NOT NULL,
  "mode" VARCHAR(12) NOT NULL DEFAULT 'TEXT',
  "question_limit" INTEGER NOT NULL DEFAULT 5,
  "status" VARCHAR(24) NOT NULL DEFAULT 'CREATED',
  "report" JSONB,
  "started_at" TIMESTAMP(3),
  "completed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "interview_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "interview_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "interview_questions" (
  "id" TEXT NOT NULL,
  "session_id" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "domain" VARCHAR(80) NOT NULL,
  "topic" VARCHAR(120),
  "difficulty" VARCHAR(16) NOT NULL,
  "question" TEXT NOT NULL,
  "answer" TEXT,
  "evaluation" JSONB,
  "follow_ups" JSONB NOT NULL DEFAULT '[]',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "interview_questions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "interview_questions_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "interview_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "interview_questions_session_id_sequence_key" ON "interview_questions"("session_id", "sequence");
CREATE INDEX "interview_sessions_user_id_created_at_idx" ON "interview_sessions"("user_id", "created_at");
CREATE INDEX "interview_sessions_user_id_status_idx" ON "interview_sessions"("user_id", "status");
CREATE INDEX "interview_questions_session_id_idx" ON "interview_questions"("session_id");
