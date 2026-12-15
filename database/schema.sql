-- LoadLedger baseline schema. Safe to re-run: every statement is idempotent.
-- Only lecturer accounts carry lecturer_id; the app enforces this (MySQL forbids a CHECK on an FK column with SET NULL).
-- Credits are DECIMAL(6,2); balances are derived from per-semester loads and
-- snapshotted when a semester closes.

CREATE TABLE IF NOT EXISTS schools (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(20) NOT NULL,
  name VARCHAR(160) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_schools_code (code),
  UNIQUE KEY uq_schools_name (name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS lecturers (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  school_id INT UNSIGNED NOT NULL,
  staff_no VARCHAR(40) NULL,
  title VARCHAR(40) NULL,
  name VARCHAR(140) NOT NULL,
  email VARCHAR(190) NULL,
  employment_type ENUM('full_time','part_time') NOT NULL DEFAULT 'full_time',
  required_credits_override DECIMAL(6,2) NULL,
  opening_balance DECIMAL(6,2) NOT NULL DEFAULT 0,
  active_from DATE NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  notes VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_lecturers_staff_no (staff_no),
  UNIQUE KEY uq_lecturers_email (email),
  KEY ix_lecturers_school (school_id, active),
  CONSTRAINT fk_lecturers_school FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE RESTRICT,
  CONSTRAINT ck_lecturers_override CHECK (required_credits_override IS NULL OR required_credits_override BETWEEN 0 AND 200),
  CONSTRAINT ck_lecturers_opening CHECK (opening_balance BETWEEN -500 AND 500)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(140) NOT NULL,
  email VARCHAR(190) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('super_admin','management','admin','lecturer') NOT NULL,
  lecturer_id INT UNSIGNED NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email),
  UNIQUE KEY uq_users_lecturer (lecturer_id),
  CONSTRAINT fk_users_lecturer FOREIGN KEY (lecturer_id) REFERENCES lecturers(id) ON DELETE SET NULL,
  CONSTRAINT fk_users_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Admins manage only the schools listed here; Management and Super Admin see every school.
CREATE TABLE IF NOT EXISTS admin_schools (
  user_id INT UNSIGNED NOT NULL,
  school_id INT UNSIGNED NOT NULL,
  assigned_by INT UNSIGNED NULL,
  assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, school_id),
  KEY ix_admin_schools_school (school_id),
  CONSTRAINT fk_admin_schools_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_admin_schools_school FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE CASCADE,
  CONSTRAINT fk_admin_schools_assigner FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS semesters (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) NOT NULL,
  name VARCHAR(120) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status ENUM('planning','active','closed') NOT NULL DEFAULT 'planning',
  -- Captured from Settings when the semester is created; editable until it closes.
  required_credits DECIMAL(6,2) NOT NULL,
  part_time_required_credits DECIMAL(6,2) NOT NULL DEFAULT 0,
  closed_at TIMESTAMP NULL,
  closed_by INT UNSIGNED NULL,
  created_by INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_semesters_code (code),
  KEY ix_semesters_start (start_date),
  CONSTRAINT fk_semesters_closer FOREIGN KEY (closed_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_semesters_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT ck_semesters_dates CHECK (end_date > start_date),
  CONSTRAINT ck_semesters_required CHECK (required_credits BETWEEN 0 AND 200 AND part_time_required_credits BETWEEN 0 AND 200)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS subjects (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(60) NOT NULL,
  name VARCHAR(200) NOT NULL,
  credit_hours DECIMAL(6,2) NOT NULL,
  level VARCHAR(40) NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_subjects_code (code),
  CONSTRAINT fk_subjects_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT ck_subjects_credits CHECK (credit_hours BETWEEN 0 AND 40)
) ENGINE=InnoDB;

-- A subject can be offered to several schools.
CREATE TABLE IF NOT EXISTS subject_schools (
  subject_id INT UNSIGNED NOT NULL,
  school_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (subject_id, school_id),
  KEY ix_subject_schools_school (school_id),
  CONSTRAINT fk_subject_schools_subject FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE,
  CONSTRAINT fk_subject_schools_school FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rooms (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL,
  room_type VARCHAR(60) NOT NULL,
  capacity SMALLINT UNSIGNED NOT NULL,
  online BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_rooms_code (code)
) ENGINE=InnoDB;

-- A class is one taught section of a subject in a semester.
CREATE TABLE IF NOT EXISTS classes (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  semester_id INT UNSIGNED NOT NULL,
  subject_id INT UNSIGNED NOT NULL,
  section VARCHAR(60) NOT NULL DEFAULT '',
  mode ENUM('weekday','weekend','weekday_weekend','odl') NOT NULL DEFAULT 'weekday',
  programmes VARCHAR(160) NULL,
  student_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  room_id INT UNSIGNED NULL,
  day_of_week TINYINT UNSIGNED NULL,
  start_time TIME NULL,
  end_time TIME NULL,
  status ENUM('open','cancelled') NOT NULL DEFAULT 'open',
  notes VARCHAR(500) NULL,
  created_by INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_classes_section (semester_id, subject_id, section, mode),
  KEY ix_classes_schedule (semester_id, day_of_week, room_id),
  CONSTRAINT fk_classes_semester FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE,
  CONSTRAINT fk_classes_subject FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE,
  CONSTRAINT fk_classes_room FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE SET NULL,
  CONSTRAINT fk_classes_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT ck_classes_day CHECK (day_of_week IS NULL OR day_of_week BETWEEN 1 AND 7),
  CONSTRAINT ck_classes_time CHECK ((start_time IS NULL AND end_time IS NULL) OR (start_time IS NOT NULL AND end_time IS NOT NULL AND end_time > start_time))
) ENGINE=InnoDB;

-- Lecturer loading: who teaches which class and how many credits it earns them.
CREATE TABLE IF NOT EXISTS class_lecturers (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  class_id INT UNSIGNED NOT NULL,
  lecturer_id INT UNSIGNED NOT NULL,
  credit_hours DECIMAL(6,2) NOT NULL,
  role ENUM('lead','co_teacher') NOT NULL DEFAULT 'lead',
  assigned_by INT UNSIGNED NULL,
  assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_class_lecturer (class_id, lecturer_id),
  KEY ix_class_lecturers_lecturer (lecturer_id),
  CONSTRAINT fk_class_lecturers_class FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE,
  CONSTRAINT fk_class_lecturers_lecturer FOREIGN KEY (lecturer_id) REFERENCES lecturers(id) ON DELETE CASCADE,
  CONSTRAINT fk_class_lecturers_assigner FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT ck_class_lecturers_credits CHECK (credit_hours BETWEEN 0 AND 40)
) ENGINE=InnoDB;

-- Manual credit corrections, e.g. supervision or release time. Positive values credit the lecturer.
CREATE TABLE IF NOT EXISTS credit_adjustments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  lecturer_id INT UNSIGNED NOT NULL,
  semester_id INT UNSIGNED NOT NULL,
  credits DECIMAL(6,2) NOT NULL,
  reason VARCHAR(300) NOT NULL,
  created_by INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_adjustments_lecturer (lecturer_id, semester_id),
  CONSTRAINT fk_adjustments_lecturer FOREIGN KEY (lecturer_id) REFERENCES lecturers(id) ON DELETE CASCADE,
  CONSTRAINT fk_adjustments_semester FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE,
  CONSTRAINT fk_adjustments_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT ck_adjustments_credits CHECK (credits <> 0 AND credits BETWEEN -100 AND 100)
) ENGINE=InnoDB;

-- Frozen per-lecturer figures for a closed semester. Reopening removes them.
CREATE TABLE IF NOT EXISTS load_snapshots (
  semester_id INT UNSIGNED NOT NULL,
  lecturer_id INT UNSIGNED NOT NULL,
  required_credits DECIMAL(6,2) NOT NULL,
  loaded_credits DECIMAL(6,2) NOT NULL,
  adjustment_credits DECIMAL(6,2) NOT NULL DEFAULT 0,
  opening_balance DECIMAL(7,2) NOT NULL,
  closing_balance DECIMAL(7,2) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (semester_id, lecturer_id),
  KEY ix_snapshots_lecturer (lecturer_id),
  CONSTRAINT fk_snapshots_semester FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE,
  CONSTRAINT fk_snapshots_lecturer FOREIGN KEY (lecturer_id) REFERENCES lecturers(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS settings (
  name VARCHAR(60) PRIMARY KEY,
  value VARCHAR(255) NOT NULL,
  updated_by INT UNSIGNED NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_settings_user FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

INSERT IGNORE INTO settings(name,value) VALUES
  ('required_credits','20'),
  ('part_time_required_credits','0'),
  ('balance_tolerance','0');

CREATE TABLE IF NOT EXISTS audit_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_id INT UNSIGNED NULL,
  action VARCHAR(60) NOT NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id INT UNSIGNED NULL,
  details JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_audit_created (created_at),
  KEY ix_audit_entity (entity_type, entity_id),
  CONSTRAINT fk_audit_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sessions (
  sid VARCHAR(128) PRIMARY KEY,
  data MEDIUMTEXT NOT NULL,
  expires_at BIGINT UNSIGNED NOT NULL,
  KEY ix_sessions_expires (expires_at)
) ENGINE=InnoDB;
