-- PRD §13 Data Model for 1% Better (MySQL / MariaDB)

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL DEFAULT 'Builder',
  timezone VARCHAR(80) NOT NULL DEFAULT 'UTC',
  wake_time VARCHAR(16) NOT NULL DEFAULT '07:00',
  day_boundary TINYINT NOT NULL DEFAULT 4,
  focus_areas JSON NOT NULL,
  tone_intensity TINYINT NOT NULL DEFAULT 50,
  reminder_settings JSON NOT NULL,
  hard_mode BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS task_templates (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  title VARCHAR(255) NOT NULL,
  category VARCHAR(32) NOT NULL,
  base_difficulty TINYINT NOT NULL DEFAULT 1,
  unit VARCHAR(32) NOT NULL DEFAULT 'done',
  current_target DECIMAL(10, 2) NOT NULL DEFAULT 1,
  is_graduated_habit BOOLEAN NOT NULL DEFAULT FALSE,
  consecutive_completions INT NOT NULL DEFAULT 0,
  consecutive_misses INT NOT NULL DEFAULT 0,
  last_progressed_at DATETIME NULL,
  why VARCHAR(500) NULL,
  deleted_at DATETIME NULL,
  INDEX idx_templates_user (user_id)
);

CREATE TABLE IF NOT EXISTS day_plans (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  date CHAR(10) NOT NULL,
  headline_challenge_id VARCHAR(64) NULL,
  committed_points DECIMAL(10, 2) NOT NULL DEFAULT 0,
  baseline_allowance DECIMAL(10, 2) NOT NULL DEFAULT 0,
  UNIQUE KEY uq_day_plan_user_date (user_id, date)
);

CREATE TABLE IF NOT EXISTS plan_items (
  id VARCHAR(64) PRIMARY KEY,
  day_plan_id VARCHAR(64) NOT NULL,
  template_id VARCHAR(64) NULL,
  title VARCHAR(255) NOT NULL,
  category VARCHAR(32) NOT NULL DEFAULT 'Discipline',
  why VARCHAR(500) NULL,
  target_value DECIMAL(10, 2) NOT NULL DEFAULT 1,
  unit VARCHAR(32) NOT NULL DEFAULT 'done',
  difficulty TINYINT NOT NULL DEFAULT 1,
  is_headline BOOLEAN NOT NULL DEFAULT FALSE,
  status ENUM('planned', 'done', 'partial', 'skipped') NOT NULL DEFAULT 'planned',
  deleted_at DATETIME NULL,
  INDEX idx_plan_items_plan (day_plan_id)
);

CREATE TABLE IF NOT EXISTS completions (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  date CHAR(10) NOT NULL,
  task_id VARCHAR(64) NULL,
  title VARCHAR(255) NOT NULL,
  category VARCHAR(32) NOT NULL,
  duration_min DECIMAL(10, 2) NOT NULL DEFAULT 0,
  difficulty TINYINT NOT NULL,
  effort_factor DECIMAL(5, 2) NOT NULL DEFAULT 1.00,
  quality_factor DECIMAL(5, 2) NOT NULL DEFAULT 1.00,
  points DECIMAL(10, 2) NOT NULL,
  is_headline BOOLEAN NOT NULL DEFAULT FALSE,
  source ENUM('manual', 'ai') NOT NULL DEFAULT 'manual',
  ai_reasoning VARCHAR(500) NULL,
  note VARCHAR(500) NULL,
  timestamp DATETIME NOT NULL,
  deleted_at DATETIME NULL,
  INDEX idx_completions_user_date (user_id, date)
);

CREATE TABLE IF NOT EXISTS leaks (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  date CHAR(10) NOT NULL,
  type VARCHAR(120) NOT NULL,
  minutes DECIMAL(10, 2) NOT NULL,
  note VARCHAR(500) NULL,
  timestamp DATETIME NOT NULL,
  deleted_at DATETIME NULL,
  INDEX idx_leaks_user_date (user_id, date)
);

CREATE TABLE IF NOT EXISTS day_scores (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  date CHAR(10) NOT NULL,
  points_earned DECIMAL(10, 2) NOT NULL,
  potential_points DECIMAL(10, 2) NOT NULL,
  bonus_points DECIMAL(10, 2) NOT NULL DEFAULT 0,
  leak_penalty DECIMAL(10, 2) NOT NULL DEFAULT 0,
  potential_pct INT NOT NULL,
  discipline_score INT NOT NULL,
  compounding_index DECIMAL(12, 4) NOT NULL,
  verdict VARCHAR(255) NOT NULL,
  rationale VARCHAR(500) NOT NULL,
  breakdown_json JSON NOT NULL,
  UNIQUE KEY uq_day_scores_user_date (user_id, date)
);

CREATE TABLE IF NOT EXISTS score_overrides (
  id VARCHAR(64) PRIMARY KEY,
  day_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  date CHAR(10) NOT NULL,
  old_score INT NOT NULL,
  new_score INT NOT NULL,
  reason VARCHAR(500) NOT NULL,
  timestamp DATETIME NOT NULL,
  INDEX idx_overrides_day (day_id)
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  date CHAR(10) NOT NULL,
  role ENUM('user', 'assistant') NOT NULL,
  content TEXT NOT NULL,
  parsed_json JSON NULL,
  created_at DATETIME NOT NULL,
  INDEX idx_chat_user_date (user_id, date)
);

CREATE TABLE IF NOT EXISTS streaks (
  user_id VARCHAR(64) PRIMARY KEY,
  current_count INT NOT NULL DEFAULT 0,
  display_count INT NOT NULL DEFAULT 0,
  longest_count INT NOT NULL DEFAULT 0,
  last_qualified_day CHAR(10) NULL,
  missed_days_in_row INT NOT NULL DEFAULT 0,
  freeze_tokens INT NOT NULL DEFAULT 0,
  last_freeze_award_streak INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS milestones (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  type VARCHAR(64) NOT NULL,
  achieved_on CHAR(10) NOT NULL,
  label VARCHAR(255) NOT NULL,
  UNIQUE KEY uq_milestones_user_type (user_id, type)
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  endpoint VARCHAR(512) NOT NULL,
  subscription_json JSON NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
