import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql, {
  type Pool,
  type PoolConnection,
  type ResultSetHeader,
  type RowDataPacket,
} from 'mysql2/promise';

export const APP_ROOT = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(APP_ROOT, '.env') });

export interface DbConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

export function getDbConfig(): DbConfig {
  return {
    host: (process.env.DB_HOST ?? '').trim(),
    port: Number(process.env.DB_PORT || 3306),
    user: (process.env.DB_USER ?? 'root').trim() || 'root',
    password: process.env.DB_PASSWORD ?? '',
    database: (process.env.DB_NAME ?? 'thi_trac_nghiem').trim() || 'thi_trac_nghiem',
  };
}

export function isMysqlConfigured(): boolean {
  return getDbConfig().host.length > 0;
}

export const XAMPP_MYSQL_ERROR_MESSAGE =
  'Không thể kết nối MySQL. Hãy bật MySQL trong XAMPP Control Panel (kiểm tra cổng 3306 và thông số DB_HOST/DB_USER/DB_PASSWORD/DB_NAME trong tệp DataBase/.env).';

function sanitizeSqlIdentifier(name: string): string {
  if (!/^[a-zA-Z0-9_]+$/.test(name)) {
    throw new Error(`Tên cơ sở dữ liệu MySQL không hợp lệ: "${name}". Chỉ cho phép chữ cái, số và dấu gạch dưới.`);
  }
  return name;
}

