import bcrypt from 'bcryptjs';
import fs from 'fs';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import path from 'path';
import { APP_ROOT, connExecute, query, withTransaction } from './db';

const BCRYPT_ROUNDS = 10;
const BCRYPT_HASH_RE = /^\$2[aby]\$\d{2}\$.{53}$/;
const KNOWN_SEED_PASSWORD_IDS = new Set([
  'AD0001',
  'HV0001',
  'HV0002',
  'HV0003',
  'HV0004',
  'GV0001',
  'GV0002',
  'GV0003',
]);

export const UPLOADS_ROOT = path.resolve(APP_ROOT, 'uploads');

function ensureUploadsSubdir(subdir: string): string {
  const safeSubdir = subdir.replace(/[^a-zA-Z0-9_-]/g, '') || 'misc';
  const targetDir = path.resolve(UPLOADS_ROOT, safeSubdir);
  if (
    targetDir !== UPLOADS_ROOT &&
    !targetDir.startsWith(UPLOADS_ROOT + path.sep)
  ) {
    throw new Error('Đường dẫn thư mục uploads không hợp lệ.');
  }
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }
  return targetDir;
}

export function resolveSafeUploadPath(relPath: unknown): string | null {
  if (typeof relPath !== 'string' || !relPath.trim()) return null;
  const resolved = path.resolve(APP_ROOT, relPath.trim());
  if (!resolved.startsWith(UPLOADS_ROOT + path.sep)) {
    return null;
  }
  return resolved;
}

function sanitizeFileName(rawName: string): string {
  const base = path.basename(rawName || 'file.bin');
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  return cleaned || 'file.bin';
}

function sanitizeIdToken(rawId: string): string {
  const cleaned = (rawId || 'item').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  return cleaned || 'item';
}

export function saveDataUrlToUploads(
  subdir: string,
  baseId: string,
  fileName: string,
  dataUrl: unknown,
): string | null {
  if (typeof dataUrl !== 'string' || !dataUrl.trim()) return null;
  const trimmed = dataUrl.trim();
  const base64Match =
    /^data:([^;,]+)(?:;[^;,]+)*;base64,([A-Za-z0-9+/=\r\n]+)$/i.exec(trimmed);
  const plainMatch = !base64Match
    ? /^data:([^;,]*)(?:;[^;,]+)*,([\s\S]*)$/i.exec(trimmed)
    : null;
  if (!base64Match && !plainMatch) {
    return null;
  }
  try {
    const dir = ensureUploadsSubdir(subdir);
    const safeFile = `${sanitizeIdToken(baseId)}_${sanitizeFileName(fileName)}`;
    const dest = path.resolve(dir, safeFile);
    if (!dest.startsWith(UPLOADS_ROOT + path.sep)) {
      return null;
    }
    const buffer = base64Match
      ? Buffer.from(base64Match[2].replace(/\s+/g, ''), 'base64')
      : Buffer.from(decodeURIComponent(plainMatch![2]), 'utf8');
    fs.writeFileSync(dest, buffer);
    return path.relative(APP_ROOT, dest).replace(/\\/g, '/');
  } catch (err) {
    console.error('[uploads] Không thể lưu tệp lên đĩa:', err);
    return null;
  }
}

export function readUploadAsDataUrl(
  relPath: unknown,
  mimeType = 'application/octet-stream',
): string | undefined {
  const safeAbs = resolveSafeUploadPath(relPath);
  if (!safeAbs) return undefined;
  try {
    if (!fs.existsSync(safeAbs)) return undefined;
    const buf = fs.readFileSync(safeAbs);
    const safeMime = mimeType && mimeType.trim() ? mimeType.trim() : 'application/octet-stream';
    return `data:${safeMime};base64,${buf.toString('base64')}`;
  } catch {
    return undefined;
  }
}

export function removeUploadFile(relPath: unknown): void {
  const safeAbs = resolveSafeUploadPath(relPath);
  if (!safeAbs) return;
  try {
    if (fs.existsSync(safeAbs)) {
      fs.unlinkSync(safeAbs);
    }
  } catch {
    // Ignore file cleanup errors
  }
}

export function isBcryptHash(val: unknown): val is string {
  return typeof val === 'string' && BCRYPT_HASH_RE.test(val);
}

export async function hashWithBcrypt(secret: string): Promise<string> {
  if (isBcryptHash(secret)) return secret;
  return bcrypt.hash(secret, BCRYPT_ROUNDS);
}

export async function verifyWithBcrypt(
  plain: string,
  bcryptHash: string,
): Promise<boolean> {
  if (!plain || !isBcryptHash(bcryptHash)) return false;
  return bcrypt.compare(plain, bcryptHash);
}

function parseJsonCol<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'string') {
    if (!raw.trim()) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return raw as T;
}

function asStr(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : v === null || v === undefined ? fallback : String(v);
}

