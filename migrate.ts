import fs from 'fs';
import path from 'path';
import { APP_ROOT, closePool, initDatabase, XAMPP_MYSQL_ERROR_MESSAGE } from './db';
import {
  saveFullSnapshotToMysql,
  type PersistedStoreSnapshot,
} from './mysqlStore';

const DATA_FILE = path.resolve(APP_ROOT, '.data', 'realtime-store.json');

async function runMigration(): Promise<void> {
  if (!process.env.DB_HOST || !process.env.DB_HOST.trim()) {
    process.env.DB_HOST = 'localhost';
  }
  if (!process.env.DB_PORT) {
    process.env.DB_PORT = '3306';
  }
  if (!process.env.DB_USER) {
    process.env.DB_USER = 'root';
  }
  if (!process.env.DB_NAME) {
    process.env.DB_NAME = 'thi_trac_nghiem';
  }

  console.log('==============================================================');
  console.log('  CHUYỂN DỮ LIỆU TỪ .data/realtime-store.json SANG MYSQL');
  console.log('==============================================================');

  if (!fs.existsSync(DATA_FILE)) {
    console.error(`[migrate] Không tìm thấy tệp dữ liệu nguồn: ${DATA_FILE}`);
    process.exitCode = 1;
    return;
  }

  let parsed: Partial<PersistedStoreSnapshot>;
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    parsed = JSON.parse(raw) as Partial<PersistedStoreSnapshot>;
  } catch (err) {
    console.error(
      '[migrate] Lỗi đọc hoặc phân tích tệp .data/realtime-store.json:',
      err instanceof Error ? err.message : err,
    );
    process.exitCode = 1;
    return;
  }

  const snapshot: PersistedStoreSnapshot = {
    initialized: Boolean(parsed.initialized ?? true),
    version: typeof parsed.version === 'number' ? parsed.version : 1,
    deletedAccountIds: Array.isArray(parsed.deletedAccountIds)
      ? parsed.deletedAccountIds.filter((x): x is string => typeof x === 'string')
      : [],
    data:
      parsed.data && typeof parsed.data === 'object'
        ? (parsed.data as Record<string, unknown>)
        : {},
  };

  const dbInit = await initDatabase({ forceAttempt: true });
  if (!dbInit.connected) {
    console.error(`[migrate] ${XAMPP_MYSQL_ERROR_MESSAGE}`);
    if (dbInit.error) {
      console.error(`[migrate] Chi tiết: ${dbInit.error}`);
    }
    process.exitCode = 1;
    return;
  }

  try {
    const counts = await saveFullSnapshotToMysql(snapshot, {
      replace: false,
      skipExisting: true,
    });

    console.log('\n[migrate] Hoàn tất import dữ liệu mới (đã bỏ qua các bản ghi trùng lặp):');
    const labels: Array<[keyof typeof counts, string]> = [
      ['users', 'Tài khoản người dùng (đã băm bcrypt)'],
      ['customSubjects', 'Môn học tùy chỉnh'],
      ['privateClasses', 'Lớp học riêng của giáo viên'],
      ['classJoinRequests', 'Yêu cầu tham gia lớp'],
      ['classMaterials', 'Tài liệu lớp học'],
      ['classAssignments', 'Bài tập được giao'],
      ['assignmentSubmissions', 'Bài nộp bài tập'],
      ['classSchedules', 'Lịch học tuần'],
      ['classFeedPosts', 'Bài đăng bảng tin lớp'],
      ['questions', 'Câu hỏi ngân hàng'],
      ['questionBankFiles', 'Tệp đề/đáp án ngân hàng'],
      ['exams', 'Đề thi / phòng thi'],
      ['submissions', 'Lịch sử nộp bài thi'],
      ['teacherAlerts', 'Cảnh báo giám sát'],
      ['systemLogs', 'Nhật ký hệ thống'],
      ['supportChats', 'Luồng tin nhắn hỗ trợ'],
    ];
    for (const [key, label] of labels) {
      console.log(`  • ${label}: +${counts[key] ?? 0} bản ghi`);
    }
    console.log('\n[migrate] Kiểm tra dữ liệu trong phpMyAdmin tại http://localhost/phpmyadmin');
  } catch (err) {
    console.error(
      `[migrate] Lỗi khi ghi dữ liệu vào MySQL. ${XAMPP_MYSQL_ERROR_MESSAGE}`,
      err instanceof Error ? err.message : err,
    );
    process.exitCode = 1;
  } finally {
    await closePool();
  }
}

void runMigration();