export const SCHEMA_DDL_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(64) NOT NULL PRIMARY KEY,
    email VARCHAR(255) NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    role ENUM('student', 'teacher', 'admin') NOT NULL DEFAULT 'student',
    phone VARCHAR(32) NULL,
    student_sbd VARCHAR(64) NULL,
    student_class VARCHAR(64) NULL,
    school_name VARCHAR(255) NULL,
    subject_id VARCHAR(64) NULL,
    avatar_url TEXT NULL,
    avatar_file_path VARCHAR(500) NULL,
    facebook_url VARCHAR(500) NULL,
    password_hash VARCHAR(255) NOT NULL,
    client_auth_hash VARCHAR(255) NULL,
    password_salt VARCHAR(128) NULL,
    is_deleted TINYINT(1) NOT NULL DEFAULT 0,
    created_at_iso VARCHAR(64) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_users_email (email),
    INDEX idx_users_role (role),
    INDEX idx_users_sbd (student_sbd),
    INDEX idx_users_is_deleted (is_deleted)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS custom_subjects (
    id VARCHAR(64) NOT NULL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    short_name VARCHAR(64) NOT NULL,
    default_part1_count INT NOT NULL DEFAULT 24,
    default_part2_count INT NOT NULL DEFAULT 4,
    default_part3_count INT NOT NULL DEFAULT 4,
    default_duration INT NOT NULL DEFAULT 50,
    default_part3_point DECIMAL(6,2) NOT NULL DEFAULT 0.25,
    is_custom TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS system_config (
    config_key VARCHAR(64) NOT NULL PRIMARY KEY,
    allow_self_registration TINYINT(1) NOT NULL DEFAULT 1,
    allow_guest_preview TINYINT(1) NOT NULL DEFAULT 1,
    announcement_enabled TINYINT(1) NOT NULL DEFAULT 0,
    announcement_text TEXT NOT NULL,
    store_initialized TINYINT(1) NOT NULL DEFAULT 0,
    store_version INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS user_states (
    user_id VARCHAR(64) NOT NULL,
    state_key VARCHAR(128) NOT NULL,
    state_value_json JSON NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, state_key),
    INDEX idx_user_states_user_id (user_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS questions (
    id VARCHAR(128) NOT NULL PRIMARY KEY,
    subject_id VARCHAR(64) NOT NULL,
    grade VARCHAR(32) NOT NULL,
    topic VARCHAR(255) NOT NULL,
    cognitive_level ENUM('biet', 'hieu', 'van_dung') NOT NULL DEFAULT 'biet',
    question_type ENUM('multiple_choice', 'true_false', 'short_answer') NOT NULL,
    prompt MEDIUMTEXT NOT NULL,
    correct_option_index TINYINT NULL,
    short_answer VARCHAR(255) NULL,
    explanation MEDIUMTEXT NOT NULL,
    is_private TINYINT(1) NOT NULL DEFAULT 0,
    owner_teacher_id VARCHAR(64) NULL,
    owner_teacher_name VARCHAR(255) NULL,
    source_exam_id VARCHAR(128) NULL,
    source_exam_title VARCHAR(255) NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at_iso VARCHAR(64) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_questions_subject_grade (subject_id, grade),
    INDEX idx_questions_teacher_id (owner_teacher_id),
    INDEX idx_questions_type (question_type),
    INDEX idx_questions_source_exam (source_exam_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS question_options (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    question_id VARCHAR(128) NOT NULL,
    option_index TINYINT NOT NULL,
    option_text MEDIUMTEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_question_options (question_id, option_index),
    CONSTRAINT fk_qopt_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS question_statements (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    question_id VARCHAR(128) NOT NULL,
    stmt_key ENUM('a', 'b', 'c', 'd') NOT NULL,
    stmt_text MEDIUMTEXT NOT NULL,
    is_true TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_question_statements (question_id, stmt_key),
    CONSTRAINT fk_qstmt_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS question_accepted_answers (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    question_id VARCHAR(128) NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    answer_value VARCHAR(255) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_qaa_question_id (question_id),
    CONSTRAINT fk_qaa_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS question_bank_files (
    id VARCHAR(128) NOT NULL PRIMARY KEY,
    kind ENUM('question', 'answer') NOT NULL DEFAULT 'question',
    file_name VARCHAR(255) NOT NULL,
    format VARCHAR(32) NOT NULL,
    mime_type VARCHAR(150) NOT NULL,
    file_size BIGINT UNSIGNED NOT NULL DEFAULT 0,
    uploaded_at_iso VARCHAR(64) NOT NULL,
    uploader_id VARCHAR(64) NOT NULL,
    uploader_name VARCHAR(255) NOT NULL,
    uploader_role ENUM('student', 'teacher', 'admin') NOT NULL DEFAULT 'teacher',
    subject_id VARCHAR(64) NOT NULL,
    grade VARCHAR(32) NOT NULL,
    exam_code VARCHAR(64) NULL,
    exam_title VARCHAR(255) NULL,
    question_count INT NULL,
    paired_file_id VARCHAR(128) NULL,
    paired_file_name VARCHAR(255) NULL,
    text_content MEDIUMTEXT NULL,
    file_path VARCHAR(500) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_qbf_uploader_id (uploader_id),
    INDEX idx_qbf_exam_code (exam_code),
    INDEX idx_qbf_subject_grade (subject_id, grade)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS question_bank_file_questions (
    file_id VARCHAR(128) NOT NULL,
    question_id VARCHAR(128) NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (file_id, question_id),
    INDEX idx_qbfq_question_id (question_id),
    CONSTRAINT fk_qbfq_file FOREIGN KEY (file_id) REFERENCES question_bank_files(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS private_classes (
    id VARCHAR(128) NOT NULL PRIMARY KEY,
    class_code VARCHAR(64) NULL,
    name VARCHAR(255) NOT NULL,
    grade VARCHAR(32) NOT NULL,
    subject_id VARCHAR(64) NULL,
    description TEXT NULL,
    avatar_url TEXT NULL,
    avatar_file_path VARCHAR(500) NULL,
    require_approval TINYINT(1) NOT NULL DEFAULT 0,
    owner_teacher_id VARCHAR(64) NOT NULL,
    owner_teacher_name VARCHAR(255) NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at_iso VARCHAR(64) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_classes_code (class_code),
    INDEX idx_classes_teacher_id (owner_teacher_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS class_members (
    class_id VARCHAR(128) NOT NULL,
    user_id VARCHAR(64) NOT NULL,
    joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (class_id, user_id),
    INDEX idx_class_members_user_id (user_id),
    CONSTRAINT fk_cm_class FOREIGN KEY (class_id) REFERENCES private_classes(id) ON DELETE CASCADE,
    CONSTRAINT fk_cm_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS class_join_requests (
    id VARCHAR(128) NOT NULL PRIMARY KEY,
    class_id VARCHAR(128) NOT NULL,
    class_code VARCHAR(64) NOT NULL,
    student_user_id VARCHAR(64) NOT NULL,
    student_name VARCHAR(255) NOT NULL,
    student_sbd VARCHAR(64) NULL,
    student_class VARCHAR(64) NULL,
    student_email VARCHAR(255) NULL,
    status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
    requested_at_iso VARCHAR(64) NOT NULL,
    reviewed_at_iso VARCHAR(64) NULL,
    reviewed_by_teacher_name VARCHAR(255) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_cjr_class_id (class_id),
    INDEX idx_cjr_user_id (student_user_id),
    INDEX idx_cjr_status (status),
    CONSTRAINT fk_cjr_class FOREIGN KEY (class_id) REFERENCES private_classes(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS exams (
    id VARCHAR(128) NOT NULL PRIMARY KEY,
    room_code VARCHAR(64) NOT NULL,
    title VARCHAR(255) NOT NULL,
    subject_id VARCHAR(64) NOT NULL,
    grade VARCHAR(32) NOT NULL,
    visibility_scope ENUM('public', 'class', 'private') NULL,
    is_private TINYINT(1) NOT NULL DEFAULT 0,
    owner_teacher_id VARCHAR(64) NULL,
    owner_teacher_name VARCHAR(255) NULL,
    private_class_id VARCHAR(128) NULL,
    scheduled_start_at VARCHAR(64) NULL,
    category ENUM('tot_nghiep_2025', 'cuoi_ky', 'giua_ky', 'thuong_xuyen') NOT NULL DEFAULT 'tot_nghiep_2025',
    duration INT NOT NULL DEFAULT 45,
    duration_minutes INT NOT NULL DEFAULT 45,
    auto_submit_on_timeout TINYINT(1) NOT NULL DEFAULT 1,
    warning_minutes INT NULL,
    exam_password_enabled TINYINT(1) NOT NULL DEFAULT 0,
    exam_password VARCHAR(255) NULL,
    exam_password_hash VARCHAR(255) NULL,
    max_attempts INT NULL,
    status ENUM('active', 'draft', 'closed') NOT NULL DEFAULT 'active',
    part1_point_per_q DECIMAL(6,4) NOT NULL DEFAULT 0.2500,
    part2_point_max_per_q DECIMAL(6,4) NOT NULL DEFAULT 1.0000,
    part3_point_per_q DECIMAL(6,4) NOT NULL DEFAULT 0.5000,
    shuffle_questions TINYINT(1) NOT NULL DEFAULT 1,
    shuffle_options TINYINT(1) NOT NULL DEFAULT 1,
    strict_proctoring TINYINT(1) NOT NULL DEFAULT 1,
    show_solutions_after_submit TINYINT(1) NOT NULL DEFAULT 1,
    created_by VARCHAR(255) NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at_iso VARCHAR(64) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_exams_room_code (room_code),
    INDEX idx_exams_teacher_id (owner_teacher_id),
    INDEX idx_exams_class_id (private_class_id),
    INDEX idx_exams_status (status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS exam_target_classes (
    exam_id VARCHAR(128) NOT NULL,
    class_name VARCHAR(100) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (exam_id, class_name),
    CONSTRAINT fk_etc_exam FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS exam_questions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    exam_id VARCHAR(128) NOT NULL,
    part_number TINYINT NOT NULL,
    question_id VARCHAR(128) NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_eq_exam_part (exam_id, part_number, sort_order),
    INDEX idx_eq_question_id (question_id),
    CONSTRAINT fk_eq_exam FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS resource_shares (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    resource_type ENUM('question', 'exam', 'private_class', 'class_material', 'class_assignment', 'class_schedule', 'class_feed_post') NOT NULL,
    resource_id VARCHAR(128) NOT NULL,
    teacher_id VARCHAR(64) NOT NULL,
    teacher_email VARCHAR(255) NOT NULL,
    teacher_name VARCHAR(255) NOT NULL,
    permission ENUM('view', 'edit') NOT NULL DEFAULT 'view',
    shared_at_iso VARCHAR(64) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_resource_shares (resource_type, resource_id, teacher_id),
    INDEX idx_resource_shares_teacher_id (teacher_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS class_materials (
    id VARCHAR(128) NOT NULL PRIMARY KEY,
    class_id VARCHAR(128) NOT NULL,
    title VARCHAR(255) NOT NULL,
    subject_id VARCHAR(64) NOT NULL,
    grade VARCHAR(32) NOT NULL,
    category VARCHAR(128) NOT NULL,
    summary TEXT NOT NULL,
    content_text MEDIUMTEXT NOT NULL,
    attachment_name VARCHAR(255) NULL,
    attachment_mime_type VARCHAR(150) NULL,
    attachment_size BIGINT UNSIGNED NULL,
    attachment_file_path VARCHAR(500) NULL,
    owner_teacher_id VARCHAR(64) NOT NULL,
    owner_teacher_name VARCHAR(255) NOT NULL,
    created_at_iso VARCHAR(64) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_cmat_class_id (class_id),
    INDEX idx_cmat_teacher_id (owner_teacher_id),
    CONSTRAINT fk_cmat_class FOREIGN KEY (class_id) REFERENCES private_classes(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS class_material_key_points (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    material_id VARCHAR(128) NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    point_text TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_cmkp_material_id (material_id),
    CONSTRAINT fk_cmkp_material FOREIGN KEY (material_id) REFERENCES class_materials(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS class_assignments (
    id VARCHAR(128) NOT NULL PRIMARY KEY,
    class_id VARCHAR(128) NOT NULL,
    title VARCHAR(255) NOT NULL,
    subject_id VARCHAR(64) NOT NULL,
    grade VARCHAR(32) NOT NULL,
    description TEXT NOT NULL,
    due_date_label VARCHAR(128) NOT NULL,
    estimated_minutes INT NOT NULL DEFAULT 15,
    related_room_code VARCHAR(64) NULL,
    question_count INT NULL,
    questions_json JSON NULL,
    question_file_name VARCHAR(255) NULL,
    question_file_mime VARCHAR(150) NULL,
    question_file_size BIGINT UNSIGNED NULL,
    question_file_path VARCHAR(500) NULL,
    question_file_preview MEDIUMTEXT NULL,
    answer_file_name VARCHAR(255) NULL,
    answer_file_mime VARCHAR(150) NULL,
    answer_file_size BIGINT UNSIGNED NULL,
    answer_file_path VARCHAR(500) NULL,
    answer_file_preview MEDIUMTEXT NULL,
    owner_teacher_id VARCHAR(64) NOT NULL,
    owner_teacher_name VARCHAR(255) NOT NULL,
    created_at_iso VARCHAR(64) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_casg_class_id (class_id),
    INDEX idx_casg_teacher_id (owner_teacher_id),
    INDEX idx_casg_room_code (related_room_code),
    CONSTRAINT fk_casg_class FOREIGN KEY (class_id) REFERENCES private_classes(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS assignment_submissions (
    id VARCHAR(128) NOT NULL PRIMARY KEY,
    assignment_id VARCHAR(128) NOT NULL,
    class_id VARCHAR(128) NOT NULL,
    student_user_id VARCHAR(64) NOT NULL,
    student_name VARCHAR(255) NOT NULL,
    student_sbd VARCHAR(64) NULL,
    student_class VARCHAR(64) NULL,
    correct_count INT NOT NULL DEFAULT 0,
    total_questions INT NOT NULL DEFAULT 0,
    score10 DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    submitted_at_iso VARCHAR(64) NOT NULL,
    questions_snapshot_json JSON NULL,
    answers_json JSON NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_asub_assignment_id (assignment_id),
    INDEX idx_asub_class_id (class_id),
    INDEX idx_asub_user_id (student_user_id),
    CONSTRAINT fk_asub_assignment FOREIGN KEY (assignment_id) REFERENCES class_assignments(id) ON DELETE CASCADE,
    CONSTRAINT fk_asub_class FOREIGN KEY (class_id) REFERENCES private_classes(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS class_schedules (
    id VARCHAR(128) NOT NULL PRIMARY KEY,
    class_id VARCHAR(128) NOT NULL,
    day_key ENUM('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun') NOT NULL,
    week_start VARCHAR(32) NULL,
    time_slot VARCHAR(64) NOT NULL,
    subject_id VARCHAR(64) NOT NULL,
    topic VARCHAR(255) NOT NULL,
    room_or_note VARCHAR(255) NOT NULL,
    owner_teacher_id VARCHAR(64) NOT NULL,
    owner_teacher_name VARCHAR(255) NOT NULL,
    created_at_iso VARCHAR(64) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_csch_class_id (class_id),
    INDEX idx_csch_teacher_id (owner_teacher_id),
    CONSTRAINT fk_csch_class FOREIGN KEY (class_id) REFERENCES private_classes(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS class_feed_posts (
    id VARCHAR(128) NOT NULL PRIMARY KEY,
    class_id VARCHAR(128) NOT NULL,
    title VARCHAR(255) NOT NULL,
    content MEDIUMTEXT NOT NULL,
    pinned TINYINT(1) NOT NULL DEFAULT 0,
    reactions_json JSON NULL,
    owner_teacher_id VARCHAR(64) NOT NULL,
    owner_teacher_name VARCHAR(255) NOT NULL,
    created_at_iso VARCHAR(64) NOT NULL,
    updated_at_iso VARCHAR(64) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_cfeed_class_id (class_id),
    INDEX idx_cfeed_teacher_id (owner_teacher_id),
    CONSTRAINT fk_cfeed_class FOREIGN KEY (class_id) REFERENCES private_classes(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS class_feed_post_images (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    post_id VARCHAR(128) NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    image_name VARCHAR(255) NOT NULL,
    file_path VARCHAR(500) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_cfpi_post_id (post_id),
    CONSTRAINT fk_cfpi_post FOREIGN KEY (post_id) REFERENCES class_feed_posts(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS exam_submissions (
    id VARCHAR(128) NOT NULL PRIMARY KEY,
    exam_id VARCHAR(128) NOT NULL,
    exam_title VARCHAR(255) NOT NULL,
    room_code VARCHAR(64) NOT NULL,
    subject_id VARCHAR(64) NOT NULL,
    variant_code VARCHAR(32) NOT NULL,
    submitted_by_user_id VARCHAR(64) NULL,
    submitted_by_role VARCHAR(32) NULL,
    school_name VARCHAR(255) NULL,
    student_name VARCHAR(255) NOT NULL,
    student_sbd VARCHAR(64) NOT NULL,
    student_class VARCHAR(64) NOT NULL,
    started_at_iso VARCHAR(64) NOT NULL,
    submitted_at_iso VARCHAR(64) NOT NULL,
    elapsed_seconds INT NOT NULL DEFAULT 0,
    submission_reason ENUM('manual', 'timeout') NOT NULL DEFAULT 'manual',
    screen_leave_count INT NOT NULL DEFAULT 0,
    part1_score DECIMAL(6,2) NOT NULL DEFAULT 0.00,
    part2_score DECIMAL(6,2) NOT NULL DEFAULT 0.00,
    part3_score DECIMAL(6,2) NOT NULL DEFAULT 0.00,
    total_score DECIMAL(6,2) NOT NULL DEFAULT 0.00,
    max_possible_score DECIMAL(6,2) NOT NULL DEFAULT 10.00,
    part1_correct_count INT NOT NULL DEFAULT 0,
    part1_total INT NOT NULL DEFAULT 0,
    part2_correct_statements INT NOT NULL DEFAULT 0,
    part2_total_statements INT NOT NULL DEFAULT 0,
    part3_correct_count INT NOT NULL DEFAULT 0,
    part3_total INT NOT NULL DEFAULT 0,
    level_breakdown_json JSON NOT NULL,
    answers_json JSON NOT NULL,
    variant_snapshot_json JSON NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_sub_exam_id (exam_id),
    INDEX idx_sub_room_code (room_code),
    INDEX idx_sub_user_id (submitted_by_user_id),
    INDEX idx_sub_sbd (student_sbd)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS submission_question_results (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    submission_id VARCHAR(128) NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    question_id VARCHAR(128) NOT NULL,
    question_type ENUM('multiple_choice', 'true_false', 'short_answer') NOT NULL,
    cognitive_level ENUM('biet', 'hieu', 'van_dung') NOT NULL,
    earned DECIMAL(6,2) NOT NULL DEFAULT 0.00,
    max_score DECIMAL(6,2) NOT NULL DEFAULT 0.00,
    is_fully_correct TINYINT(1) NOT NULL DEFAULT 0,
    correct_statements_count INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_sqr_submission_id (submission_id),
    INDEX idx_sqr_question_id (question_id),
    CONSTRAINT fk_sqr_submission FOREIGN KEY (submission_id) REFERENCES exam_submissions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS submission_violations (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    submission_id VARCHAR(128) NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    violated_at_iso VARCHAR(64) NOT NULL,
    violation_type VARCHAR(64) NOT NULL,
    detail TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_sv_submission_id (submission_id),
    CONSTRAINT fk_sv_submission FOREIGN KEY (submission_id) REFERENCES exam_submissions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS submission_action_logs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    submission_id VARCHAR(128) NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    action_id VARCHAR(128) NOT NULL,
    action_timestamp_iso VARCHAR(64) NOT NULL,
    elapsed_seconds INT NOT NULL DEFAULT 0,
    action_type VARCHAR(64) NOT NULL,
    detail TEXT NOT NULL,
    metadata_json JSON NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_sal_submission_id (submission_id),
    CONSTRAINT fk_sal_submission FOREIGN KEY (submission_id) REFERENCES exam_submissions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS teacher_alerts (
    id VARCHAR(128) NOT NULL PRIMARY KEY,
    timestamp_iso VARCHAR(64) NOT NULL,
    student_name VARCHAR(255) NOT NULL,
    student_sbd VARCHAR(64) NOT NULL,
    student_class VARCHAR(64) NOT NULL,
    exam_id VARCHAR(128) NOT NULL,
    exam_title VARCHAR(255) NOT NULL,
    room_code VARCHAR(64) NOT NULL,
    variant_code VARCHAR(32) NOT NULL,
    action_type VARCHAR(64) NOT NULL,
    title VARCHAR(255) NOT NULL,
    detail TEXT NOT NULL,
    severity ENUM('critical', 'warning', 'info') NOT NULL DEFAULT 'info',
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    alert_category VARCHAR(64) NULL,
    class_id VARCHAR(128) NULL,
    class_name VARCHAR(255) NULL,
    class_code VARCHAR(64) NULL,
    join_request_id VARCHAR(128) NULL,
    requires_approval TINYINT(1) NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_ta_exam_id (exam_id),
    INDEX idx_ta_class_id (class_id),
    INDEX idx_ta_room_code (room_code)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS system_logs (
    id VARCHAR(128) NOT NULL PRIMARY KEY,
    timestamp_iso VARCHAR(64) NOT NULL,
    category VARCHAR(64) NOT NULL,
    level ENUM('info', 'warning', 'error') NOT NULL DEFAULT 'info',
    action VARCHAR(255) NOT NULL,
    detail TEXT NOT NULL,
    actor_name VARCHAR(255) NOT NULL,
    actor_role VARCHAR(32) NOT NULL,
    actor_id VARCHAR(64) NULL,
    target_label VARCHAR(255) NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_syslog_category (category),
    INDEX idx_syslog_actor_id (actor_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS support_threads (
    id VARCHAR(128) NOT NULL PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL,
    user_name VARCHAR(255) NOT NULL,
    user_email VARCHAR(255) NULL,
    user_role VARCHAR(32) NOT NULL,
    status ENUM('open', 'resolved') NOT NULL DEFAULT 'open',
    updated_at_iso VARCHAR(64) NOT NULL,
    unread_for_admin INT NOT NULL DEFAULT 0,
    unread_for_user INT NOT NULL DEFAULT 0,
    sort_order INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_sthread_user_id (user_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS support_messages (
    id VARCHAR(128) NOT NULL PRIMARY KEY,
    thread_id VARCHAR(128) NOT NULL,
    sender_id VARCHAR(64) NOT NULL,
    sender_name VARCHAR(255) NOT NULL,
    sender_role VARCHAR(32) NOT NULL,
    message_text MEDIUMTEXT NOT NULL,
    created_at_iso VARCHAR(64) NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_smsg_thread_id (thread_id),
    CONSTRAINT fk_smsg_thread FOREIGN KEY (thread_id) REFERENCES support_threads(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS support_message_attachments (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    message_id VARCHAR(128) NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    file_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(150) NOT NULL,
    file_size BIGINT UNSIGNED NOT NULL DEFAULT 0,
    file_path VARCHAR(500) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_sma_message_id (message_id),
    CONSTRAINT fk_sma_message FOREIGN KEY (message_id) REFERENCES support_messages(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

let pool: Pool | null = null;
let mysqlConnected = false;

export function isMysqlConnected(): boolean {
  return mysqlConnected && pool !== null;
}

export function getPool(): Pool | null {
  return pool;
}

export type SqlParamValue = string | number | boolean | Date | Buffer | null;

function normalizeSqlParams(params: unknown[] = []): SqlParamValue[] {
  return params.map((item) => {
    if (item === undefined || item === null) return null;
    if (
      typeof item === 'string' ||
      typeof item === 'number' ||
      typeof item === 'boolean' ||
      item instanceof Date ||
      Buffer.isBuffer(item)
    ) {
      return item;
    }
    return JSON.stringify(item);
  });
}

export async function query<T extends RowDataPacket[] | ResultSetHeader = RowDataPacket[]>(
  sql: string,
  params: unknown[] = [],
): Promise<T> {
  if (!pool) {
    throw new Error(XAMPP_MYSQL_ERROR_MESSAGE);
  }
  const [rows] = await pool.execute<T>(sql, normalizeSqlParams(params));
  return rows;
}

export async function connExecute<
  T extends RowDataPacket[] | ResultSetHeader = RowDataPacket[],
>(conn: PoolConnection, sql: string, params: unknown[] = []): Promise<T> {
  const [rows] = await conn.execute<T>(sql, normalizeSqlParams(params));
  return rows;
}

export async function withTransaction<T>(
  fn: (conn: PoolConnection) => Promise<T>,
): Promise<T> {
  if (!pool) {
    throw new Error(XAMPP_MYSQL_ERROR_MESSAGE);
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch {
      // Ignore rollback errors
    }
    throw err;
  } finally {
    conn.release();
  }
}

export async function initDatabase(options?: {
  forceAttempt?: boolean;
}): Promise<{ connected: boolean; error?: string }> {
  const cfg = getDbConfig();
  if (!cfg.host && !options?.forceAttempt) {
    mysqlConnected = false;
    return {
      connected: false,
      error: 'DB_HOST chưa được cấu hình — tự động dùng chế độ lưu tệp .data cục bộ.',
    };
  }

  const effectiveHost = cfg.host || 'localhost';
  const dbName = sanitizeSqlIdentifier(cfg.database);

  let bootstrapConn: mysql.Connection | null = null;
  try {
    bootstrapConn = await mysql.createConnection({
      host: effectiveHost,
      port: cfg.port,
      user: cfg.user,
      password: cfg.password,
      charset: 'utf8mb4',
      connectTimeout: 4000,
    });

    await bootstrapConn.query(
      `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    await bootstrapConn.end();
    bootstrapConn = null;

    if (pool) {
      await pool.end().catch(() => undefined);
      pool = null;
    }

    pool = mysql.createPool({
      host: effectiveHost,
      port: cfg.port,
      user: cfg.user,
      password: cfg.password,
      database: dbName,
      charset: 'utf8mb4',
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      connectTimeout: 5000,
    });

    const conn = await pool.getConnection();
    try {
      await conn.query("SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci");
      for (const ddl of SCHEMA_DDL_STATEMENTS) {
        await conn.query(ddl);
      }
      await conn.query(
        `INSERT IGNORE INTO system_config (
          config_key, allow_self_registration, allow_guest_preview,
          announcement_enabled, announcement_text, store_initialized, store_version
        ) VALUES ('default', 1, 1, 0, '', 0, 0)`,
      );
    } finally {
      conn.release();
    }

    mysqlConnected = true;
    console.log(
      `[mysql] Đã kết nối MySQL (${effectiveHost}:${cfg.port}/${dbName}) với utf8mb4.`,
    );
    return { connected: true };
  } catch (err) {
    mysqlConnected = false;
    if (bootstrapConn) {
      await bootstrapConn.end().catch(() => undefined);
    }
    if (pool) {
      await pool.end().catch(() => undefined);
      pool = null;
    }
    const detail = err instanceof Error ? err.message : String(err);
    console.error(`[mysql] ${XAMPP_MYSQL_ERROR_MESSAGE} (${detail})`);
    return {
      connected: false,
      error: `${XAMPP_MYSQL_ERROR_MESSAGE} (${detail})`,
    };
  }
}

export async function closePool(): Promise<void> {
  mysqlConnected = false;
  if (pool) {
    const active = pool;
    pool = null;
    await active.end().catch(() => undefined);
  }
}