function asNullableStr(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const trimmed = v.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function asBoolInt(v: unknown, fallback = 0): 0 | 1 {
  if (v === undefined || v === null) return fallback ? 1 : 0;
  return v ? 1 : 0;
}

export interface PersistedStoreSnapshot {
  initialized: boolean;
  version: number;
  deletedAccountIds: string[];
  data: Record<string, unknown>;
}

type ShareResourceType =
  | 'question'
  | 'exam'
  | 'private_class'
  | 'class_material'
  | 'class_assignment'
  | 'class_schedule'
  | 'class_feed_post';

interface ShareGrantInput {
  teacherId?: string;
  teacherEmail?: string;
  teacherName?: string;
  permission?: string;
  sharedAt?: string;
}

async function replaceResourceSharesConn(
  conn: PoolConnection,
  resourceType: ShareResourceType,
  resourceId: string,
  sharesRaw: unknown,
): Promise<void> {
  await connExecute(
    conn,
    `DELETE FROM resource_shares WHERE resource_type = ? AND resource_id = ?`,
    [resourceType, resourceId],
  );
  if (!Array.isArray(sharesRaw)) return;
  for (const grant of sharesRaw as ShareGrantInput[]) {
    if (!grant || typeof grant !== 'object' || !grant.teacherId) continue;
    const perm = grant.permission === 'edit' ? 'edit' : 'view';
    await connExecute(
      conn,
      `INSERT INTO resource_shares (
        resource_type, resource_id, teacher_id, teacher_email, teacher_name, permission, shared_at_iso
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        teacher_email = VALUES(teacher_email),
        teacher_name = VALUES(teacher_name),
        permission = VALUES(permission),
        shared_at_iso = VALUES(shared_at_iso)`,
      [
        resourceType,
        resourceId,
        asStr(grant.teacherId),
        asStr(grant.teacherEmail),
        asStr(grant.teacherName),
        perm,
        asStr(grant.sharedAt, new Date().toISOString()),
      ],
    );
  }
}

export async function updateStoreVersionConn(
  conn: PoolConnection,
  initialized: boolean,
  version: number,
): Promise<void> {
  await connExecute(
    conn,
    `INSERT INTO system_config (
      config_key, allow_self_registration, allow_guest_preview, announcement_enabled, announcement_text, store_initialized, store_version
    ) VALUES ('default', 1, 1, 0, '', ?, ?)
    ON DUPLICATE KEY UPDATE
      store_initialized = VALUES(store_initialized),
      store_version = VALUES(store_version)`,
    [initialized ? 1 : 0, version],
  );
}

export async function upsertUserConn(
  conn: PoolConnection,
  acc: Record<string, unknown>,
  options?: { skipExisting?: boolean },
): Promise<boolean> {
  const id = asStr(acc.id).trim();
  const email = asStr(acc.email).trim().toLowerCase();
  if (!id || !email) return false;

  if (options?.skipExisting) {
    const existing = await connExecute<RowDataPacket[]>(
      conn,
      `SELECT id FROM users WHERE id = ? OR email = ? LIMIT 1`,
      [id, email],
    );
    if (existing.length > 0) return false;
  }

  const existingRows = await connExecute<RowDataPacket[]>(
    conn,
    `SELECT id, password_hash, client_auth_hash, password_salt, avatar_file_path FROM users WHERE id = ? LIMIT 1`,
    [id],
  );
  const existingRow = existingRows[0];

  const rawPassword = typeof acc.password === 'string' && acc.password ? acc.password : null;
  const incomingClientHash = asNullableStr(acc.passwordHash);
  const incomingSalt = asNullableStr(acc.salt);

  let bcryptHash: string;
  if (rawPassword) {
    bcryptHash = await hashWithBcrypt(rawPassword);
  } else if (existingRow?.password_hash && isBcryptHash(existingRow.password_hash) && !incomingClientHash) {
    bcryptHash = existingRow.password_hash;
  } else if (
    existingRow?.password_hash &&
    isBcryptHash(existingRow.password_hash) &&
    incomingClientHash &&
    existingRow.client_auth_hash === incomingClientHash
  ) {
    bcryptHash = existingRow.password_hash;
  } else if (KNOWN_SEED_PASSWORD_IDS.has(id) && !incomingClientHash) {
    bcryptHash = await hashWithBcrypt('123456');
  } else if (incomingClientHash) {
    bcryptHash = await hashWithBcrypt(incomingClientHash);
  } else if (KNOWN_SEED_PASSWORD_IDS.has(id)) {
    bcryptHash = await hashWithBcrypt('123456');
  } else {
    bcryptHash = await hashWithBcrypt(`${id}:${Date.now()}`);
  }

  const clientAuthHash =
    incomingClientHash ?? (existingRow?.client_auth_hash ? asStr(existingRow.client_auth_hash) : null);
  const passwordSalt =
    incomingSalt ?? (existingRow?.password_salt ? asStr(existingRow.password_salt) : null);

  let avatarFilePath: string | null = existingRow?.avatar_file_path
    ? asStr(existingRow.avatar_file_path)
    : null;
  let avatarUrl: string | null = asNullableStr(acc.avatarUrl);
  if (avatarUrl && avatarUrl.startsWith('data:image/')) {
    const saved = saveDataUrlToUploads('avatars', id, 'avatar.png', avatarUrl);
    if (saved) {
      avatarFilePath = saved;
      avatarUrl = `/${saved}`;
    }
  }

  const role =
    acc.role === 'admin' || acc.role === 'teacher' || acc.role === 'student'
      ? acc.role
      : 'student';

  await connExecute(
    conn,
    `INSERT INTO users (
      id, email, full_name, role, phone, student_sbd, student_class, school_name,
      subject_id, avatar_url, avatar_file_path, facebook_url,
      password_hash, client_auth_hash, password_salt, is_deleted, created_at_iso
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    ON DUPLICATE KEY UPDATE
      email = VALUES(email),
      full_name = VALUES(full_name),
      role = VALUES(role),
      phone = VALUES(phone),
      student_sbd = VALUES(student_sbd),
      student_class = VALUES(student_class),
      school_name = VALUES(school_name),
      subject_id = VALUES(subject_id),
      avatar_url = VALUES(avatar_url),
      avatar_file_path = VALUES(avatar_file_path),
      facebook_url = VALUES(facebook_url),
      password_hash = VALUES(password_hash),
      client_auth_hash = VALUES(client_auth_hash),
      password_salt = VALUES(password_salt),
      is_deleted = 0`,
    [
      id,
      email,
      asStr(acc.fullName, 'Người dùng'),
      role,
      asNullableStr(acc.phone),
      asNullableStr(acc.studentSbd),
      asNullableStr(acc.studentClass),
      asNullableStr(acc.schoolName),
      asNullableStr(acc.subject),
      avatarUrl,
      avatarFilePath,
      asNullableStr(acc.facebookUrl),
      bcryptHash,
      clientAuthHash,
      passwordSalt,
      asStr(acc.createdAt, new Date().toISOString()),
    ],
  );

  if (Array.isArray(acc.enrolledClassIds)) {
    await connExecute(conn, `DELETE FROM class_members WHERE user_id = ?`, [id]);
    for (const classId of acc.enrolledClassIds) {
      if (typeof classId !== 'string' || !classId.trim()) continue;
      const clsRows = await connExecute<RowDataPacket[]>(
        conn,
        `SELECT id FROM private_classes WHERE id = ? LIMIT 1`,
        [classId.trim()],
      );
      if (clsRows.length > 0) {
        await connExecute(
          conn,
          `INSERT IGNORE INTO class_members (class_id, user_id) VALUES (?, ?)`,
          [classId.trim(), id],
        );
      }
    }
  }

  return true;
}

export async function markUserDeletedConn(
  conn: PoolConnection,
  userId: string,
): Promise<void> {
  await connExecute(conn, `UPDATE users SET is_deleted = 1 WHERE id = ?`, [userId]);
}

export async function upsertQuestionConn(
  conn: PoolConnection,
  q: Record<string, unknown>,
  sortOrder = 0,
  options?: { skipExisting?: boolean },
): Promise<boolean> {
  const id = asStr(q.id).trim();
  if (!id) return false;
  if (options?.skipExisting) {
    const exists = await connExecute<RowDataPacket[]>(
      conn,
      `SELECT id FROM questions WHERE id = ? LIMIT 1`,
      [id],
    );
    if (exists.length > 0) return false;
  }

  const level =
    q.level === 'hieu' || q.level === 'van_dung' || q.level === 'biet' ? q.level : 'biet';
  const qType =
    q.type === 'true_false' || q.type === 'short_answer' || q.type === 'multiple_choice'
      ? q.type
      : 'multiple_choice';

  await connExecute(
    conn,
    `INSERT INTO questions (
      id, subject_id, grade, topic, cognitive_level, question_type, prompt,
      correct_option_index, short_answer, explanation, is_private,
      owner_teacher_id, owner_teacher_name, source_exam_id, source_exam_title,
      sort_order, created_at_iso
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      subject_id = VALUES(subject_id),
      grade = VALUES(grade),
      topic = VALUES(topic),
      cognitive_level = VALUES(cognitive_level),
      question_type = VALUES(question_type),
      prompt = VALUES(prompt),
      correct_option_index = VALUES(correct_option_index),
      short_answer = VALUES(short_answer),
      explanation = VALUES(explanation),
      is_private = VALUES(is_private),
      owner_teacher_id = VALUES(owner_teacher_id),
      owner_teacher_name = VALUES(owner_teacher_name),
      source_exam_id = VALUES(source_exam_id),
      source_exam_title = VALUES(source_exam_title),
      sort_order = VALUES(sort_order)`,
    [
      id,
      asStr(q.subject, 'toan'),
      asStr(q.grade, '12'),
      asStr(q.topic),
      level,
      qType,
      asStr(q.prompt),
      typeof q.correctOptionIndex === 'number' ? q.correctOptionIndex : null,
      asNullableStr(q.shortAnswer),
      asStr(q.explanation),
      asBoolInt(q.isPrivate, 0),
      asNullableStr(q.ownerTeacherId),
      asNullableStr(q.ownerTeacherName),
      asNullableStr(q.sourceExamId),
      asNullableStr(q.sourceExamTitle),
      sortOrder,
      asStr(q.createdAt, new Date().toISOString()),
    ],
  );

  await connExecute(conn, `DELETE FROM question_options WHERE question_id = ?`, [id]);
  if (Array.isArray(q.options)) {
    for (let i = 0; i < q.options.length; i += 1) {
      await connExecute(
        conn,
        `INSERT INTO question_options (question_id, option_index, option_text) VALUES (?, ?, ?)`,
        [id, i, asStr(q.options[i])],
      );
    }
  }

  await connExecute(conn, `DELETE FROM question_statements WHERE question_id = ?`, [id]);
  if (Array.isArray(q.statements)) {
    for (const stmt of q.statements) {
      if (!stmt || typeof stmt !== 'object') continue;
      const st = stmt as { id?: string; text?: string; isTrue?: boolean };
      const key = st.id === 'a' || st.id === 'b' || st.id === 'c' || st.id === 'd' ? st.id : null;
      if (!key) continue;
      await connExecute(
        conn,
        `INSERT INTO question_statements (question_id, stmt_key, stmt_text, is_true) VALUES (?, ?, ?, ?)`,
        [id, key, asStr(st.text), asBoolInt(st.isTrue, 0)],
      );
    }
  }

  await connExecute(conn, `DELETE FROM question_accepted_answers WHERE question_id = ?`, [id]);
  if (Array.isArray(q.acceptedAnswers)) {
    for (let i = 0; i < q.acceptedAnswers.length; i += 1) {
      const val = asStr(q.acceptedAnswers[i]).trim();
      if (!val) continue;
      await connExecute(
        conn,
        `INSERT INTO question_accepted_answers (question_id, sort_order, answer_value) VALUES (?, ?, ?)`,
        [id, i, val],
      );
    }
  }

  await replaceResourceSharesConn(conn, 'question', id, q.sharedWith);
  return true;
}

export async function upsertQuestionBankFileConn(
  conn: PoolConnection,
  file: Record<string, unknown>,
  options?: { skipExisting?: boolean },
): Promise<boolean> {
  const id = asStr(file.id).trim();
  const uploaderId = asStr(file.uploaderId).trim();
  const fileName = asStr(file.fileName).trim();
  if (!id || !uploaderId || !fileName) return false;

  if (options?.skipExisting) {
    const exists = await connExecute<RowDataPacket[]>(
      conn,
      `SELECT id FROM question_bank_files WHERE id = ? LIMIT 1`,
      [id],
    );
    if (exists.length > 0) return false;
  }

  const existing = await connExecute<RowDataPacket[]>(
    conn,
    `SELECT file_path FROM question_bank_files WHERE id = ? LIMIT 1`,
    [id],
  );
  let filePath: string | null = existing[0]?.file_path ? asStr(existing[0].file_path) : null;
  if (typeof file.rawDataUrl === 'string' && file.rawDataUrl.startsWith('data:')) {
    const saved = saveDataUrlToUploads('question-bank', id, fileName, file.rawDataUrl);
    if (saved) filePath = saved;
  }

  const kind = file.kind === 'answer' ? 'answer' : 'question';
  const uploaderRole =
    file.uploaderRole === 'admin' || file.uploaderRole === 'teacher' || file.uploaderRole === 'student'
      ? file.uploaderRole
      : 'teacher';

  await connExecute(
    conn,
    `INSERT INTO question_bank_files (
      id, kind, file_name, format, mime_type, file_size, uploaded_at_iso,
      uploader_id, uploader_name, uploader_role, subject_id, grade,
      exam_code, exam_title, question_count, paired_file_id, paired_file_name,
      text_content, file_path
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      kind = VALUES(kind),
      file_name = VALUES(file_name),
      format = VALUES(format),
      mime_type = VALUES(mime_type),
      file_size = VALUES(file_size),
      uploaded_at_iso = VALUES(uploaded_at_iso),
      uploader_id = VALUES(uploader_id),
      uploader_name = VALUES(uploader_name),
      uploader_role = VALUES(uploader_role),
      subject_id = VALUES(subject_id),
      grade = VALUES(grade),
      exam_code = VALUES(exam_code),
      exam_title = VALUES(exam_title),
      question_count = VALUES(question_count),
      paired_file_id = VALUES(paired_file_id),
      paired_file_name = VALUES(paired_file_name),
      text_content = VALUES(text_content),
      file_path = VALUES(file_path)`,
    [
      id,
      kind,
      fileName,
      asStr(file.format, 'Other'),
      asStr(file.mimeType, 'application/octet-stream'),
      asNum(file.fileSize, 0),
      asStr(file.uploadedAt, new Date().toISOString()),
      uploaderId,
      asStr(file.uploaderName),
      uploaderRole,
      asStr(file.subject, 'toan'),
      asStr(file.grade, '12'),
      asNullableStr(file.examCode),
      asNullableStr(file.examTitle),
      typeof file.questionCount === 'number' ? file.questionCount : null,
      asNullableStr(file.pairedFileId),
      asNullableStr(file.pairedFileName),
      asNullableStr(file.textContent),
      filePath,
    ],
  );

  await connExecute(conn, `DELETE FROM question_bank_file_questions WHERE file_id = ?`, [id]);
  if (Array.isArray(file.questionIds)) {
    for (let i = 0; i < file.questionIds.length; i += 1) {
      const qid = asStr(file.questionIds[i]).trim();
      if (!qid) continue;
      await connExecute(
        conn,
        `INSERT IGNORE INTO question_bank_file_questions (file_id, question_id, sort_order) VALUES (?, ?, ?)`,
        [id, qid, i],
      );
    }
  }
  return true;
}

export async function upsertPrivateClassConn(
  conn: PoolConnection,
  cls: Record<string, unknown>,
  sortOrder = 0,
  options?: { skipExisting?: boolean },
): Promise<boolean> {
  const id = asStr(cls.id).trim();
  if (!id) return false;

  if (options?.skipExisting) {
    const exists = await connExecute<RowDataPacket[]>(
      conn,
      `SELECT id FROM private_classes WHERE id = ? LIMIT 1`,
      [id],
    );
    if (exists.length > 0) return false;
  }

  const existing = await connExecute<RowDataPacket[]>(
    conn,
    `SELECT avatar_file_path FROM private_classes WHERE id = ? LIMIT 1`,
    [id],
  );
  let avatarFilePath: string | null = existing[0]?.avatar_file_path
    ? asStr(existing[0].avatar_file_path)
    : null;
  let avatarUrl = asNullableStr(cls.avatarUrl);
  if (avatarUrl && avatarUrl.startsWith('data:image/')) {
    const saved = saveDataUrlToUploads('avatars', `class_${id}`, 'class_avatar.png', avatarUrl);
    if (saved) {
      avatarFilePath = saved;
      avatarUrl = `/${saved}`;
    }
  }

  await connExecute(
    conn,
    `INSERT INTO private_classes (
      id, class_code, name, grade, subject_id, description, avatar_url, avatar_file_path,
      require_approval, owner_teacher_id, owner_teacher_name, sort_order, created_at_iso
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      class_code = VALUES(class_code),
      name = VALUES(name),
      grade = VALUES(grade),
      subject_id = VALUES(subject_id),
      description = VALUES(description),
      avatar_url = VALUES(avatar_url),
      avatar_file_path = VALUES(avatar_file_path),
      require_approval = VALUES(require_approval),
      owner_teacher_id = VALUES(owner_teacher_id),
      owner_teacher_name = VALUES(owner_teacher_name),
      sort_order = VALUES(sort_order)`,
    [
      id,
      asNullableStr(cls.classCode),
      asStr(cls.name),
      asStr(cls.grade, '12'),
      asNullableStr(cls.subject),
      asNullableStr(cls.description),
      avatarUrl,
      avatarFilePath,
      asBoolInt(cls.requireApproval, 0),
      asStr(cls.ownerTeacherId),
      asStr(cls.ownerTeacherName),
      sortOrder,
      asStr(cls.createdAt, new Date().toISOString()),
    ],
  );

  await replaceResourceSharesConn(conn, 'private_class', id, cls.sharedWith);
  return true;
}

async function classExistsConn(conn: PoolConnection, classId: string): Promise<boolean> {
  if (!classId) return false;
  const rows = await connExecute<RowDataPacket[]>(
    conn,
    `SELECT id FROM private_classes WHERE id = ? LIMIT 1`,
    [classId],
  );
  return rows.length > 0;
}

export async function upsertClassJoinRequestConn(
  conn: PoolConnection,
  reqItem: Record<string, unknown>,
  options?: { skipExisting?: boolean },
): Promise<boolean> {
  const id = asStr(reqItem.id).trim();
  const classId = asStr(reqItem.classId).trim();
  if (!id || !classId || !(await classExistsConn(conn, classId))) return false;

  if (options?.skipExisting) {
    const exists = await connExecute<RowDataPacket[]>(
      conn,
      `SELECT id FROM class_join_requests WHERE id = ? LIMIT 1`,
      [id],
    );
    if (exists.length > 0) return false;
  }

  const status =
    reqItem.status === 'approved' || reqItem.status === 'rejected' || reqItem.status === 'pending'
      ? reqItem.status
      : 'pending';
  const studentUserId = asStr(reqItem.studentUserId).trim();

  await connExecute(
    conn,
    `INSERT INTO class_join_requests (
      id, class_id, class_code, student_user_id, student_name, student_sbd,
      student_class, student_email, status, requested_at_iso, reviewed_at_iso,
      reviewed_by_teacher_name
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      class_id = VALUES(class_id),
      class_code = VALUES(class_code),
      student_user_id = VALUES(student_user_id),
      student_name = VALUES(student_name),
      student_sbd = VALUES(student_sbd),
      student_class = VALUES(student_class),
      student_email = VALUES(student_email),
      status = VALUES(status),
      requested_at_iso = VALUES(requested_at_iso),
      reviewed_at_iso = VALUES(reviewed_at_iso),
      reviewed_by_teacher_name = VALUES(reviewed_by_teacher_name)`,
    [
      id,
      classId,
      asStr(reqItem.classCode),
      studentUserId,
      asStr(reqItem.studentName),
      asNullableStr(reqItem.studentSbd),
      asNullableStr(reqItem.studentClass),
      asNullableStr(reqItem.studentEmail),
      status,
      asStr(reqItem.requestedAt, new Date().toISOString()),
      asNullableStr(reqItem.reviewedAt),
      asNullableStr(reqItem.reviewedByTeacherName),
    ],
  );

  // Sync class_members when approved for an actual user
  if (studentUserId) {
    const uRows = await connExecute<RowDataPacket[]>(
      conn,
      `SELECT id FROM users WHERE id = ? AND is_deleted = 0 LIMIT 1`,
      [studentUserId],
    );
    if (uRows.length > 0) {
      if (status === 'approved') {
        await connExecute(
          conn,
          `INSERT IGNORE INTO class_members (class_id, user_id) VALUES (?, ?)`,
          [classId, studentUserId],
        );
      } else {
        await connExecute(
          conn,
          `DELETE FROM class_members WHERE class_id = ? AND user_id = ?`,
          [classId, studentUserId],
        );
      }
    }
  }

  return true;
}

export async function upsertExamConn(
  conn: PoolConnection,
  exam: Record<string, unknown>,
  sortOrder = 0,
  options?: { skipExisting?: boolean },
): Promise<boolean> {
  const id = asStr(exam.id).trim();
  if (!id) return false;

  if (options?.skipExisting) {
    const exists = await connExecute<RowDataPacket[]>(
      conn,
      `SELECT id FROM exams WHERE id = ? LIMIT 1`,
      [id],
    );
    if (exists.length > 0) return false;
  }

  const visScope =
    exam.visibilityScope === 'public' ||
    exam.visibilityScope === 'class' ||
    exam.visibilityScope === 'private'
      ? exam.visibilityScope
      : null;
  const category =
    exam.category === 'tot_nghiep_2025' ||
    exam.category === 'cuoi_ky' ||
    exam.category === 'giua_ky' ||
    exam.category === 'thuong_xuyen'
      ? exam.category
      : 'tot_nghiep_2025';
  const status =
    exam.status === 'active' || exam.status === 'draft' || exam.status === 'closed'
      ? exam.status
      : 'active';

  const rawExamPwd = asNullableStr(exam.examPassword);
  const examPwdHash = rawExamPwd ? await hashWithBcrypt(rawExamPwd) : null;

  await connExecute(
    conn,
    `INSERT INTO exams (
      id, room_code, title, subject_id, grade, visibility_scope, is_private,
      owner_teacher_id, owner_teacher_name, private_class_id, scheduled_start_at,
      category, duration, duration_minutes, auto_submit_on_timeout, warning_minutes,
      exam_password_enabled, exam_password, exam_password_hash, max_attempts, status,
      part1_point_per_q, part2_point_max_per_q, part3_point_per_q,
      shuffle_questions, shuffle_options, strict_proctoring, show_solutions_after_submit,
      created_by, sort_order, created_at_iso
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      room_code = VALUES(room_code),
      title = VALUES(title),
      subject_id = VALUES(subject_id),
      grade = VALUES(grade),
      visibility_scope = VALUES(visibility_scope),
      is_private = VALUES(is_private),
      owner_teacher_id = VALUES(owner_teacher_id),
      owner_teacher_name = VALUES(owner_teacher_name),
      private_class_id = VALUES(private_class_id),
      scheduled_start_at = VALUES(scheduled_start_at),
      category = VALUES(category),
      duration = VALUES(duration),
      duration_minutes = VALUES(duration_minutes),
      auto_submit_on_timeout = VALUES(auto_submit_on_timeout),
      warning_minutes = VALUES(warning_minutes),
      exam_password_enabled = VALUES(exam_password_enabled),
      exam_password = VALUES(exam_password),
      exam_password_hash = VALUES(exam_password_hash),
      max_attempts = VALUES(max_attempts),
      status = VALUES(status),
      part1_point_per_q = VALUES(part1_point_per_q),
      part2_point_max_per_q = VALUES(part2_point_max_per_q),
      part3_point_per_q = VALUES(part3_point_per_q),
      shuffle_questions = VALUES(shuffle_questions),
      shuffle_options = VALUES(shuffle_options),
      strict_proctoring = VALUES(strict_proctoring),
      show_solutions_after_submit = VALUES(show_solutions_after_submit),
      created_by = VALUES(created_by),
      sort_order = VALUES(sort_order)`,
    [
      id,
      asStr(exam.roomCode),
      asStr(exam.title),
      asStr(exam.subject, 'toan'),
      asStr(exam.grade, '12'),
      visScope,
      asBoolInt(exam.isPrivate, 0),
      asNullableStr(exam.ownerTeacherId),
      asNullableStr(exam.ownerTeacherName),
      asNullableStr(exam.privateClassId),
      asNullableStr(exam.scheduledStartAt),
      category,
      asNum(exam.duration, asNum(exam.durationMinutes, 45)),
      asNum(exam.durationMinutes, asNum(exam.duration, 45)),
      asBoolInt(exam.autoSubmitOnTimeout, 1),
      typeof exam.warningMinutes === 'number' ? exam.warningMinutes : null,
      asBoolInt(exam.examPasswordEnabled, 0),
      rawExamPwd,
      examPwdHash,
      typeof exam.maxAttempts === 'number' ? exam.maxAttempts : null,
      status,
      asNum(exam.part1PointPerQ, 0.25),
      asNum(exam.part2PointMaxPerQ, 1),
      asNum(exam.part3PointPerQ, 0.5),
      asBoolInt(exam.shuffleQuestions, 1),
      asBoolInt(exam.shuffleOptions, 1),
      asBoolInt(exam.strictProctoring, 1),
      asBoolInt(exam.showSolutionsAfterSubmit, 1),
      asStr(exam.createdBy, 'Hệ thống'),
      sortOrder,
      asStr(exam.createdAt, new Date().toISOString()),
    ],
  );

  await connExecute(conn, `DELETE FROM exam_target_classes WHERE exam_id = ?`, [id]);
  if (Array.isArray(exam.targetClasses)) {
    for (const clsName of exam.targetClasses) {
      const clean = asStr(clsName).trim();
      if (!clean) continue;
      await connExecute(
        conn,
        `INSERT IGNORE INTO exam_target_classes (exam_id, class_name) VALUES (?, ?)`,
        [id, clean],
      );
    }
  }

  await connExecute(conn, `DELETE FROM exam_questions WHERE exam_id = ?`, [id]);
  const insertPartIds = async (partNum: 1 | 2 | 3, idsRaw: unknown) => {
    if (!Array.isArray(idsRaw)) return;
    for (let i = 0; i < idsRaw.length; i += 1) {
      const qid = asStr(idsRaw[i]).trim();
      if (!qid) continue;
      await connExecute(
        conn,
        `INSERT INTO exam_questions (exam_id, part_number, question_id, sort_order) VALUES (?, ?, ?, ?)`,
        [id, partNum, qid, i],
      );
    }
  };
  await insertPartIds(1, exam.part1QuestionIds);
  await insertPartIds(2, exam.part2QuestionIds);
  await insertPartIds(3, exam.part3QuestionIds);

  await replaceResourceSharesConn(conn, 'exam', id, exam.sharedWith);
  return true;
}

export async function upsertClassMaterialConn(
  conn: PoolConnection,
  mat: Record<string, unknown>,
  options?: { skipExisting?: boolean },
): Promise<boolean> {
  const id = asStr(mat.id).trim();
  const classId = asStr(mat.classId).trim();
  if (!id || !classId || !(await classExistsConn(conn, classId))) return false;

  if (options?.skipExisting) {
    const exists = await connExecute<RowDataPacket[]>(
      conn,
      `SELECT id FROM class_materials WHERE id = ? LIMIT 1`,
      [id],
    );
    if (exists.length > 0) return false;
  }

  const existing = await connExecute<RowDataPacket[]>(
    conn,
    `SELECT attachment_file_path FROM class_materials WHERE id = ? LIMIT 1`,
    [id],
  );
  let attachmentFilePath: string | null = existing[0]?.attachment_file_path
    ? asStr(existing[0].attachment_file_path)
    : null;
  if (
    typeof mat.attachmentDataUrl === 'string' &&
    mat.attachmentDataUrl.startsWith('data:')
  ) {
    const saved = saveDataUrlToUploads(
      'materials',
      id,
      asStr(mat.attachmentName, 'material.bin'),
      mat.attachmentDataUrl,
    );
    if (saved) attachmentFilePath = saved;
  }

  await connExecute(
    conn,
    `INSERT INTO class_materials (
      id, class_id, title, subject_id, grade, category, summary, content_text,
      attachment_name, attachment_mime_type, attachment_size, attachment_file_path,
      owner_teacher_id, owner_teacher_name, created_at_iso
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      class_id = VALUES(class_id),
      title = VALUES(title),
      subject_id = VALUES(subject_id),
      grade = VALUES(grade),
      category = VALUES(category),
      summary = VALUES(summary),
      content_text = VALUES(content_text),
      attachment_name = VALUES(attachment_name),
      attachment_mime_type = VALUES(attachment_mime_type),
      attachment_size = VALUES(attachment_size),
      attachment_file_path = VALUES(attachment_file_path),
      owner_teacher_id = VALUES(owner_teacher_id),
      owner_teacher_name = VALUES(owner_teacher_name)`,
    [
      id,
      classId,
      asStr(mat.title),
      asStr(mat.subject, 'toan'),
      asStr(mat.grade, '12'),
      asStr(mat.category),
      asStr(mat.summary),
      asStr(mat.contentText),
      asNullableStr(mat.attachmentName),
      asNullableStr(mat.attachmentMimeType),
      typeof mat.attachmentSize === 'number' ? mat.attachmentSize : null,
      attachmentFilePath,
      asStr(mat.ownerTeacherId),
      asStr(mat.ownerTeacherName),
      asStr(mat.createdAt, new Date().toISOString()),
    ],
  );

  await connExecute(
    conn,
    `DELETE FROM class_material_key_points WHERE material_id = ?`,
    [id],
  );
  if (Array.isArray(mat.keyPoints)) {
    for (let i = 0; i < mat.keyPoints.length; i += 1) {
      await connExecute(
        conn,
        `INSERT INTO class_material_key_points (material_id, sort_order, point_text) VALUES (?, ?, ?)`,
        [id, i, asStr(mat.keyPoints[i])],
      );
    }
  }

  await replaceResourceSharesConn(conn, 'class_material', id, mat.sharedWith);
  return true;
}

export async function upsertClassAssignmentConn(
  conn: PoolConnection,
  asg: Record<string, unknown>,
  options?: { skipExisting?: boolean },
): Promise<boolean> {
  const id = asStr(asg.id).trim();
  const classId = asStr(asg.classId).trim();
  if (!id || !classId || !(await classExistsConn(conn, classId))) return false;

  if (options?.skipExisting) {
    const exists = await connExecute<RowDataPacket[]>(
      conn,
      `SELECT id FROM class_assignments WHERE id = ? LIMIT 1`,
      [id],
    );
    if (exists.length > 0) return false;
  }

  const existing = await connExecute<RowDataPacket[]>(
    conn,
    `SELECT question_file_path, answer_file_path FROM class_assignments WHERE id = ? LIMIT 1`,
    [id],
  );
  let qFilePath: string | null = existing[0]?.question_file_path
    ? asStr(existing[0].question_file_path)
    : null;
  let aFilePath: string | null = existing[0]?.answer_file_path
    ? asStr(existing[0].answer_file_path)
    : null;

  const qFile =
    asg.questionFile && typeof asg.questionFile === 'object'
      ? (asg.questionFile as Record<string, unknown>)
      : null;
  if (qFile && typeof qFile.dataUrl === 'string' && qFile.dataUrl.startsWith('data:')) {
    const saved = saveDataUrlToUploads(
      'assignments',
      `${id}_q`,
      asStr(qFile.name, 'question.bin'),
      qFile.dataUrl,
    );
    if (saved) qFilePath = saved;
  }

  const aFile =
    asg.answerFile && typeof asg.answerFile === 'object'
      ? (asg.answerFile as Record<string, unknown>)
      : null;
  if (aFile && typeof aFile.dataUrl === 'string' && aFile.dataUrl.startsWith('data:')) {
    const saved = saveDataUrlToUploads(
      'assignments',
      `${id}_a`,
      asStr(aFile.name, 'answer.bin'),
      aFile.dataUrl,
    );
    if (saved) aFilePath = saved;
  }

  await connExecute(
    conn,
    `INSERT INTO class_assignments (
      id, class_id, title, subject_id, grade, description, due_date_label,
      estimated_minutes, related_room_code, question_count, questions_json,
      question_file_name, question_file_mime, question_file_size, question_file_path, question_file_preview,
      answer_file_name, answer_file_mime, answer_file_size, answer_file_path, answer_file_preview,
      owner_teacher_id, owner_teacher_name, created_at_iso
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      class_id = VALUES(class_id),
      title = VALUES(title),
      subject_id = VALUES(subject_id),
      grade = VALUES(grade),
      description = VALUES(description),
      due_date_label = VALUES(due_date_label),
      estimated_minutes = VALUES(estimated_minutes),
      related_room_code = VALUES(related_room_code),
      question_count = VALUES(question_count),
      questions_json = VALUES(questions_json),
      question_file_name = VALUES(question_file_name),
      question_file_mime = VALUES(question_file_mime),
      question_file_size = VALUES(question_file_size),
      question_file_path = VALUES(question_file_path),
      question_file_preview = VALUES(question_file_preview),
      answer_file_name = VALUES(answer_file_name),
      answer_file_mime = VALUES(answer_file_mime),
      answer_file_size = VALUES(answer_file_size),
      answer_file_path = VALUES(answer_file_path),
      answer_file_preview = VALUES(answer_file_preview),
      owner_teacher_id = VALUES(owner_teacher_id),
      owner_teacher_name = VALUES(owner_teacher_name)`,
    [
      id,
      classId,
      asStr(asg.title),
      asStr(asg.subject, 'toan'),
      asStr(asg.grade, '12'),
      asStr(asg.description),
      asStr(asg.dueDateLabel),
      asNum(asg.estimatedMinutes, 15),
      asNullableStr(asg.relatedRoomCode),
      typeof asg.questionCount === 'number' ? asg.questionCount : null,
      Array.isArray(asg.questions) ? JSON.stringify(asg.questions) : null,
      qFile ? asNullableStr(qFile.name) : null,
      qFile ? asNullableStr(qFile.mimeType) : null,
      qFile && typeof qFile.size === 'number' ? qFile.size : null,
      qFilePath,
      qFile ? asNullableStr(qFile.textPreview) : null,
      aFile ? asNullableStr(aFile.name) : null,
      aFile ? asNullableStr(aFile.mimeType) : null,
      aFile && typeof aFile.size === 'number' ? aFile.size : null,
      aFilePath,
      aFile ? asNullableStr(aFile.textPreview) : null,
      asStr(asg.ownerTeacherId),
      asStr(asg.ownerTeacherName),
      asStr(asg.createdAt, new Date().toISOString()),
    ],
  );

  await replaceResourceSharesConn(conn, 'class_assignment', id, asg.sharedWith);
  return true;
}

export async function upsertAssignmentSubmissionConn(
  conn: PoolConnection,
  sub: Record<string, unknown>,
  options?: { skipExisting?: boolean },
): Promise<boolean> {
  const id = asStr(sub.id).trim();
  const assignmentId = asStr(sub.assignmentId).trim();
  const classId = asStr(sub.classId).trim();
  if (!id || !assignmentId || !classId) return false;

  const asgRows = await connExecute<RowDataPacket[]>(
    conn,
    `SELECT id FROM class_assignments WHERE id = ? AND class_id = ? LIMIT 1`,
    [assignmentId, classId],
  );
  if (asgRows.length === 0) return false;

  if (options?.skipExisting) {
    const exists = await connExecute<RowDataPacket[]>(
      conn,
      `SELECT id FROM assignment_submissions WHERE id = ? LIMIT 1`,
      [id],
    );
    if (exists.length > 0) return false;
  }

  await connExecute(
    conn,
    `INSERT INTO assignment_submissions (
      id, assignment_id, class_id, student_user_id, student_name, student_sbd,
      student_class, correct_count, total_questions, score10, submitted_at_iso,
      questions_snapshot_json, answers_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      correct_count = VALUES(correct_count),
      total_questions = VALUES(total_questions),
      score10 = VALUES(score10),
      submitted_at_iso = VALUES(submitted_at_iso),
      questions_snapshot_json = VALUES(questions_snapshot_json),
      answers_json = VALUES(answers_json)`,
    [
      id,
      assignmentId,
      classId,
      asStr(sub.studentUserId),
      asStr(sub.studentName),
      asNullableStr(sub.studentSbd),
      asNullableStr(sub.studentClass),
      asNum(sub.correctCount, 0),
      asNum(sub.totalQuestions, 0),
      asNum(sub.score10, 0),
      asStr(sub.submittedAt, new Date().toISOString()),
      Array.isArray(sub.questionsSnapshot) ? JSON.stringify(sub.questionsSnapshot) : null,
      sub.answers && typeof sub.answers === 'object' ? JSON.stringify(sub.answers) : null,
    ],
  );
  return true;
}

export async function upsertClassScheduleConn(
  conn: PoolConnection,
  slot: Record<string, unknown>,
  options?: { skipExisting?: boolean },
): Promise<boolean> {
  const id = asStr(slot.id).trim();
  const classId = asStr(slot.classId).trim();
  if (!id || !classId || !(await classExistsConn(conn, classId))) return false;

  if (options?.skipExisting) {
    const exists = await connExecute<RowDataPacket[]>(
      conn,
      `SELECT id FROM class_schedules WHERE id = ? LIMIT 1`,
      [id],
    );
    if (exists.length > 0) return false;
  }

  const validDays = new Set(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
  const dayKey = validDays.has(asStr(slot.dayKey)) ? asStr(slot.dayKey) : 'mon';

  await connExecute(
    conn,
    `INSERT INTO class_schedules (
      id, class_id, day_key, week_start, time_slot, subject_id, topic,
      room_or_note, owner_teacher_id, owner_teacher_name, created_at_iso
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      class_id = VALUES(class_id),
      day_key = VALUES(day_key),
      week_start = VALUES(week_start),
      time_slot = VALUES(time_slot),
      subject_id = VALUES(subject_id),
      topic = VALUES(topic),
      room_or_note = VALUES(room_or_note),
      owner_teacher_id = VALUES(owner_teacher_id),
      owner_teacher_name = VALUES(owner_teacher_name)`,
    [
      id,
      classId,
      dayKey,
      asNullableStr(slot.weekStart),
      asStr(slot.timeSlot),
      asStr(slot.subject, 'toan'),
      asStr(slot.topic),
      asStr(slot.roomOrNote),
      asStr(slot.ownerTeacherId),
      asStr(slot.ownerTeacherName),
      asStr(slot.createdAt, new Date().toISOString()),
    ],
  );

  await replaceResourceSharesConn(conn, 'class_schedule', id, slot.sharedWith);
  return true;
}

export async function upsertClassFeedPostConn(
  conn: PoolConnection,
  post: Record<string, unknown>,
  options?: { skipExisting?: boolean },
): Promise<boolean> {
  const id = asStr(post.id).trim();
  const classId = asStr(post.classId).trim();
  if (!id || !classId || !(await classExistsConn(conn, classId))) return false;

  if (options?.skipExisting) {
    const exists = await connExecute<RowDataPacket[]>(
      conn,
      `SELECT id FROM class_feed_posts WHERE id = ? LIMIT 1`,
      [id],
    );
    if (exists.length > 0) return false;
  }

  await connExecute(
    conn,
    `INSERT INTO class_feed_posts (
      id, class_id, title, content, pinned, reactions_json,
      owner_teacher_id, owner_teacher_name, created_at_iso, updated_at_iso
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      class_id = VALUES(class_id),
      title = VALUES(title),
      content = VALUES(content),
      pinned = VALUES(pinned),
      reactions_json = VALUES(reactions_json),
      owner_teacher_id = VALUES(owner_teacher_id),
      owner_teacher_name = VALUES(owner_teacher_name),
      updated_at_iso = VALUES(updated_at_iso)`,
    [
      id,
      classId,
      asStr(post.title),
      asStr(post.content),
      asBoolInt(post.pinned, 0),
      post.reactions && typeof post.reactions === 'object'
        ? JSON.stringify(post.reactions)
        : null,
      asStr(post.ownerTeacherId),
      asStr(post.ownerTeacherName),
      asStr(post.createdAt, new Date().toISOString()),
      asNullableStr(post.updatedAt),
    ],
  );

  await connExecute(conn, `DELETE FROM class_feed_post_images WHERE post_id = ?`, [id]);
  if (Array.isArray(post.images)) {
    for (let i = 0; i < post.images.length; i += 1) {
      const img = post.images[i];
      if (!img || typeof img !== 'object') continue;
      const rec = img as { name?: string; dataUrl?: string };
      const imgName = asStr(rec.name, `image_${i + 1}.png`);
      let filePath = asStr(rec.dataUrl);
      if (filePath.startsWith('data:')) {
        const saved = saveDataUrlToUploads('feed', `${id}_${i}`, imgName, filePath);
        if (saved) filePath = saved;
      }
      if (!filePath) continue;
      await connExecute(
        conn,
        `INSERT INTO class_feed_post_images (post_id, sort_order, image_name, file_path) VALUES (?, ?, ?, ?)`,
        [id, i, imgName, filePath],
      );
    }
  }

  await replaceResourceSharesConn(conn, 'class_feed_post', id, post.sharedWith);
  return true;
}

export async function upsertExamSubmissionConn(
  conn: PoolConnection,
  sub: Record<string, unknown>,
  sortOrder = 0,
  options?: { skipExisting?: boolean; logSubmissionHistory?: boolean },
): Promise<boolean> {
  const id = asStr(sub.id).trim();
  if (!id) return false;

  if (options?.skipExisting) {
    const exists = await connExecute<RowDataPacket[]>(
      conn,
      `SELECT id FROM exam_submissions WHERE id = ? LIMIT 1`,
      [id],
    );
    if (exists.length > 0) return false;
  }

  const reason = sub.submissionReason === 'timeout' ? 'timeout' : 'manual';
  const defaultBreakdown = {
    biet: { earned: 0, max: 0 },
    hieu: { earned: 0, max: 0 },
    van_dung: { earned: 0, max: 0 },
  };
  const defaultAnswers = { part1: {}, part2: {}, part3: {}, flagged: {} };
  const defaultVariant = { variantCode: asStr(sub.variantCode, '0000'), part1: [], part2: [], part3: [] };

  await connExecute(
    conn,
    `INSERT INTO exam_submissions (
      id, exam_id, exam_title, room_code, subject_id, variant_code,
      submitted_by_user_id, submitted_by_role, school_name, student_name,
      student_sbd, student_class, started_at_iso, submitted_at_iso,
      elapsed_seconds, submission_reason, screen_leave_count,
      part1_score, part2_score, part3_score, total_score, max_possible_score,
      part1_correct_count, part1_total, part2_correct_statements, part2_total_statements,
      part3_correct_count, part3_total,
      level_breakdown_json, answers_json, variant_snapshot_json, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      total_score = VALUES(total_score),
      part1_score = VALUES(part1_score),
      part2_score = VALUES(part2_score),
      part3_score = VALUES(part3_score),
      level_breakdown_json = VALUES(level_breakdown_json),
      answers_json = VALUES(answers_json),
      variant_snapshot_json = VALUES(variant_snapshot_json),
      sort_order = VALUES(sort_order)`,
    [
      id,
      asStr(sub.examId),
      asStr(sub.examTitle),
      asStr(sub.roomCode),
      asStr(sub.subject, 'toan'),
      asStr(sub.variantCode, '0000'),
      asNullableStr(sub.submittedByUserId),
      asNullableStr(sub.submittedByRole),
      asNullableStr(sub.schoolName),
      asStr(sub.studentName),
      asStr(sub.studentSbd),
      asStr(sub.studentClass),
      asStr(sub.startedAt, new Date().toISOString()),
      asStr(sub.submittedAt, new Date().toISOString()),
      asNum(sub.elapsedSeconds, 0),
      reason,
      asNum(sub.screenLeaveCount, 0),
      asNum(sub.part1Score, 0),
      asNum(sub.part2Score, 0),
      asNum(sub.part3Score, 0),
      asNum(sub.totalScore, 0),
      asNum(sub.maxPossibleScore, 10),
      asNum(sub.part1CorrectCount, 0),
      asNum(sub.part1Total, 0),
      asNum(sub.part2CorrectStatements, 0),
      asNum(sub.part2TotalStatements, 0),
      asNum(sub.part3CorrectCount, 0),
      asNum(sub.part3Total, 0),
      JSON.stringify(sub.levelBreakdown ?? defaultBreakdown),
      JSON.stringify(sub.answers ?? defaultAnswers),
      JSON.stringify(sub.variantSnapshot ?? defaultVariant),
      sortOrder,
    ],
  );

  await connExecute(
    conn,
    `DELETE FROM submission_question_results WHERE submission_id = ?`,
    [id],
  );
  if (Array.isArray(sub.questionResults)) {
    for (let i = 0; i < sub.questionResults.length; i += 1) {
      const r = sub.questionResults[i] as Record<string, unknown>;
      if (!r || typeof r !== 'object') continue;
      const qType =
        r.type === 'true_false' || r.type === 'short_answer' || r.type === 'multiple_choice'
          ? r.type
          : 'multiple_choice';
      const lvl =
        r.level === 'hieu' || r.level === 'van_dung' || r.level === 'biet' ? r.level : 'biet';
      await connExecute(
        conn,
        `INSERT INTO submission_question_results (
          submission_id, sort_order, question_id, question_type, cognitive_level,
          earned, max_score, is_fully_correct, correct_statements_count
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          i,
          asStr(r.questionId),
          qType,
          lvl,
          asNum(r.earned, 0),
          asNum(r.max, 0),
          asBoolInt(r.isFullyCorrect, 0),
          typeof r.correctStatementsCount === 'number' ? r.correctStatementsCount : null,
        ],
      );
    }
  }

  await connExecute(conn, `DELETE FROM submission_violations WHERE submission_id = ?`, [id]);
  if (Array.isArray(sub.violations)) {
    for (let i = 0; i < sub.violations.length; i += 1) {
      const v = sub.violations[i] as Record<string, unknown>;
      if (!v || typeof v !== 'object') continue;
      await connExecute(
        conn,
        `INSERT INTO submission_violations (
          submission_id, sort_order, violated_at_iso, violation_type, detail
        ) VALUES (?, ?, ?, ?, ?)`,
        [
          id,
          i,
          asStr(v.timestamp, new Date().toISOString()),
          asStr(v.type, 'tab_switch'),
          asStr(v.detail),
        ],
      );
    }
  }

  await connExecute(conn, `DELETE FROM submission_action_logs WHERE submission_id = ?`, [id]);
  if (Array.isArray(sub.actionLogs)) {
    for (let i = 0; i < sub.actionLogs.length; i += 1) {
      const a = sub.actionLogs[i] as Record<string, unknown>;
      if (!a || typeof a !== 'object') continue;
      await connExecute(
        conn,
        `INSERT INTO submission_action_logs (
          submission_id, sort_order, action_id, action_timestamp_iso, elapsed_seconds,
          action_type, detail, metadata_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          i,
          asStr(a.id, `act_${i}`),
          asStr(a.timestamp, new Date().toISOString()),
          asNum(a.elapsedSeconds, 0),
          asStr(a.type, 'started_exam'),
          asStr(a.detail),
          a.metadata && typeof a.metadata === 'object' ? JSON.stringify(a.metadata) : null,
        ],
      );
    }
  }

  if (options?.logSubmissionHistory) {
    const logId = `syslog_sub_${id}`;
    await connExecute(
      conn,
      `INSERT IGNORE INTO system_logs (
        id, timestamp_iso, category, level, action, detail,
        actor_name, actor_role, actor_id, target_label, sort_order
      ) VALUES (?, ?, 'exam', 'info', 'Nộp bài thi trực tuyến', ?, ?, ?, ?, ?, 0)`,
      [
        logId,
        asStr(sub.submittedAt, new Date().toISOString()),
        `Thí sinh ${asStr(sub.studentName)} (${asStr(sub.studentSbd)}) nộp bài phòng ${asStr(sub.roomCode)} — Tổng điểm: ${asNum(sub.totalScore, 0)}.`,
        asStr(sub.studentName, 'Thí sinh'),
        asStr(sub.submittedByRole, 'student'),
        asNullableStr(sub.submittedByUserId),
        asStr(sub.roomCode),
      ],
    );
  }

  return true;
}

export async function upsertTeacherAlertConn(
  conn: PoolConnection,
  alert: Record<string, unknown>,
  sortOrder = 0,
  options?: { skipExisting?: boolean },
): Promise<boolean> {
  const id = asStr(alert.id).trim();
  if (!id) return false;
  if (options?.skipExisting) {
    const exists = await connExecute<RowDataPacket[]>(
      conn,
      `SELECT id FROM teacher_alerts WHERE id = ? LIMIT 1`,
      [id],
    );
    if (exists.length > 0) return false;
  }

  const severity =
    alert.severity === 'critical' || alert.severity === 'warning' || alert.severity === 'info'
      ? alert.severity
      : 'info';

  await connExecute(
    conn,
    `INSERT INTO teacher_alerts (
      id, timestamp_iso, student_name, student_sbd, student_class,
      exam_id, exam_title, room_code, variant_code, action_type, title, detail,
      severity, is_read, alert_category, class_id, class_name, class_code,
      join_request_id, requires_approval, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      is_read = VALUES(is_read),
      detail = VALUES(detail),
      sort_order = VALUES(sort_order)`,
    [
      id,
      asStr(alert.timestamp, new Date().toISOString()),
      asStr(alert.studentName),
      asStr(alert.studentSbd),
      asStr(alert.studentClass),
      asStr(alert.examId),
      asStr(alert.examTitle),
      asStr(alert.roomCode),
      asStr(alert.variantCode),
      asStr(alert.actionType, 'violation'),
      asStr(alert.title),
      asStr(alert.detail),
      severity,
      asBoolInt(alert.read, 0),
      asNullableStr(alert.alertCategory),
      asNullableStr(alert.classId),
      asNullableStr(alert.className),
      asNullableStr(alert.classCode),
      asNullableStr(alert.joinRequestId),
      alert.requiresApproval === undefined ? null : asBoolInt(alert.requiresApproval, 0),
      sortOrder,
    ],
  );
  return true;
}

export async function upsertSystemLogConn(
  conn: PoolConnection,
  entry: Record<string, unknown>,
  sortOrder = 0,
  options?: { skipExisting?: boolean },
): Promise<boolean> {
  const id = asStr(entry.id).trim();
  if (!id) return false;
  if (options?.skipExisting) {
    const exists = await connExecute<RowDataPacket[]>(
      conn,
      `SELECT id FROM system_logs WHERE id = ? LIMIT 1`,
      [id],
    );
    if (exists.length > 0) return false;
  }
  const level =
    entry.level === 'warning' || entry.level === 'error' || entry.level === 'info'
      ? entry.level
      : 'info';

  await connExecute(
    conn,
    `INSERT INTO system_logs (
      id, timestamp_iso, category, level, action, detail,
      actor_name, actor_role, actor_id, target_label, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      detail = VALUES(detail),
      sort_order = VALUES(sort_order)`,
    [
      id,
      asStr(entry.timestamp, new Date().toISOString()),
      asStr(entry.category, 'system'),
      level,
      asStr(entry.action),
      asStr(entry.detail),
      asStr(entry.actorName, 'Hệ thống'),
      asStr(entry.actorRole, 'system'),
      asNullableStr(entry.actorId),
      asNullableStr(entry.targetLabel),
      sortOrder,
    ],
  );
  return true;
}

export async function upsertCustomSubjectConn(
  conn: PoolConnection,
  subj: Record<string, unknown>,
  options?: { skipExisting?: boolean },
): Promise<boolean> {
  const id = asStr(subj.id).trim();
  if (!id) return false;
  if (options?.skipExisting) {
    const exists = await connExecute<RowDataPacket[]>(
      conn,
      `SELECT id FROM custom_subjects WHERE id = ? LIMIT 1`,
      [id],
    );
    if (exists.length > 0) return false;
  }
  await connExecute(
    conn,
    `INSERT INTO custom_subjects (
      id, name, short_name, default_part1_count, default_part2_count,
      default_part3_count, default_duration, default_part3_point, is_custom
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      name = VALUES(name),
      short_name = VALUES(short_name),
      default_part1_count = VALUES(default_part1_count),
      default_part2_count = VALUES(default_part2_count),
      default_part3_count = VALUES(default_part3_count),
      default_duration = VALUES(default_duration),
      default_part3_point = VALUES(default_part3_point),
      is_custom = VALUES(is_custom)`,
    [
      id,
      asStr(subj.name),
      asStr(subj.shortName, asStr(subj.name).slice(0, 8)),
      asNum(subj.defaultPart1Count, 24),
      asNum(subj.defaultPart2Count, 4),
      asNum(subj.defaultPart3Count, 4),
      asNum(subj.defaultDuration, 50),
      asNum(subj.defaultPart3Point, 0.25),
      asBoolInt(subj.isCustom, 1),
    ],
  );
  return true;
}

export async function upsertSupportThreadConn(
  conn: PoolConnection,
  thread: Record<string, unknown>,
  sortOrder = 0,
  options?: { skipExisting?: boolean },
): Promise<boolean> {
  const id = asStr(thread.id).trim();
  if (!id) return false;

  if (options?.skipExisting) {
    const exists = await connExecute<RowDataPacket[]>(
      conn,
      `SELECT id FROM support_threads WHERE id = ? LIMIT 1`,
      [id],
    );
    if (exists.length > 0) return false;
  }

  const status = thread.status === 'resolved' ? 'resolved' : 'open';
  await connExecute(
    conn,
    `INSERT INTO support_threads (
      id, user_id, user_name, user_email, user_role, status, updated_at_iso,
      unread_for_admin, unread_for_user, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      user_name = VALUES(user_name),
      user_email = VALUES(user_email),
      user_role = VALUES(user_role),
      status = VALUES(status),
      updated_at_iso = VALUES(updated_at_iso),
      unread_for_admin = VALUES(unread_for_admin),
      unread_for_user = VALUES(unread_for_user),
      sort_order = VALUES(sort_order)`,
    [
      id,
      asStr(thread.userId),
      asStr(thread.userName, 'Người dùng'),
      asNullableStr(thread.userEmail),
      asStr(thread.userRole, 'guest'),
      status,
      asStr(thread.updatedAt, new Date().toISOString()),
      asNum(thread.unreadForAdmin, 0),
      asNum(thread.unreadForUser, 0),
      sortOrder,
    ],
  );

  if (Array.isArray(thread.messages)) {
    for (let i = 0; i < thread.messages.length; i += 1) {
      const m = thread.messages[i] as Record<string, unknown>;
      if (!m || typeof m !== 'object' || !m.id) continue;
      const msgId = asStr(m.id);
      await connExecute(
        conn,
        `INSERT INTO support_messages (
          id, thread_id, sender_id, sender_name, sender_role, message_text, created_at_iso, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          message_text = VALUES(message_text),
          sort_order = VALUES(sort_order)`,
        [
          msgId,
          id,
          asStr(m.senderId, 'guest'),
          asStr(m.senderName, 'User'),
          asStr(m.senderRole, 'guest'),
          asStr(m.text),
          asStr(m.createdAt, new Date().toISOString()),
          i,
        ],
      );

      await connExecute(
        conn,
        `DELETE FROM support_message_attachments WHERE message_id = ?`,
        [msgId],
      );
      if (Array.isArray(m.attachments)) {
        for (let j = 0; j < m.attachments.length; j += 1) {
          const att = m.attachments[j] as Record<string, unknown>;
          if (!att || typeof att !== 'object') continue;
          const fileName = asStr(att.name, `attachment_${j + 1}`);
          const mimeType = asStr(att.mimeType, 'application/octet-stream');
          let filePath = asStr(att.dataUrl);
          if (filePath.startsWith('data:')) {
            const saved = saveDataUrlToUploads('support', `${msgId}_${j}`, fileName, filePath);
            if (saved) filePath = saved;
          }
          if (!filePath) continue;
          await connExecute(
            conn,
            `INSERT INTO support_message_attachments (
              message_id, sort_order, file_name, mime_type, file_size, file_path
            ) VALUES (?, ?, ?, ?, ?, ?)`,
            [msgId, j, fileName, mimeType, asNum(att.size, 0), filePath],
          );
        }
      }
    }
  }
  return true;
}

export async function saveSystemConfigConn(
  conn: PoolConnection,
  cfg: Record<string, unknown>,
  initialized: boolean,
  version: number,
): Promise<void> {
  await connExecute(
    conn,
    `INSERT INTO system_config (
      config_key, allow_self_registration, allow_guest_preview,
      announcement_enabled, announcement_text, store_initialized, store_version
    ) VALUES ('default', ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      allow_self_registration = VALUES(allow_self_registration),
      allow_guest_preview = VALUES(allow_guest_preview),
      announcement_enabled = VALUES(announcement_enabled),
      announcement_text = VALUES(announcement_text),
      store_initialized = VALUES(store_initialized),
      store_version = VALUES(store_version)`,
    [
      asBoolInt(cfg.allowSelfRegistration, 1),
      asBoolInt(cfg.allowGuestPreview, 1),
      asBoolInt(cfg.announcementEnabled, 0),
      asStr(cfg.announcementText),
      initialized ? 1 : 0,
      version,
    ],
  );
}

export async function saveUserStatesMapConn(
  conn: PoolConnection,
  states: Record<string, unknown>,
): Promise<void> {
  for (const [userId, stateObj] of Object.entries(states)) {
    if (!userId || !stateObj || typeof stateObj !== 'object') continue;
    for (const [stateKey, stateVal] of Object.entries(stateObj as Record<string, unknown>)) {
      if (!stateKey || stateVal === undefined) continue;
      await connExecute(
        conn,
        `INSERT INTO user_states (user_id, state_key, state_value_json)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE state_value_json = VALUES(state_value_json)`,
        [userId, stateKey, JSON.stringify(stateVal)],
      );
    }
  }
}

export async function saveSliceToMysql(
  slice: string,
  value: unknown,
  initialized: boolean,
  version: number,
  deletedAccountIds: string[] = [],
): Promise<void> {
  await withTransaction(async (conn) => {
    switch (slice) {
      case 'accounts': {
        const list = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
        const keepIds = new Set<string>();
        for (const acc of list) {
          if (acc && typeof acc === 'object' && typeof acc.id === 'string' && acc.id) {
            keepIds.add(acc.id);
            await upsertUserConn(conn, acc);
          }
        }
        const existingUsers = await connExecute<RowDataPacket[]>(conn, `SELECT id FROM users`);
        const deletedSet = new Set(deletedAccountIds);
        for (const row of existingUsers) {
          const uid = asStr(row.id);
          if (deletedSet.has(uid) || (keepIds.size > 0 && !keepIds.has(uid))) {
            await markUserDeletedConn(conn, uid);
          }
        }
        break;
      }

      case 'customSubjects': {
        const list = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
        await connExecute(conn, `DELETE FROM custom_subjects`);
        for (const s of list) {
          if (s && typeof s === 'object') await upsertCustomSubjectConn(conn, s);
        }
        break;
      }

      case 'systemConfig': {
        if (value && typeof value === 'object') {
          await saveSystemConfigConn(
            conn,
            value as Record<string, unknown>,
            initialized,
            version,
          );
        }
        break;
      }

      case 'userStates': {
        await connExecute(conn, `DELETE FROM user_states`);
        if (value && typeof value === 'object') {
          await saveUserStatesMapConn(conn, value as Record<string, unknown>);
        }
        break;
      }

      case 'questions': {
        const list = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
        await connExecute(conn, `DELETE FROM resource_shares WHERE resource_type = 'question'`);
        await connExecute(conn, `DELETE FROM questions`);
        for (let i = 0; i < list.length; i += 1) {
          if (list[i] && typeof list[i] === 'object') {
            await upsertQuestionConn(conn, list[i], i);
          }
        }
        break;
      }

      case 'questionBankFiles': {
        const list = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
        await connExecute(conn, `DELETE FROM question_bank_files`);
        for (const f of list) {
          if (f && typeof f === 'object') await upsertQuestionBankFileConn(conn, f);
        }
        break;
      }

      case 'privateClasses': {
        const list = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
        const keepIds = new Set<string>();
        for (let i = 0; i < list.length; i += 1) {
          const item = list[i];
          if (item && typeof item === 'object' && typeof item.id === 'string' && item.id) {
            keepIds.add(item.id);
            await upsertPrivateClassConn(conn, item, i);
          }
        }
        const existingCls = await connExecute<RowDataPacket[]>(
          conn,
          `SELECT id FROM private_classes`,
        );
        for (const row of existingCls) {
          const cid = asStr(row.id);
          if (!keepIds.has(cid)) {
            await connExecute(
              conn,
              `DELETE FROM resource_shares WHERE resource_type = 'private_class' AND resource_id = ?`,
              [cid],
            );
            await connExecute(conn, `DELETE FROM private_classes WHERE id = ?`, [cid]);
          }
        }
        break;
      }

      case 'classJoinRequests': {
        const list = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
        await connExecute(conn, `DELETE FROM class_join_requests`);
        for (const r of list) {
          if (r && typeof r === 'object') await upsertClassJoinRequestConn(conn, r);
        }
        break;
      }

      case 'classMaterials': {
        const list = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
        await connExecute(
          conn,
          `DELETE FROM resource_shares WHERE resource_type = 'class_material'`,
        );
        await connExecute(conn, `DELETE FROM class_materials`);
        for (const m of list) {
          if (m && typeof m === 'object') await upsertClassMaterialConn(conn, m);
        }
        break;
      }

      case 'classAssignments': {
        const list = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
        const keepIds = new Set<string>();
        for (const a of list) {
          if (a && typeof a === 'object' && typeof a.id === 'string' && a.id) {
            keepIds.add(a.id);
            await upsertClassAssignmentConn(conn, a);
          }
        }
        const existingAsgs = await connExecute<RowDataPacket[]>(
          conn,
          `SELECT id, question_file_path, answer_file_path FROM class_assignments`,
        );
        for (const row of existingAsgs) {
          const aid = asStr(row.id);
          if (!keepIds.has(aid)) {
            if (row.question_file_path) removeUploadFile(row.question_file_path);
            if (row.answer_file_path) removeUploadFile(row.answer_file_path);
            await connExecute(
              conn,
              `DELETE FROM resource_shares WHERE resource_type = 'class_assignment' AND resource_id = ?`,
              [aid],
            );
            await connExecute(conn, `DELETE FROM class_assignments WHERE id = ?`, [aid]);
          }
        }
        break;
      }

      case 'assignmentSubmissions': {
        const list = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
        await connExecute(conn, `DELETE FROM assignment_submissions`);
        for (const s of list) {
          if (s && typeof s === 'object') await upsertAssignmentSubmissionConn(conn, s);
        }
        break;
      }

      case 'classSchedules': {
        const list = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
        await connExecute(
          conn,
          `DELETE FROM resource_shares WHERE resource_type = 'class_schedule'`,
        );
        await connExecute(conn, `DELETE FROM class_schedules`);
        for (const s of list) {
          if (s && typeof s === 'object') await upsertClassScheduleConn(conn, s);
        }
        break;
      }

      case 'classFeedPosts': {
        const list = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
        await connExecute(
          conn,
          `DELETE FROM resource_shares WHERE resource_type = 'class_feed_post'`,
        );
        await connExecute(conn, `DELETE FROM class_feed_posts`);
        for (const p of list) {
          if (p && typeof p === 'object') await upsertClassFeedPostConn(conn, p);
        }
        break;
      }

      case 'exams': {
        const list = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
        await connExecute(conn, `DELETE FROM resource_shares WHERE resource_type = 'exam'`);
        await connExecute(conn, `DELETE FROM exams`);
        for (let i = 0; i < list.length; i += 1) {
          if (list[i] && typeof list[i] === 'object') await upsertExamConn(conn, list[i], i);
        }
        break;
      }

      case 'submissions': {
        const list = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
        await connExecute(conn, `DELETE FROM exam_submissions`);
        for (let i = 0; i < list.length; i += 1) {
          if (list[i] && typeof list[i] === 'object') {
            await upsertExamSubmissionConn(conn, list[i], i);
          }
        }
        break;
      }

      case 'teacherAlerts': {
        const list = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
        await connExecute(conn, `DELETE FROM teacher_alerts`);
        for (let i = 0; i < list.length; i += 1) {
          if (list[i] && typeof list[i] === 'object') {
            await upsertTeacherAlertConn(conn, list[i], i);
          }
        }
        break;
      }

      case 'systemLogs': {
        const list = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
        await connExecute(conn, `DELETE FROM system_logs`);
        for (let i = 0; i < list.length; i += 1) {
          if (list[i] && typeof list[i] === 'object') {
            await upsertSystemLogConn(conn, list[i], i);
          }
        }
        break;
      }

      case 'supportChats': {
        const list = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
        await connExecute(conn, `DELETE FROM support_threads`);
        for (let i = 0; i < list.length; i += 1) {
          if (list[i] && typeof list[i] === 'object') {
            await upsertSupportThreadConn(conn, list[i], i);
          }
        }
        break;
      }

      default:
        break;
    }

    await updateStoreVersionConn(conn, initialized, version);
  });
}

export async function upsertSliceItemInMysql(
  slice: string,
  item: Record<string, unknown>,
  initialized: boolean,
  version: number,
): Promise<void> {
  await withTransaction(async (conn) => {
    switch (slice) {
      case 'accounts':
        await upsertUserConn(conn, item);
        break;
      case 'customSubjects':
        await upsertCustomSubjectConn(conn, item);
        break;
      case 'questions':
        await upsertQuestionConn(conn, item, 0);
        break;
      case 'questionBankFiles':
        await upsertQuestionBankFileConn(conn, item);
        break;
      case 'privateClasses':
        await upsertPrivateClassConn(conn, item, 0);
        break;
      case 'classJoinRequests':
        await upsertClassJoinRequestConn(conn, item);
        break;
      case 'classMaterials':
        await upsertClassMaterialConn(conn, item);
        break;
      case 'classAssignments':
        await upsertClassAssignmentConn(conn, item);
        break;
      case 'assignmentSubmissions':
        await upsertAssignmentSubmissionConn(conn, item);
        break;
      case 'classSchedules':
        await upsertClassScheduleConn(conn, item);
        break;
      case 'classFeedPosts':
        await upsertClassFeedPostConn(conn, item);
        break;
      case 'exams':
        await upsertExamConn(conn, item, 0);
        break;
      case 'submissions':
        await upsertExamSubmissionConn(conn, item, 0, { logSubmissionHistory: true });
        break;
      case 'teacherAlerts':
        await upsertTeacherAlertConn(conn, item, 0);
        break;
      case 'systemLogs':
        await upsertSystemLogConn(conn, item, 0);
        break;
      case 'supportChats':
        await upsertSupportThreadConn(conn, item, 0);
        break;
      default:
        break;
    }
    await updateStoreVersionConn(conn, initialized, version);
  });
}

export async function removeSliceItemInMysql(
  slice: string,
  id: string,
  initialized: boolean,
  version: number,
): Promise<void> {
  await withTransaction(async (conn) => {
    switch (slice) {
      case 'accounts':
        await markUserDeletedConn(conn, id);
        break;
      case 'customSubjects':
        await connExecute(conn, `DELETE FROM custom_subjects WHERE id = ?`, [id]);
        break;
      case 'questions':
        await connExecute(
          conn,
          `DELETE FROM resource_shares WHERE resource_type = 'question' AND resource_id = ?`,
          [id],
        );
        await connExecute(conn, `DELETE FROM questions WHERE id = ?`, [id]);
        break;
      case 'questionBankFiles': {
        const rows = await connExecute<RowDataPacket[]>(
          conn,
          `SELECT file_path FROM question_bank_files WHERE id = ?`,
          [id],
        );
        if (rows[0]?.file_path) removeUploadFile(rows[0].file_path);
        await connExecute(conn, `DELETE FROM question_bank_files WHERE id = ?`, [id]);
        break;
      }
      case 'privateClasses':
        await connExecute(
          conn,
          `DELETE FROM resource_shares WHERE resource_type = 'private_class' AND resource_id = ?`,
          [id],
        );
        await connExecute(conn, `DELETE FROM private_classes WHERE id = ?`, [id]);
        break;
      case 'classJoinRequests':
        await connExecute(conn, `DELETE FROM class_join_requests WHERE id = ?`, [id]);
        break;
      case 'classMaterials': {
        const rows = await connExecute<RowDataPacket[]>(
          conn,
          `SELECT attachment_file_path FROM class_materials WHERE id = ?`,
          [id],
        );
        if (rows[0]?.attachment_file_path) removeUploadFile(rows[0].attachment_file_path);
        await connExecute(
          conn,
          `DELETE FROM resource_shares WHERE resource_type = 'class_material' AND resource_id = ?`,
          [id],
        );
        await connExecute(conn, `DELETE FROM class_materials WHERE id = ?`, [id]);
        break;
      }
      case 'classAssignments': {
        const rows = await connExecute<RowDataPacket[]>(
          conn,
          `SELECT question_file_path, answer_file_path FROM class_assignments WHERE id = ?`,
          [id],
        );
        if (rows[0]?.question_file_path) removeUploadFile(rows[0].question_file_path);
        if (rows[0]?.answer_file_path) removeUploadFile(rows[0].answer_file_path);
        await connExecute(
          conn,
          `DELETE FROM resource_shares WHERE resource_type = 'class_assignment' AND resource_id = ?`,
          [id],
        );
        await connExecute(conn, `DELETE FROM class_assignments WHERE id = ?`, [id]);
        break;
      }
      case 'assignmentSubmissions':
        await connExecute(conn, `DELETE FROM assignment_submissions WHERE id = ?`, [id]);
        break;
      case 'classSchedules':
        await connExecute(
          conn,
          `DELETE FROM resource_shares WHERE resource_type = 'class_schedule' AND resource_id = ?`,
          [id],
        );
        await connExecute(conn, `DELETE FROM class_schedules WHERE id = ?`, [id]);
        break;
      case 'classFeedPosts': {
        const imgRows = await connExecute<RowDataPacket[]>(
          conn,
          `SELECT file_path FROM class_feed_post_images WHERE post_id = ?`,
          [id],
        );
        for (const row of imgRows) {
          if (row.file_path) removeUploadFile(row.file_path);
        }
        await connExecute(
          conn,
          `DELETE FROM resource_shares WHERE resource_type = 'class_feed_post' AND resource_id = ?`,
          [id],
        );
        await connExecute(conn, `DELETE FROM class_feed_posts WHERE id = ?`, [id]);
        break;
      }
      case 'exams':
        await connExecute(
          conn,
          `DELETE FROM resource_shares WHERE resource_type = 'exam' AND resource_id = ?`,
          [id],
        );
        await connExecute(conn, `DELETE FROM exams WHERE id = ?`, [id]);
        break;
      case 'submissions':
        await connExecute(conn, `DELETE FROM exam_submissions WHERE id = ?`, [id]);
        break;
      case 'teacherAlerts':
        await connExecute(conn, `DELETE FROM teacher_alerts WHERE id = ?`, [id]);
        break;
      case 'systemLogs':
        await connExecute(conn, `DELETE FROM system_logs WHERE id = ?`, [id]);
        break;
      case 'supportChats': {
        const attRows = await connExecute<RowDataPacket[]>(
          conn,
          `SELECT a.file_path
           FROM support_message_attachments a
           INNER JOIN support_messages m ON m.id = a.message_id
           WHERE m.thread_id = ?`,
          [id],
        );
        for (const row of attRows) {
          if (row.file_path) removeUploadFile(row.file_path);
        }
        await connExecute(conn, `DELETE FROM support_threads WHERE id = ?`, [id]);
        break;
      }
      default:
        break;
    }
    await updateStoreVersionConn(conn, initialized, version);
  });
}

export async function patchUserStateInMysql(
  userId: string,
  stateKey: string,
  value: unknown,
  initialized: boolean,
  version: number,
): Promise<void> {
  await withTransaction(async (conn) => {
    await connExecute(
      conn,
      `INSERT INTO user_states (user_id, state_key, state_value_json)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE state_value_json = VALUES(state_value_json)`,
      [userId, stateKey, JSON.stringify(value)],
    );
    await updateStoreVersionConn(conn, initialized, version);
  });
}

export async function saveFullSnapshotToMysql(
  snapshot: PersistedStoreSnapshot,
  options?: { replace?: boolean; skipExisting?: boolean },
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {
    users: 0,
    customSubjects: 0,
    privateClasses: 0,
    classJoinRequests: 0,
    questions: 0,
    questionBankFiles: 0,
    exams: 0,
    classMaterials: 0,
    classAssignments: 0,
    assignmentSubmissions: 0,
    classSchedules: 0,
    classFeedPosts: 0,
    submissions: 0,
    teacherAlerts: 0,
    systemLogs: 0,
    supportChats: 0,
  };

  await withTransaction(async (conn) => {
    const d = snapshot.data ?? {};
    const skipExisting = Boolean(options?.skipExisting);

    if (options?.replace) {
      await connExecute(conn, `DELETE FROM support_message_attachments`);
      await connExecute(conn, `DELETE FROM support_messages`);
      await connExecute(conn, `DELETE FROM support_threads`);
      await connExecute(conn, `DELETE FROM system_logs`);
      await connExecute(conn, `DELETE FROM teacher_alerts`);
      await connExecute(conn, `DELETE FROM submission_action_logs`);
      await connExecute(conn, `DELETE FROM submission_violations`);
      await connExecute(conn, `DELETE FROM submission_question_results`);
      await connExecute(conn, `DELETE FROM exam_submissions`);
      await connExecute(conn, `DELETE FROM assignment_submissions`);
      await connExecute(conn, `DELETE FROM class_feed_post_images`);
      await connExecute(conn, `DELETE FROM class_feed_posts`);
      await connExecute(conn, `DELETE FROM class_schedules`);
      await connExecute(conn, `DELETE FROM class_assignments`);
      await connExecute(conn, `DELETE FROM class_material_key_points`);
      await connExecute(conn, `DELETE FROM class_materials`);
      await connExecute(conn, `DELETE FROM class_join_requests`);
      await connExecute(conn, `DELETE FROM class_members`);
      await connExecute(conn, `DELETE FROM exam_questions`);
      await connExecute(conn, `DELETE FROM exam_target_classes`);
      await connExecute(conn, `DELETE FROM exams`);
      await connExecute(conn, `DELETE FROM question_bank_file_questions`);
      await connExecute(conn, `DELETE FROM question_bank_files`);
      await connExecute(conn, `DELETE FROM question_accepted_answers`);
      await connExecute(conn, `DELETE FROM question_statements`);
      await connExecute(conn, `DELETE FROM question_options`);
      await connExecute(conn, `DELETE FROM questions`);
      await connExecute(conn, `DELETE FROM resource_shares`);
      await connExecute(conn, `DELETE FROM private_classes`);
      await connExecute(conn, `DELETE FROM user_states`);
      await connExecute(conn, `DELETE FROM custom_subjects`);
      await connExecute(conn, `DELETE FROM users`);
    }

    // 1. Accounts
    if (Array.isArray(d.accounts)) {
      for (const acc of d.accounts as Record<string, unknown>[]) {
        if (acc && typeof acc === 'object') {
          if (await upsertUserConn(conn, acc, { skipExisting })) {
            counts.users += 1;
          }
        }
      }
    }
    for (const delId of snapshot.deletedAccountIds ?? []) {
      if (typeof delId === 'string' && delId) {
        await markUserDeletedConn(conn, delId);
      }
    }

    // 2. Custom subjects & System config
    if (Array.isArray(d.customSubjects)) {
      for (const s of d.customSubjects as Record<string, unknown>[]) {
        if (s && typeof s === 'object') {
          if (await upsertCustomSubjectConn(conn, s, { skipExisting })) {
            counts.customSubjects += 1;
          }
        }
      }
    }
    if (d.systemConfig && typeof d.systemConfig === 'object') {
      await saveSystemConfigConn(
        conn,
        d.systemConfig as Record<string, unknown>,
        snapshot.initialized,
        snapshot.version,
      );
    } else {
      await updateStoreVersionConn(conn, snapshot.initialized, snapshot.version);
    }

    // 3. Private classes (must precede class_* child tables)
    if (Array.isArray(d.privateClasses)) {
      const list = d.privateClasses as Record<string, unknown>[];
      for (let i = 0; i < list.length; i += 1) {
        if (list[i] && typeof list[i] === 'object') {
          if (await upsertPrivateClassConn(conn, list[i], i, { skipExisting })) {
            counts.privateClasses += 1;
          }
        }
      }
    }

    // Re-sync user enrolledClassIds -> class_members now that private_classes exist
    if (Array.isArray(d.accounts)) {
      for (const acc of d.accounts as Record<string, unknown>[]) {
        if (
          acc &&
          typeof acc === 'object' &&
          typeof acc.id === 'string' &&
          Array.isArray(acc.enrolledClassIds)
        ) {
          for (const cid of acc.enrolledClassIds) {
            if (typeof cid === 'string' && (await classExistsConn(conn, cid))) {
              await connExecute(
                conn,
                `INSERT IGNORE INTO class_members (class_id, user_id) VALUES (?, ?)`,
                [cid, acc.id],
              );
            }
          }
        }
      }
    }

    // 4. Class join requests, materials, assignments, assignmentSubmissions, schedules, feed
    if (Array.isArray(d.classJoinRequests)) {
      for (const r of d.classJoinRequests as Record<string, unknown>[]) {
        if (r && typeof r === 'object') {
          if (await upsertClassJoinRequestConn(conn, r, { skipExisting })) {
            counts.classJoinRequests += 1;
          }
        }
      }
    }
    if (Array.isArray(d.classMaterials)) {
      for (const m of d.classMaterials as Record<string, unknown>[]) {
        if (m && typeof m === 'object') {
          if (await upsertClassMaterialConn(conn, m, { skipExisting })) {
            counts.classMaterials += 1;
          }
        }
      }
    }
    if (Array.isArray(d.classAssignments)) {
      for (const a of d.classAssignments as Record<string, unknown>[]) {
        if (a && typeof a === 'object') {
          if (await upsertClassAssignmentConn(conn, a, { skipExisting })) {
            counts.classAssignments += 1;
          }
        }
      }
    }
    if (Array.isArray(d.assignmentSubmissions)) {
      for (const s of d.assignmentSubmissions as Record<string, unknown>[]) {
        if (s && typeof s === 'object') {
          if (await upsertAssignmentSubmissionConn(conn, s, { skipExisting })) {
            counts.assignmentSubmissions += 1;
          }
        }
      }
    }
    if (Array.isArray(d.classSchedules)) {
      for (const s of d.classSchedules as Record<string, unknown>[]) {
        if (s && typeof s === 'object') {
          if (await upsertClassScheduleConn(conn, s, { skipExisting })) {
            counts.classSchedules += 1;
          }
        }
      }
    }
    if (Array.isArray(d.classFeedPosts)) {
      for (const p of d.classFeedPosts as Record<string, unknown>[]) {
        if (p && typeof p === 'object') {
          if (await upsertClassFeedPostConn(conn, p, { skipExisting })) {
            counts.classFeedPosts += 1;
          }
        }
      }
    }

    // 5. Questions & Question Bank Files
    if (Array.isArray(d.questions)) {
      const list = d.questions as Record<string, unknown>[];
      for (let i = 0; i < list.length; i += 1) {
        if (list[i] && typeof list[i] === 'object') {
          if (await upsertQuestionConn(conn, list[i], i, { skipExisting })) {
            counts.questions += 1;
          }
        }
      }
    }
    if (Array.isArray(d.questionBankFiles)) {
      for (const f of d.questionBankFiles as Record<string, unknown>[]) {
        if (f && typeof f === 'object') {
          if (await upsertQuestionBankFileConn(conn, f, { skipExisting })) {
            counts.questionBankFiles += 1;
          }
        }
      }
    }

    // 6. Exams & Submissions
    if (Array.isArray(d.exams)) {
      const list = d.exams as Record<string, unknown>[];
      for (let i = 0; i < list.length; i += 1) {
        if (list[i] && typeof list[i] === 'object') {
          if (await upsertExamConn(conn, list[i], i, { skipExisting })) {
            counts.exams += 1;
          }
        }
      }
    }
    if (Array.isArray(d.submissions)) {
      const list = d.submissions as Record<string, unknown>[];
      for (let i = 0; i < list.length; i += 1) {
        if (list[i] && typeof list[i] === 'object') {
          if (await upsertExamSubmissionConn(conn, list[i], i, { skipExisting })) {
            counts.submissions += 1;
          }
        }
      }
    }

    // 7. Alerts, Logs, Support Chats, User States
    if (Array.isArray(d.teacherAlerts)) {
      const list = d.teacherAlerts as Record<string, unknown>[];
      for (let i = 0; i < list.length; i += 1) {
        if (list[i] && typeof list[i] === 'object') {
          if (await upsertTeacherAlertConn(conn, list[i], i, { skipExisting })) {
            counts.teacherAlerts += 1;
          }
        }
      }
    }
    if (Array.isArray(d.systemLogs)) {
      const list = d.systemLogs as Record<string, unknown>[];
      for (let i = 0; i < list.length; i += 1) {
        if (list[i] && typeof list[i] === 'object') {
          if (await upsertSystemLogConn(conn, list[i], i, { skipExisting })) {
            counts.systemLogs += 1;
          }
        }
      }
    }
    if (Array.isArray(d.supportChats)) {
      const list = d.supportChats as Record<string, unknown>[];
      for (let i = 0; i < list.length; i += 1) {
        if (list[i] && typeof list[i] === 'object') {
          if (await upsertSupportThreadConn(conn, list[i], i, { skipExisting })) {
            counts.supportChats += 1;
          }
        }
      }
    }
    if (d.userStates && typeof d.userStates === 'object') {
      await saveUserStatesMapConn(conn, d.userStates as Record<string, unknown>);
    }
  });

  return counts;
}

export async function loadFullSnapshotFromMysql(): Promise<PersistedStoreSnapshot> {
  const [
    cfgRows,
    userRows,
    classMemberRows,
    subjectRows,
    stateRows,
    shareRows,
    questionRows,
    qOptRows,
    qStmtRows,
    qAccRows,
    qbfRows,
    qbfqRows,
    classRows,
    cjrRows,
    examRows,
    etcRows,
    eqRows,
    matRows,
    matKeyRows,
    asgRows,
    asubRows,
    schRows,
    feedRows,
    feedImgRows,
    subRows,
    sqrRows,
    svRows,
    salRows,
    alertRows,
    logRows,
    threadRows,
    msgRows,
    attRows,
  ] = await Promise.all([
    query<RowDataPacket[]>(`SELECT * FROM system_config WHERE config_key = 'default' LIMIT 1`),
    query<RowDataPacket[]>(`SELECT * FROM users ORDER BY created_at DESC`),
    query<RowDataPacket[]>(`SELECT class_id, user_id FROM class_members`),
    query<RowDataPacket[]>(`SELECT * FROM custom_subjects ORDER BY created_at ASC`),
    query<RowDataPacket[]>(`SELECT * FROM user_states`),
    query<RowDataPacket[]>(`SELECT * FROM resource_shares`),
    query<RowDataPacket[]>(`SELECT * FROM questions ORDER BY sort_order ASC, created_at DESC`),
    query<RowDataPacket[]>(`SELECT * FROM question_options ORDER BY option_index ASC`),
    query<RowDataPacket[]>(`SELECT * FROM question_statements ORDER BY stmt_key ASC`),
    query<RowDataPacket[]>(`SELECT * FROM question_accepted_answers ORDER BY sort_order ASC`),
    query<RowDataPacket[]>(`SELECT * FROM question_bank_files ORDER BY uploaded_at_iso DESC`),
    query<RowDataPacket[]>(`SELECT * FROM question_bank_file_questions ORDER BY sort_order ASC`),
    query<RowDataPacket[]>(`SELECT * FROM private_classes ORDER BY sort_order ASC, created_at ASC`),
    query<RowDataPacket[]>(`SELECT * FROM class_join_requests ORDER BY requested_at_iso DESC`),
    query<RowDataPacket[]>(`SELECT * FROM exams ORDER BY sort_order ASC, created_at DESC`),
    query<RowDataPacket[]>(`SELECT * FROM exam_target_classes`),
    query<RowDataPacket[]>(`SELECT * FROM exam_questions ORDER BY part_number ASC, sort_order ASC`),
    query<RowDataPacket[]>(`SELECT * FROM class_materials ORDER BY created_at DESC`),
    query<RowDataPacket[]>(`SELECT * FROM class_material_key_points ORDER BY sort_order ASC`),
    query<RowDataPacket[]>(`SELECT * FROM class_assignments ORDER BY created_at DESC`),
    query<RowDataPacket[]>(`SELECT * FROM assignment_submissions ORDER BY submitted_at_iso DESC`),
    query<RowDataPacket[]>(`SELECT * FROM class_schedules ORDER BY created_at ASC`),
    query<RowDataPacket[]>(`SELECT * FROM class_feed_posts ORDER BY created_at_iso DESC`),
    query<RowDataPacket[]>(`SELECT * FROM class_feed_post_images ORDER BY sort_order ASC`),
    query<RowDataPacket[]>(`SELECT * FROM exam_submissions ORDER BY sort_order ASC, submitted_at_iso DESC`),
    query<RowDataPacket[]>(`SELECT * FROM submission_question_results ORDER BY sort_order ASC`),
    query<RowDataPacket[]>(`SELECT * FROM submission_violations ORDER BY sort_order ASC`),
    query<RowDataPacket[]>(`SELECT * FROM submission_action_logs ORDER BY sort_order ASC`),
    query<RowDataPacket[]>(`SELECT * FROM teacher_alerts ORDER BY sort_order ASC, timestamp_iso DESC`),
    query<RowDataPacket[]>(`SELECT * FROM system_logs ORDER BY sort_order ASC, timestamp_iso DESC`),
    query<RowDataPacket[]>(`SELECT * FROM support_threads ORDER BY sort_order ASC, updated_at_iso DESC`),
    query<RowDataPacket[]>(`SELECT * FROM support_messages ORDER BY sort_order ASC, created_at_iso ASC`),
    query<RowDataPacket[]>(`SELECT * FROM support_message_attachments ORDER BY sort_order ASC`),
  ]);

  const cfg = cfgRows[0];
  const initialized = cfg ? Boolean(cfg.store_initialized) : false;
  const version = cfg ? asNum(cfg.store_version, 0) : 0;

  // Map shares by resource_type:resource_id
  const shareMap = new Map<string, Array<Record<string, unknown>>>();
  for (const s of shareRows) {
    const k = `${s.resource_type}:${s.resource_id}`;
    const arr = shareMap.get(k) ?? [];
    arr.push({
      teacherId: s.teacher_id,
      teacherEmail: s.teacher_email,
      teacherName: s.teacher_name,
      permission: s.permission,
      sharedAt: s.shared_at_iso,
    });
    shareMap.set(k, arr);
  }

  // Class memberships per user
  const userClassesMap = new Map<string, string[]>();
  for (const cm of classMemberRows) {
    const uid = asStr(cm.user_id);
    const arr = userClassesMap.get(uid) ?? [];
    arr.push(asStr(cm.class_id));
    userClassesMap.set(uid, arr);
  }

  const deletedAccountIds: string[] = [];
  const accounts: Array<Record<string, unknown>> = [];
  for (const u of userRows) {
    const uid = asStr(u.id);
    if (u.is_deleted) {
      deletedAccountIds.push(uid);
      continue;
    }
    const enrolled = userClassesMap.get(uid);
    const accObj: Record<string, unknown> = {
      id: uid,
      email: asStr(u.email),
      fullName: asStr(u.full_name),
      role: asStr(u.role),
      createdAt: asStr(u.created_at_iso),
      salt: asStr(u.password_salt),
      passwordHash: asStr(u.client_auth_hash || u.password_hash),
    };
    if (u.phone) accObj.phone = u.phone;
    if (u.student_sbd) accObj.studentSbd = u.student_sbd;
    if (u.student_class) accObj.studentClass = u.student_class;
    if (u.school_name) accObj.schoolName = u.school_name;
    if (u.subject_id) accObj.subject = u.subject_id;
    if (u.avatar_url) accObj.avatarUrl = u.avatar_url;
    if (u.facebook_url) accObj.facebookUrl = u.facebook_url;
    if (enrolled && enrolled.length > 0) accObj.enrolledClassIds = enrolled;
    accounts.push(accObj);
  }

  const customSubjects = subjectRows.map((s) => ({
    id: s.id,
    name: s.name,
    shortName: s.short_name,
    defaultPart1Count: asNum(s.default_part1_count, 24),
    defaultPart2Count: asNum(s.default_part2_count, 4),
    defaultPart3Count: asNum(s.default_part3_count, 4),
    defaultDuration: asNum(s.default_duration, 50),
    defaultPart3Point: asNum(s.default_part3_point, 0.25),
    isCustom: Boolean(s.is_custom),
  }));

  const systemConfig = cfg
    ? {
        allowSelfRegistration: Boolean(cfg.allow_self_registration),
        allowGuestPreview: Boolean(cfg.allow_guest_preview),
        announcementEnabled: Boolean(cfg.announcement_enabled),
        announcementText: asStr(cfg.announcement_text),
      }
    : undefined;

  const userStates: Record<string, Record<string, unknown>> = {};
  for (const row of stateRows) {
    const uid = asStr(row.user_id);
    if (!userStates[uid]) userStates[uid] = {};
    userStates[uid][asStr(row.state_key)] = parseJsonCol(row.state_value_json, null);
  }

  // Questions
  const qOptsMap = new Map<string, string[]>();
  for (const o of qOptRows) {
    const qid = asStr(o.question_id);
    const arr = qOptsMap.get(qid) ?? [];
    arr.push(asStr(o.option_text));
    qOptsMap.set(qid, arr);
  }
  const qStmtsMap = new Map<string, Array<{ id: string; text: string; isTrue: boolean }>>();
  for (const st of qStmtRows) {
    const qid = asStr(st.question_id);
    const arr = qStmtsMap.get(qid) ?? [];
    arr.push({
      id: asStr(st.stmt_key),
      text: asStr(st.stmt_text),
      isTrue: Boolean(st.is_true),
    });
    qStmtsMap.set(qid, arr);
  }
  const qAccMap = new Map<string, string[]>();
  for (const a of qAccRows) {
    const qid = asStr(a.question_id);
    const arr = qAccMap.get(qid) ?? [];
    arr.push(asStr(a.answer_value));
    qAccMap.set(qid, arr);
  }

  const questions = questionRows.map((q) => {
    const qid = asStr(q.id);
    const obj: Record<string, unknown> = {
      id: qid,
      subject: q.subject_id,
      grade: /^\d+$/.test(asStr(q.grade)) ? Number(q.grade) : q.grade,
      topic: q.topic,
      level: q.cognitive_level,
      type: q.question_type,
      prompt: q.prompt,
      explanation: q.explanation,
      createdAt: q.created_at_iso,
    };
    const opts = qOptsMap.get(qid);
    if (opts && opts.length > 0) obj.options = opts;
    if (q.correct_option_index !== null && q.correct_option_index !== undefined) {
      obj.correctOptionIndex = Number(q.correct_option_index);
    }
    const stmts = qStmtsMap.get(qid);
    if (stmts && stmts.length > 0) obj.statements = stmts;
    if (q.short_answer !== null && q.short_answer !== undefined) obj.shortAnswer = q.short_answer;
    const accAns = qAccMap.get(qid);
    if (accAns && accAns.length > 0) obj.acceptedAnswers = accAns;
    if (q.is_private) obj.isPrivate = true;
    if (q.owner_teacher_id) obj.ownerTeacherId = q.owner_teacher_id;
    if (q.owner_teacher_name) obj.ownerTeacherName = q.owner_teacher_name;
    if (q.source_exam_id) obj.sourceExamId = q.source_exam_id;
    if (q.source_exam_title) obj.sourceExamTitle = q.source_exam_title;
    const shares = shareMap.get(`question:${qid}`);
    if (shares && shares.length > 0) obj.sharedWith = shares;
    return obj;
  });

  // Question Bank Files
  const qbfQMap = new Map<string, string[]>();
  for (const r of qbfqRows) {
    const fid = asStr(r.file_id);
    const arr = qbfQMap.get(fid) ?? [];
    arr.push(asStr(r.question_id));
    qbfQMap.set(fid, arr);
  }
  const questionBankFiles = qbfRows.map((f) => {
    const fid = asStr(f.id);
    const rec: Record<string, unknown> = {
      id: fid,
      kind: f.kind,
      fileName: f.file_name,
      format: f.format,
      mimeType: f.mime_type,
      fileSize: asNum(f.file_size, 0),
      uploadedAt: f.uploaded_at_iso,
      uploaderId: f.uploader_id,
      uploaderName: f.uploader_name,
      uploaderRole: f.uploader_role,
      subject: f.subject_id,
      grade: /^\d+$/.test(asStr(f.grade)) ? Number(f.grade) : f.grade,
    };
    if (f.exam_code) rec.examCode = f.exam_code;
    if (f.exam_title) rec.examTitle = f.exam_title;
    if (f.question_count !== null && f.question_count !== undefined) {
      rec.questionCount = Number(f.question_count);
    }
    if (f.paired_file_id) rec.pairedFileId = f.paired_file_id;
    if (f.paired_file_name) rec.pairedFileName = f.paired_file_name;
    const qIds = qbfQMap.get(fid);
    if (qIds && qIds.length > 0) rec.questionIds = qIds;
    if (f.text_content) rec.textContent = f.text_content;
    if (f.file_path) {
      const dataUrl = readUploadAsDataUrl(f.file_path, asStr(f.mime_type));
      if (dataUrl) rec.rawDataUrl = dataUrl;
    }
    return rec;
  });

  // Private Classes
  const privateClasses = classRows.map((c) => {
    const cid = asStr(c.id);
    const obj: Record<string, unknown> = {
      id: cid,
      name: c.name,
      grade: /^\d+$/.test(asStr(c.grade)) ? Number(c.grade) : c.grade,
      ownerTeacherId: c.owner_teacher_id,
      ownerTeacherName: c.owner_teacher_name,
      createdAt: c.created_at_iso,
    };
    if (c.class_code) obj.classCode = c.class_code;
    if (c.subject_id) obj.subject = c.subject_id;
    if (c.description) obj.description = c.description;
    if (c.avatar_url) obj.avatarUrl = c.avatar_url;
    if (c.require_approval) obj.requireApproval = true;
    const shares = shareMap.get(`private_class:${cid}`);
    if (shares && shares.length > 0) obj.sharedWith = shares;
    return obj;
  });

  // Class Join Requests
  const classJoinRequests = cjrRows.map((r) => {
    const obj: Record<string, unknown> = {
      id: r.id,
      classId: r.class_id,
      classCode: r.class_code,
      studentUserId: r.student_user_id,
      studentName: r.student_name,
      status: r.status,
      requestedAt: r.requested_at_iso,
    };
    if (r.student_sbd) obj.studentSbd = r.student_sbd;
    if (r.student_class) obj.studentClass = r.student_class;
    if (r.student_email) obj.studentEmail = r.student_email;
    if (r.reviewed_at_iso) obj.reviewedAt = r.reviewed_at_iso;
    if (r.reviewed_by_teacher_name) obj.reviewedByTeacherName = r.reviewed_by_teacher_name;
    return obj;
  });

  // Exams
  const etcMap = new Map<string, string[]>();
  for (const r of etcRows) {
    const eid = asStr(r.exam_id);
    const arr = etcMap.get(eid) ?? [];
    arr.push(asStr(r.class_name));
    etcMap.set(eid, arr);
  }
  const eqMap = new Map<string, { p1: string[]; p2: string[]; p3: string[] }>();
  for (const r of eqRows) {
    const eid = asStr(r.exam_id);
    const bucket = eqMap.get(eid) ?? { p1: [], p2: [], p3: [] };
    if (Number(r.part_number) === 1) bucket.p1.push(asStr(r.question_id));
    else if (Number(r.part_number) === 2) bucket.p2.push(asStr(r.question_id));
    else if (Number(r.part_number) === 3) bucket.p3.push(asStr(r.question_id));
    eqMap.set(eid, bucket);
  }
  const exams = examRows.map((e) => {
    const eid = asStr(e.id);
    const qBucket = eqMap.get(eid) ?? { p1: [], p2: [], p3: [] };
    const obj: Record<string, unknown> = {
      id: eid,
      roomCode: e.room_code,
      title: e.title,
      subject: e.subject_id,
      grade: /^\d+$/.test(asStr(e.grade)) ? Number(e.grade) : e.grade,
      category: e.category,
      duration: asNum(e.duration, 45),
      durationMinutes: asNum(e.duration_minutes, 45),
      autoSubmitOnTimeout: Boolean(e.auto_submit_on_timeout),
      status: e.status,
      part1QuestionIds: qBucket.p1,
      part2QuestionIds: qBucket.p2,
      part3QuestionIds: qBucket.p3,
      part1PointPerQ: asNum(e.part1_point_per_q, 0.25),
      part2PointMaxPerQ: asNum(e.part2_point_max_per_q, 1),
      part3PointPerQ: asNum(e.part3_point_per_q, 0.5),
      shuffleQuestions: Boolean(e.shuffle_questions),
      shuffleOptions: Boolean(e.shuffle_options),
      strictProctoring: Boolean(e.strict_proctoring),
      showSolutionsAfterSubmit: Boolean(e.show_solutions_after_submit),
      createdBy: e.created_by,
      createdAt: e.created_at_iso,
    };
    const targets = etcMap.get(eid);
    if (targets && targets.length > 0) obj.targetClasses = targets;
    if (e.visibility_scope) obj.visibilityScope = e.visibility_scope;
    if (e.is_private) obj.isPrivate = true;
    if (e.owner_teacher_id) obj.ownerTeacherId = e.owner_teacher_id;
    if (e.owner_teacher_name) obj.ownerTeacherName = e.owner_teacher_name;
    if (e.private_class_id) obj.privateClassId = e.private_class_id;
    if (e.scheduled_start_at) obj.scheduledStartAt = e.scheduled_start_at;
    if (e.warning_minutes !== null && e.warning_minutes !== undefined) {
      obj.warningMinutes = Number(e.warning_minutes);
    }
    if (e.exam_password_enabled) obj.examPasswordEnabled = true;
    if (e.exam_password) obj.examPassword = e.exam_password;
    if (e.max_attempts !== null && e.max_attempts !== undefined) {
      obj.maxAttempts = Number(e.max_attempts);
    }
    const shares = shareMap.get(`exam:${eid}`);
    if (shares && shares.length > 0) obj.sharedWith = shares;
    return obj;
  });

  // Class Materials
  const mkpMap = new Map<string, string[]>();
  for (const kp of matKeyRows) {
    const mid = asStr(kp.material_id);
    const arr = mkpMap.get(mid) ?? [];
    arr.push(asStr(kp.point_text));
    mkpMap.set(mid, arr);
  }
  const classMaterials = matRows.map((m) => {
    const mid = asStr(m.id);
    const obj: Record<string, unknown> = {
      id: mid,
      classId: m.class_id,
      title: m.title,
      subject: m.subject_id,
      grade: /^\d+$/.test(asStr(m.grade)) ? Number(m.grade) : m.grade,
      category: m.category,
      summary: m.summary,
      keyPoints: mkpMap.get(mid) ?? [],
      contentText: m.content_text,
      ownerTeacherId: m.owner_teacher_id,
      ownerTeacherName: m.owner_teacher_name,
      createdAt: m.created_at_iso,
    };
    if (m.attachment_name) obj.attachmentName = m.attachment_name;
    if (m.attachment_mime_type) obj.attachmentMimeType = m.attachment_mime_type;
    if (m.attachment_size !== null && m.attachment_size !== undefined) {
      obj.attachmentSize = Number(m.attachment_size);
    }
    if (m.attachment_file_path) {
      const dataUrl = readUploadAsDataUrl(
        m.attachment_file_path,
        asStr(m.attachment_mime_type, 'application/octet-stream'),
      );
      if (dataUrl) obj.attachmentDataUrl = dataUrl;
    }
    const shares = shareMap.get(`class_material:${mid}`);
    if (shares && shares.length > 0) obj.sharedWith = shares;
    return obj;
  });

  // Class Assignments
  const classAssignments = asgRows.map((a) => {
    const aid = asStr(a.id);
    const obj: Record<string, unknown> = {
      id: aid,
      classId: a.class_id,
      title: a.title,
      subject: a.subject_id,
      grade: /^\d+$/.test(asStr(a.grade)) ? Number(a.grade) : a.grade,
      description: a.description,
      dueDateLabel: a.due_date_label,
      estimatedMinutes: asNum(a.estimated_minutes, 15),
      ownerTeacherId: a.owner_teacher_id,
      ownerTeacherName: a.owner_teacher_name,
      createdAt: a.created_at_iso,
    };
    if (a.related_room_code) obj.relatedRoomCode = a.related_room_code;
    if (a.question_count !== null && a.question_count !== undefined) {
      obj.questionCount = Number(a.question_count);
    }
    const qs = parseJsonCol<unknown[] | null>(a.questions_json, null);
    if (Array.isArray(qs)) obj.questions = qs;
    if (a.question_file_name) {
      const dataUrl = a.question_file_path
        ? readUploadAsDataUrl(a.question_file_path, asStr(a.question_file_mime)) ?? ''
        : '';
      obj.questionFile = {
        name: a.question_file_name,
        mimeType: asStr(a.question_file_mime, 'application/octet-stream'),
        size: asNum(a.question_file_size, 0),
        dataUrl,
        ...(a.question_file_preview ? { textPreview: a.question_file_preview } : {}),
      };
    }
    if (a.answer_file_name) {
      const dataUrl = a.answer_file_path
        ? readUploadAsDataUrl(a.answer_file_path, asStr(a.answer_file_mime)) ?? ''
        : '';
      obj.answerFile = {
        name: a.answer_file_name,
        mimeType: asStr(a.answer_file_mime, 'application/octet-stream'),
        size: asNum(a.answer_file_size, 0),
        dataUrl,
        ...(a.answer_file_preview ? { textPreview: a.answer_file_preview } : {}),
      };
    }
    const shares = shareMap.get(`class_assignment:${aid}`);
    if (shares && shares.length > 0) obj.sharedWith = shares;
    return obj;
  });

  // Assignment Submissions
  const assignmentSubmissions = asubRows.map((s) => {
    const obj: Record<string, unknown> = {
      id: s.id,
      assignmentId: s.assignment_id,
      classId: s.class_id,
      studentUserId: s.student_user_id,
      studentName: s.student_name,
      correctCount: asNum(s.correct_count, 0),
      totalQuestions: asNum(s.total_questions, 0),
      score10: asNum(s.score10, 0),
      submittedAt: s.submitted_at_iso,
    };
    if (s.student_sbd) obj.studentSbd = s.student_sbd;
    if (s.student_class) obj.studentClass = s.student_class;
    const snap = parseJsonCol<unknown[] | null>(s.questions_snapshot_json, null);
    if (Array.isArray(snap)) obj.questionsSnapshot = snap;
    const ans = parseJsonCol<Record<string, unknown> | null>(s.answers_json, null);
    if (ans) obj.answers = ans;
    return obj;
  });

  // Class Schedules
  const classSchedules = schRows.map((s) => {
    const sid = asStr(s.id);
    const obj: Record<string, unknown> = {
      id: sid,
      classId: s.class_id,
      dayKey: s.day_key,
      timeSlot: s.time_slot,
      subject: s.subject_id,
      topic: s.topic,
      roomOrNote: s.room_or_note,
      ownerTeacherId: s.owner_teacher_id,
      ownerTeacherName: s.owner_teacher_name,
      createdAt: s.created_at_iso,
    };
    if (s.week_start) obj.weekStart = s.week_start;
    const shares = shareMap.get(`class_schedule:${sid}`);
    if (shares && shares.length > 0) obj.sharedWith = shares;
    return obj;
  });

  // Class Feed Posts
  const feedImgsMap = new Map<string, Array<{ name: string; dataUrl: string }>>();
  for (const img of feedImgRows) {
    const pid = asStr(img.post_id);
    const arr = feedImgsMap.get(pid) ?? [];
    const fp = asStr(img.file_path);
    const dataUrl = fp.startsWith('uploads/')
      ? readUploadAsDataUrl(fp, 'image/png') ?? `/${fp}`
      : fp;
    arr.push({ name: asStr(img.image_name), dataUrl });
    feedImgsMap.set(pid, arr);
  }
  const classFeedPosts = feedRows.map((p) => {
    const pid = asStr(p.id);
    const obj: Record<string, unknown> = {
      id: pid,
      classId: p.class_id,
      title: p.title,
      content: p.content,
      ownerTeacherId: p.owner_teacher_id,
      ownerTeacherName: p.owner_teacher_name,
      createdAt: p.created_at_iso,
    };
    if (p.pinned) obj.pinned = true;
    const imgs = feedImgsMap.get(pid);
    if (imgs && imgs.length > 0) obj.images = imgs;
    const reactions = parseJsonCol<Record<string, unknown> | null>(p.reactions_json, null);
    if (reactions) obj.reactions = reactions;
    if (p.updated_at_iso) obj.updatedAt = p.updated_at_iso;
    const shares = shareMap.get(`class_feed_post:${pid}`);
    if (shares && shares.length > 0) obj.sharedWith = shares;
    return obj;
  });

  // Exam Submissions
  const sqrMap = new Map<string, Array<Record<string, unknown>>>();
  for (const r of sqrRows) {
    const sid = asStr(r.submission_id);
    const arr = sqrMap.get(sid) ?? [];
    const item: Record<string, unknown> = {
      questionId: r.question_id,
      type: r.question_type,
      level: r.cognitive_level,
      earned: asNum(r.earned, 0),
      max: asNum(r.max_score, 0),
      isFullyCorrect: Boolean(r.is_fully_correct),
    };
    if (r.correct_statements_count !== null && r.correct_statements_count !== undefined) {
      item.correctStatementsCount = Number(r.correct_statements_count);
    }
    arr.push(item);
    sqrMap.set(sid, arr);
  }
  const svMap = new Map<string, Array<Record<string, unknown>>>();
  for (const v of svRows) {
    const sid = asStr(v.submission_id);
    const arr = svMap.get(sid) ?? [];
    arr.push({
      timestamp: v.violated_at_iso,
      type: v.violation_type,
      detail: v.detail,
    });
    svMap.set(sid, arr);
  }
  const salMap = new Map<string, Array<Record<string, unknown>>>();
  for (const a of salRows) {
    const sid = asStr(a.submission_id);
    const arr = salMap.get(sid) ?? [];
    const item: Record<string, unknown> = {
      id: a.action_id,
      timestamp: a.action_timestamp_iso,
      elapsedSeconds: asNum(a.elapsed_seconds, 0),
      type: a.action_type,
      detail: a.detail,
    };
    const meta = parseJsonCol<Record<string, unknown> | null>(a.metadata_json, null);
    if (meta) item.metadata = meta;
    arr.push(item);
    salMap.set(sid, arr);
  }
  const submissions = subRows.map((s) => {
    const sid = asStr(s.id);
    const obj: Record<string, unknown> = {
      id: sid,
      examId: s.exam_id,
      examTitle: s.exam_title,
      roomCode: s.room_code,
      subject: s.subject_id,
      variantCode: s.variant_code,
      studentName: s.student_name,
      studentSbd: s.student_sbd,
      studentClass: s.student_class,
      startedAt: s.started_at_iso,
      submittedAt: s.submitted_at_iso,
      elapsedSeconds: asNum(s.elapsed_seconds, 0),
      submissionReason: s.submission_reason,
      screenLeaveCount: asNum(s.screen_leave_count, 0),
      part1Score: asNum(s.part1_score, 0),
      part2Score: asNum(s.part2_score, 0),
      part3Score: asNum(s.part3_score, 0),
      totalScore: asNum(s.total_score, 0),
      maxPossibleScore: asNum(s.max_possible_score, 10),
      part1CorrectCount: asNum(s.part1_correct_count, 0),
      part1Total: asNum(s.part1_total, 0),
      part2CorrectStatements: asNum(s.part2_correct_statements, 0),
      part2TotalStatements: asNum(s.part2_total_statements, 0),
      part3CorrectCount: asNum(s.part3_correct_count, 0),
      part3Total: asNum(s.part3_total, 0),
      levelBreakdown: parseJsonCol(s.level_breakdown_json, {
        biet: { earned: 0, max: 0 },
        hieu: { earned: 0, max: 0 },
        van_dung: { earned: 0, max: 0 },
      }),
      questionResults: sqrMap.get(sid) ?? [],
      violations: svMap.get(sid) ?? [],
      actionLogs: salMap.get(sid) ?? [],
      answers: parseJsonCol(s.answers_json, { part1: {}, part2: {}, part3: {}, flagged: {} }),
      variantSnapshot: parseJsonCol(s.variant_snapshot_json, {
        variantCode: s.variant_code,
        part1: [],
        part2: [],
        part3: [],
      }),
    };
    if (s.submitted_by_user_id) obj.submittedByUserId = s.submitted_by_user_id;
    if (s.submitted_by_role) obj.submittedByRole = s.submitted_by_role;
    if (s.school_name) obj.schoolName = s.school_name;
    return obj;
  });

  // Teacher Alerts & System Logs
  const teacherAlerts = alertRows.map((a) => {
    const obj: Record<string, unknown> = {
      id: a.id,
      timestamp: a.timestamp_iso,
      studentName: a.student_name,
      studentSbd: a.student_sbd,
      studentClass: a.student_class,
      examId: a.exam_id,
      examTitle: a.exam_title,
      roomCode: a.room_code,
      variantCode: a.variant_code,
      actionType: a.action_type,
      title: a.title,
      detail: a.detail,
      severity: a.severity,
      read: Boolean(a.is_read),
    };
    if (a.alert_category) obj.alertCategory = a.alert_category;
    if (a.class_id) obj.classId = a.class_id;
    if (a.class_name) obj.className = a.class_name;
    if (a.class_code) obj.classCode = a.class_code;
    if (a.join_request_id) obj.joinRequestId = a.join_request_id;
    if (a.requires_approval !== null && a.requires_approval !== undefined) {
      obj.requiresApproval = Boolean(a.requires_approval);
    }
    return obj;
  });

  const systemLogs = logRows.map((l) => {
    const obj: Record<string, unknown> = {
      id: l.id,
      timestamp: l.timestamp_iso,
      category: l.category,
      level: l.level,
      action: l.action,
      detail: l.detail,
      actorName: l.actor_name,
      actorRole: l.actor_role,
    };
    if (l.actor_id) obj.actorId = l.actor_id;
    if (l.target_label) obj.targetLabel = l.target_label;
    return obj;
  });

  // Support Chats
  const attMap = new Map<string, Array<Record<string, unknown>>>();
  for (const att of attRows) {
    const mid = asStr(att.message_id);
    const arr = attMap.get(mid) ?? [];
    const fp = asStr(att.file_path);
    const dataUrl = fp.startsWith('uploads/')
      ? readUploadAsDataUrl(fp, asStr(att.mime_type)) ?? `/${fp}`
      : fp;
    arr.push({
      name: att.file_name,
      mimeType: att.mime_type,
      size: asNum(att.file_size, 0),
      dataUrl,
    });
    attMap.set(mid, arr);
  }
  const msgMap = new Map<string, Array<Record<string, unknown>>>();
  for (const m of msgRows) {
    const tid = asStr(m.thread_id);
    const mid = asStr(m.id);
    const arr = msgMap.get(tid) ?? [];
    const item: Record<string, unknown> = {
      id: mid,
      threadId: tid,
      senderId: m.sender_id,
      senderName: m.sender_name,
      senderRole: m.sender_role,
      text: m.message_text,
      createdAt: m.created_at_iso,
    };
    const atts = attMap.get(mid);
    if (atts && atts.length > 0) item.attachments = atts;
    arr.push(item);
    msgMap.set(tid, arr);
  }
  const supportChats = threadRows.map((t) => {
    const tid = asStr(t.id);
    const obj: Record<string, unknown> = {
      id: tid,
      userId: t.user_id,
      userName: t.user_name,
      userRole: t.user_role,
      status: t.status,
      updatedAt: t.updated_at_iso,
      unreadForAdmin: asNum(t.unread_for_admin, 0),
      unreadForUser: asNum(t.unread_for_user, 0),
      messages: msgMap.get(tid) ?? [],
    };
    if (t.user_email) obj.userEmail = t.user_email;
    return obj;
  });

  const data: Record<string, unknown> = {
    questions,
    questionBankFiles,
    exams,
    submissions,
    privateClasses,
    classJoinRequests,
    classMaterials,
    classAssignments,
    assignmentSubmissions,
    classSchedules,
    classFeedPosts,
    accounts,
    customSubjects,
    teacherAlerts,
    systemLogs,
    supportChats,
  };
  if (systemConfig) data.systemConfig = systemConfig;
  if (Object.keys(userStates).length > 0) data.userStates = userStates;

  return {
    initialized,
    version,
    deletedAccountIds,
    data,
  };
}
