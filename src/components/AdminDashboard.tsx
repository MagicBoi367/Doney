import {
  AlertCircle,
  AlertTriangle,
  ArrowRightLeft,
  BellRing,
  BookOpen,
  CheckCircle2,
  Database,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  GraduationCap,
  Headphones,
  Info,
  KeyRound,
  Layers,
  Play,
  Plus,
  Printer,
  RefreshCw,
  ScrollText,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AssignmentSubmission,
  ClassAssignment,
  ClassFeedPost,
  ClassJoinRequest,
  ClassMaterial,
  ClassScheduleSlot,
  Exam,
  ExamSubmission,
  Question,
  QuestionBankFileRecord,
  SubjectId,
  SystemConfig,
  SystemLogCategory,
  SystemLogEntry,
  SystemLogLevel,
  TeacherAlert,
  TeacherPrivateClass,
  UserAccount,
  UserRole,
} from '../types/exam';
import {
  deleteStoredAccount,
  exportAccountsToCsv,
  listAccountsSync,
  registerAccount,
  resetAccountPasswordDirect,
  subscribeAccounts,
  switchSessionAccount,
  syncAccountsWithServer,
  updateStoredAccount,
} from '../utils/authStore';
import {
  formatRelativeTimeVi,
  REALTIME_CLIENT_ID,
  requestManualRealtimeSync,
  useRealtimeNow,
  useRealtimeSyncState,
} from '../utils/realtimeClient';
import {
  formatExamClassScope,
  formatScoreVi,
  getExamDurationMinutes,
  getSubjectMeta,
} from '../utils/scoring2025';
import {
  deleteCustomSubject,
  ensureCatalogSubjectRegistered,
  searchSubjectCandidates,
  useSubjects,
} from '../utils/subjectStore';
import { AddSubjectModal } from './AddSubjectModal';
import { AdminClassesModule } from './admin/AdminClassesModule';
import { AdminQuestionBankPanel } from './admin/AdminQuestionBankPanel';
import { SubjectSearchSelect } from './SubjectSearchSelect';
import {
  appendSystemLog,
  exportSystemLogsCsv,
  exportSystemLogsJson,
  LOG_CATEGORY_LABELS,
  LOG_LEVEL_LABELS,
} from '../utils/systemLogs';
import {
  localizeGradeText,
  localizeLogCategory,
  localizeLogLevel,
  localizeSubjectName,
  useLanguage,
} from '../utils/i18n';
import { useSupportChats } from '../utils/supportChatStore';
import { AdminSupportInbox } from './SupportChatModal';
import type { AppView } from './Header';

interface AdminDashboardProps {
  currentUser: UserAccount | null;
  isDark: boolean;
  questions: Question[];
  exams: Exam[];
  submissions: ExamSubmission[];
  questionBankFiles?: QuestionBankFileRecord[];
  privateClasses?: TeacherPrivateClass[];
  classJoinRequests?: ClassJoinRequest[];
  classMaterials?: ClassMaterial[];
  classAssignments?: ClassAssignment[];
  assignmentSubmissions?: AssignmentSubmission[];
  classSchedules?: ClassScheduleSlot[];
  classFeedPosts?: ClassFeedPost[];
  alerts: TeacherAlert[];
  systemLogs?: SystemLogEntry[];
  systemConfig: SystemConfig;
  onUpdateSystemConfig: (patch: Partial<SystemConfig>) => void;
  onNavigate: (view: AppView) => void;
  onUpdateExam: (exam: Exam) => void;
  onDeleteExam: (id: string) => void;
  onDeleteAllExams?: () => void;
  onAddQuestion?: (q: Question) => void;
  onUpdateQuestion?: (q: Question) => void;
  onDeleteQuestion?: (id: string) => void;
  onDeleteAllQuestions?: (questionIds?: string[]) => void;
  onImportQuestions?: (incoming: Question[]) => void;
  onAddQuestionBankFiles?: (files: QuestionBankFileRecord[]) => void;
  onDeleteQuestionBankFile?: (fileId: string, actor?: UserAccount | null) => boolean | void;
  onCreateExam?: (exam: Exam) => void;
  onStartExam?: (exam: Exam) => void;
  onPrintExam: (exam: Exam) => void;
  onViewSubmission?: (sub: ExamSubmission) => void;
  onDeleteSubmission?: (id: string) => void;
  onAddPrivateClass?: (cls: TeacherPrivateClass) => { ok: boolean; error?: string } | void;
  onUpdatePrivateClass?: (cls: TeacherPrivateClass) => void;
  onDeletePrivateClass?: (id: string) => void;
  onReviewJoinRequest?: (requestId: string, decision: 'approved' | 'rejected') => void;
  onRemoveClassMember?: (classId: string, studentUserId: string) => void;
  onDeleteClassMaterial?: (id: string) => void;
  onDeleteClassAssignment?: (id: string) => void;
  onDeleteAssignmentSubmission?: (id: string) => void;
  onAddScheduleSlot?: (slot: ClassScheduleSlot) => void;
  onUpdateScheduleSlot?: (slot: ClassScheduleSlot) => void;
  onDeleteScheduleSlot?: (id: string) => void;
  onAddClassFeedPost?: (post: ClassFeedPost) => void;
  onUpdateClassFeedPost?: (post: ClassFeedPost) => void;
  onDeleteClassFeedPost?: (id: string) => void;
  onEnterClass?: (classId: string) => void;
  onMarkAlertRead: (id: string) => void;
  onMarkAllAlertsRead: () => void;
  onClearAlerts: () => void;
  onTriggerTestAlert: () => void;
  onClearSystemLogs?: () => void;
  onSwitchAccount: (user: UserAccount) => void;
  onResetAllData: () => void;
  requestedTab?: { tab: AdminTab; nonce: number } | null;
  onTabChange?: (tab: AdminTab) => void;
  onOpenClassesSection?: () => void;
}

export type AdminTab =
  | 'overview'
  | 'users'
  | 'classes'
  | 'content'
  | 'question_bank'
  | 'system'
  | 'logs'
  | 'support';

interface TooltipPayloadItem {
  name?: string;
  value?: number;
  payload?: {
    name?: string;
    label?: string;
    questions?: number;
    exams?: number;
    submissions?: number;
    count?: number;
    value?: number;
    percent?: number;
  };
}

function SubjectChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<TooltipPayloadItem>;
}) {
  const { tx } = useLanguage();
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-md dark:border-slate-700 dark:bg-slate-900">
      <p className="font-display font-bold text-slate-900 dark:text-slate-50">
        {item.name}
      </p>
      <div className="mt-1 space-y-0.5 font-mono text-slate-700 tabular-nums dark:text-slate-300">
        <p>{tx('Câu hỏi', 'Questions')}: <strong>{item.questions ?? 0}</strong></p>
        <p>{tx('Đề thi', 'Exams')}: <strong>{item.exams ?? 0}</strong></p>
        <p>{tx('Lượt nộp bài', 'Submissions')}: <strong>{item.submissions ?? 0}</strong></p>
      </div>
    </div>
  );
}

function SimpleCountTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<TooltipPayloadItem>;
}) {
  const { tx } = useLanguage();
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-md dark:border-slate-700 dark:bg-slate-900">
      <p className="font-display font-bold text-slate-900 dark:text-slate-50">
        {item.label ?? item.name}
      </p>
      <p className="mt-1 font-mono text-slate-700 tabular-nums dark:text-slate-300">
        {tx('Số lượng', 'Count')}: <strong>{item.count ?? item.value ?? 0}</strong>
        {item.percent !== undefined ? ` (${item.percent}%)` : ''}
      </p>
    </div>
  );
}

function getStorageUsageKb(): number {
  try {
    let bytes = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith('kythi2025_')) continue;
      const v = localStorage.getItem(k) ?? '';
      bytes += (k.length + v.length) * 2;
    }
    return Math.max(1, Math.round(bytes / 1024));
  } catch {
    return 0;
  }
}

export function AdminDashboard({
  currentUser,
  isDark,
  questions,
  exams,
  submissions,
  questionBankFiles = [],
  privateClasses = [],
  classJoinRequests = [],
  classMaterials = [],
  classAssignments = [],
  assignmentSubmissions = [],
  classSchedules = [],
  classFeedPosts = [],
  alerts,
  systemLogs = [],
  systemConfig,
  onUpdateSystemConfig,
  onNavigate,
  onUpdateExam,
  onDeleteExam,
  onDeleteAllExams,
  onDeleteQuestion,
  onDeleteAllQuestions,
  onStartExam,
  onPrintExam,
  onAddPrivateClass,
  onUpdatePrivateClass,
  onDeletePrivateClass,
  onReviewJoinRequest,
  onRemoveClassMember,
  onDeleteClassMaterial,
  onDeleteClassAssignment,
  onDeleteAssignmentSubmission,
  onAddScheduleSlot,
  onUpdateScheduleSlot,
  onDeleteScheduleSlot,
  onAddClassFeedPost,
  onUpdateClassFeedPost,
  onDeleteClassFeedPost,
  onEnterClass,
  onMarkAlertRead,
  onMarkAllAlertsRead,
  onClearAlerts,
  onTriggerTestAlert,
  onClearSystemLogs,
  onSwitchAccount,
  onResetAllData,
  requestedTab = null,
  onTabChange,
  onOpenClassesSection,
}: AdminDashboardProps) {
  const { language, t, tx } = useLanguage();
  const supportThreads = useSupportChats();
  const unreadSupportCount = useMemo(
    () => supportThreads.reduce((sum, th) => sum + (th.unreadForAdmin || 0), 0),
    [supportThreads],
  );
  const subjects = useSubjects();
  const [addSubjectModalOpen, setAddSubjectModalOpen] = useState(false);
  const [subjectCatalogSearch, setSubjectCatalogSearch] = useState('');
  const [confirmDeleteSubjectId, setConfirmDeleteSubjectId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [accounts, setAccounts] = useState<UserAccount[]>(() => listAccountsSync());
  const realtimeNow = useRealtimeNow(15_000);

  useEffect(() => {
    if (requestedTab?.tab) {
      setActiveTab(requestedTab.tab);
    }
  }, [requestedTab]);

  useEffect(() => {
    onTabChange?.(activeTab);
  }, [activeTab, onTabChange]);

  useEffect(() => {
    setAccounts(listAccountsSync());
    return subscribeAccounts((next) => setAccounts(next));
  }, []);

  // User management state
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | UserRole>('all');
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [newRole, setNewRole] = useState<UserRole>('student');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newSbd, setNewSbd] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newSchool, setNewSchool] = useState('THPT Chuyên Chu Văn An');
  const [newSubject, setNewSubject] = useState<SubjectId>('');
  const [userFeedback, setUserFeedback] = useState<{
    type: 'ok' | 'err';
    msg: string;
  } | null>(null);

  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('student');
  const [editSbd, setEditSbd] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editSchool, setEditSchool] = useState('');
  const [editSubject, setEditSubject] = useState<SubjectId>('toan');

  const [resetUserId, setResetUserId] = useState<string | null>(null);
  const [resetPw, setResetPw] = useState('');
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);

  // Content management state
  const [examSearch, setExamSearch] = useState('');
  const [examStatusFilter, setExamStatusFilter] = useState<'all' | Exam['status']>('all');
  const [confirmDeleteExamId, setConfirmDeleteExamId] = useState<string | null>(null);
  const [confirmDeleteAllExamsOpen, setConfirmDeleteAllExamsOpen] = useState(false);
  const [confirmDeleteAllQuestionsOpen, setConfirmDeleteAllQuestionsOpen] = useState(false);
  const [contentFeedback, setContentFeedback] = useState<string | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [systemSubTab, setSystemSubTab] = useState<'config' | 'logs'>('config');

  // System logs state
  const [logSearch, setLogSearch] = useState('');
  const [logCategoryFilter, setLogCategoryFilter] = useState<'all' | SystemLogCategory>('all');
  const [logLevelFilter, setLogLevelFilter] = useState<'all' | SystemLogLevel>('all');
  const [logRoleFilter, setLogRoleFilter] = useState<
    'all' | UserRole | 'guest' | 'system'
  >('all');
  const [logLimit, setLogLimit] = useState<50 | 100 | 250 | 'all'>(100);
  const [confirmClearLogs, setConfirmClearLogs] = useState(false);
  const [selectedLog, setSelectedLog] = useState<SystemLogEntry | null>(null);
  const realtimeSync = useRealtimeSyncState();
  const [syncingUsers, setSyncingUsers] = useState(false);
  const [syncingBundle, setSyncingBundle] = useState(false);
  const syncBundleInputRef = useRef<HTMLInputElement | null>(null);

  const handleSyncUsers = async () => {
    if (syncingUsers) return;
    setSyncingUsers(true);
    setUserFeedback(null);
    const res = await syncAccountsWithServer();
    setSyncingUsers(false);
    if (!res.ok) {
      setUserFeedback({
        type: 'err',
        msg: res.error ?? tx('Không thể đồng bộ dữ liệu người dùng.', 'Failed to sync user data.'),
      });
      return;
    }
    setAccounts(listAccountsSync());
    setUserFeedback({
      type: 'ok',
      msg: tx(
        `Đã đồng bộ ${res.totalCount} tài khoản với máy chủ (${res.addedToServer} mới đẩy lên, ${res.updatedFromServer} cập nhật về).`,
        `Synced ${res.totalCount} accounts with server (${res.addedToServer} pushed, ${res.updatedFromServer} pulled).`,
      ),
    });
  };

  const handleExportSyncBundle = async () => {
    if (syncingBundle) return;
    setSyncingBundle(true);
    setContentFeedback(null);
    try {
      const res = await fetch('/api/sync/bundle', {
        headers: {
          ...(currentUser?.id ? { 'x-actor-id': currentUser.id } : {}),
        },
        cache: 'no-store',
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { error?: string } | null;
        setContentFeedback(
          err?.error ?? tx('Không thể xuất gói đồng bộ dữ liệu.', 'Unable to export sync bundle.'),
        );
        return;
      }
      const bundle = (await res.json()) as Record<string, unknown>;
      const blob = new Blob([JSON.stringify(bundle, null, 2)], {
        type: 'application/json;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `goi_dong_bo_kythi2025_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setContentFeedback(
        tx(
          'Đã tải xuống gói đồng bộ toàn bộ User & dữ liệu hệ thống (.json).',
          'Downloaded full user & system sync bundle (.json).',
        ),
      );
    } catch {
      setContentFeedback(
        tx('Không thể kết nối máy chủ để xuất gói đồng bộ.', 'Could not connect to export sync bundle.'),
      );
    } finally {
      setSyncingBundle(false);
    }
  };

  const handleImportSyncBundleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSyncingBundle(true);
    setContentFeedback(null);
    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText) as { data?: Record<string, unknown> } & Record<string, unknown>;
      const payloadData =
        parsed && typeof parsed === 'object' && parsed.data && typeof parsed.data === 'object'
          ? parsed.data
          : parsed;
      const res = await fetch('/api/sync/bundle', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(currentUser?.id ? { 'x-actor-id': currentUser.id } : {}),
        },
        body: JSON.stringify({
          data: payloadData,
          mode: 'merge',
          sourceClientId: REALTIME_CLIENT_ID,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        accountsCount?: number;
        error?: string;
      } | null;
      if (!res.ok || !json?.ok) {
        setContentFeedback(
          json?.error ?? tx('Tệp đồng bộ không hợp lệ hoặc bị từ chối.', 'Invalid or rejected sync bundle.'),
        );
        return;
      }
      await requestManualRealtimeSync();
      setAccounts(listAccountsSync());
      setContentFeedback(
        tx(
          `Đã nhập và gộp gói đồng bộ thành công (${json.accountsCount ?? listAccountsSync().length} tài khoản trên máy chủ).`,
          `Merged sync bundle successfully (${json.accountsCount ?? listAccountsSync().length} accounts on server).`,
        ),
      );
    } catch {
      setContentFeedback(
        tx('Không thể đọc tệp đồng bộ (.json). Vui lòng kiểm tra lại định dạng tệp.', 'Unable to read sync JSON file.'),
      );
    } finally {
      setSyncingBundle(false);
    }
  };

  useEffect(() => {
    if (!confirmDeleteAllExamsOpen && !confirmDeleteAllQuestionsOpen && !selectedLog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setConfirmDeleteAllExamsOpen(false);
        setConfirmDeleteAllQuestionsOpen(false);
        setSelectedLog(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [confirmDeleteAllExamsOpen, confirmDeleteAllQuestionsOpen, selectedLog]);

  const gridStroke = isDark ? '#334155' : '#E2E8F0';
  const tickFill = isDark ? '#94A3B8' : '#64748B';

  const stats = useMemo(() => {
    const studentCount = accounts.filter((a) => a.role === 'student').length;
    const teacherCount = accounts.filter((a) => a.role === 'teacher').length;
    const adminCount = accounts.filter((a) => a.role === 'admin').length;

    const activeExams = exams.filter((e) => e.status === 'active').length;
    const draftExams = exams.filter((e) => e.status === 'draft').length;
    const closedExams = exams.filter((e) => e.status === 'closed').length;

    const p1Q = questions.filter((q) => q.type === 'multiple_choice').length;
    const p2Q = questions.filter((q) => q.type === 'true_false').length;
    const p3Q = questions.filter((q) => q.type === 'short_answer').length;

    const avgScore =
      submissions.length > 0
        ? submissions.reduce((sum, s) => sum + s.totalScore, 0) / submissions.length
        : 0;
    const passCount = submissions.filter((s) => s.totalScore >= 5).length;
    const passRate =
      submissions.length > 0 ? Math.round((passCount / submissions.length) * 100) : 0;

    const unreadAlerts = alerts.filter((a) => !a.read).length;
    const criticalAlerts = alerts.filter((a) => a.severity === 'critical').length;
    const flaggedSubmissions = submissions.filter((s) => s.violations.length > 0).length;

    return {
      studentCount,
      teacherCount,
      adminCount,
      activeExams,
      draftExams,
      closedExams,
      p1Q,
      p2Q,
      p3Q,
      avgScore,
      passRate,
      unreadAlerts,
      criticalAlerts,
      flaggedSubmissions,
      storageKb: getStorageUsageKb(),
    };
  }, [accounts, alerts, exams, questions, submissions]);

  const subjectStatsData = useMemo(() => {
    return subjects.map((meta) => ({
      name:
        language === 'en'
          ? localizeSubjectName(meta.id, meta.name, language)
          : meta.shortName,
      questions: questions.filter((q) => q.subject === meta.id).length,
      exams: exams.filter((e) => e.subject === meta.id).length,
      submissions: submissions.filter((s) => s.subject === meta.id).length,
    }));
  }, [exams, language, questions, subjects, submissions]);

  const scoreDistributionData = useMemo(() => {
    const bands = [
      { label: '< 3,5', min: 0, max: 3.499, color: '#DC2626' },
      { label: '3,5 – 4,9', min: 3.5, max: 4.999, color: '#D97706' },
      { label: '5,0 – 6,4', min: 5.0, max: 6.499, color: '#0284C7' },
      { label: '6,5 – 7,9', min: 6.5, max: 7.999, color: '#1D4ED8' },
      { label: '8,0 – 8,9', min: 8.0, max: 8.999, color: '#059669' },
      { label: '9,0 – 10', min: 9.0, max: 10.01, color: '#047857' },
    ];
    return bands.map((b) => {
      const count = submissions.filter(
        (s) => s.totalScore >= b.min && s.totalScore <= b.max,
      ).length;
      const percent =
        submissions.length > 0 ? Math.round((count / submissions.length) * 100) : 0;
      return { ...b, count, percent };
    });
  }, [submissions]);

  const rolePieData = useMemo(() => {
    const total = Math.max(1, accounts.length);
    return [
      {
        label: tx('Học sinh', 'Students'),
        value: stats.studentCount,
        percent: Math.round((stats.studentCount / total) * 100),
        color: '#1D4ED8',
      },
      {
        label: tx('Giáo viên', 'Teachers'),
        value: stats.teacherCount,
        percent: Math.round((stats.teacherCount / total) * 100),
        color: '#059669',
      },
      {
        label: tx('Quản trị viên', 'Admins'),
        value: stats.adminCount,
        percent: Math.round((stats.adminCount / total) * 100),
        color: '#D97706',
      },
    ].filter((d) => d.value > 0);
  }, [accounts.length, language, stats.adminCount, stats.studentCount, stats.teacherCount]);

  const filteredAccounts = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (userRoleFilter !== 'all' && acc.role !== userRoleFilter) return false;
      if (!q) return true;
      return (
        acc.id.toLowerCase().includes(q) ||
        acc.fullName.toLowerCase().includes(q) ||
        acc.email.toLowerCase().includes(q) ||
        (acc.studentSbd ?? '').toLowerCase().includes(q) ||
        (acc.phone ?? '').toLowerCase().includes(q) ||
        (acc.schoolName ?? '').toLowerCase().includes(q)
      );
    });
  }, [accounts, userRoleFilter, userSearch]);

  const filteredExams = useMemo(() => {
    const q = examSearch.trim().toLowerCase();
    return exams.filter((e) => {
      if (examStatusFilter !== 'all' && e.status !== examStatusFilter) return false;
      if (!q) return true;
      const classMatch = (e.targetClasses ?? []).some((c) => c.toLowerCase().includes(q));
      return (
        e.title.toLowerCase().includes(q) ||
        e.roomCode.toLowerCase().includes(q) ||
        getSubjectMeta(e.subject).name.toLowerCase().includes(q) ||
        classMatch
      );
    });
  }, [examSearch, examStatusFilter, exams]);

  const classStatsSummary = useMemo(() => {
    const pendingReqs = classJoinRequests.filter((r) => r.status === 'pending').length;
    const approvedMembers = classJoinRequests.filter((r) => r.status === 'approved').length;
    return { pendingReqs, approvedMembers };
  }, [classJoinRequests]);

  const logStats = useMemo(() => {
    const infoCount = systemLogs.filter((l) => l.level === 'info').length;
    const warningCount = systemLogs.filter((l) => l.level === 'warning').length;
    const errorCount = systemLogs.filter((l) => l.level === 'error').length;
    return { total: systemLogs.length, infoCount, warningCount, errorCount };
  }, [systemLogs]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return systemLogs.filter((log) => {
      if (logCategoryFilter !== 'all' && log.category !== logCategoryFilter) return false;
      if (logLevelFilter !== 'all' && log.level !== logLevelFilter) return false;
      if (logRoleFilter !== 'all' && log.actorRole !== logRoleFilter) return false;
      if (!q) return true;
      return (
        log.action.toLowerCase().includes(q) ||
        log.detail.toLowerCase().includes(q) ||
        log.actorName.toLowerCase().includes(q) ||
        (log.targetLabel ?? '').toLowerCase().includes(q) ||
        log.id.toLowerCase().includes(q)
      );
    });
  }, [logCategoryFilter, logLevelFilter, logRoleFilter, logSearch, systemLogs]);

  const displayedLogs = useMemo(() => {
    if (logLimit === 'all') return filteredLogs;
    return filteredLogs.slice(0, logLimit);
  }, [filteredLogs, logLimit]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserFeedback(null);
    if (newRole === 'admin' && currentUser?.role !== 'admin') {
      setUserFeedback({
        type: 'err',
        msg: tx(
          'Chỉ tài khoản Quản trị viên (Admin) mới có quyền tạo thêm tài khoản Admin.',
          'Only Administrator (Admin) accounts can create another Admin account.',
        ),
      });
      return;
    }
    if (newRole === 'teacher' && !newSubject.trim()) {
      setUserFeedback({
        type: 'err',
        msg: tx(
          'Vui lòng tìm kiếm và chọn Môn phụ trách cho giáo viên.',
          'Please search and select a teaching subject for the teacher.',
        ),
      });
      return;
    }
    const res = await registerAccount(
      {
        email: newEmail,
        password: newPassword,
        fullName: newName,
        role: newRole,
        phone: newPhone,
        studentSbd: newRole === 'student' ? newSbd : undefined,
        schoolName: newRole !== 'student' ? newSchool : undefined,
        subject: newRole === 'teacher' ? newSubject : undefined,
      },
      { actorRole: currentUser?.role },
    );
    if (!res.ok) {
      setUserFeedback({ type: 'err', msg: res.error });
      return;
    }
    setAccounts(listAccountsSync());
    setNewName('');
    setNewEmail('');
    setNewPassword('');
    setNewSbd('');
    setNewPhone('');
    setShowCreateUser(false);
    setUserFeedback({
      type: 'ok',
      msg: tx(
        `Đã tạo tài khoản ${
          res.user.role === 'admin'
            ? 'Quản trị viên'
            : res.user.role === 'teacher'
              ? 'Giáo viên'
              : 'Học sinh'
        } "${res.user.fullName}" · ID: ${res.user.id} (${res.user.email}).`,
        `Created ${
          res.user.role === 'admin'
            ? 'Administrator'
            : res.user.role === 'teacher'
              ? 'Teacher'
              : 'Student'
        } account "${res.user.fullName}" · ID: ${res.user.id} (${res.user.email}).`,
      ),
    });
  };

  const startEditingUser = (acc: UserAccount) => {
    setEditingUserId(acc.id);
    setEditName(acc.fullName);
    setEditRole(acc.role);
    setEditSbd(acc.studentSbd ?? '');
    setEditPhone(acc.phone ?? '');
    setEditSchool(acc.schoolName ?? 'THPT Chuyên Chu Văn An');
    setEditSubject(acc.subject ?? 'toan');
    setResetUserId(null);
    setConfirmDeleteUserId(null);
    setUserFeedback(null);
  };

  const handleSaveEditUser = (accountId: string) => {
    const res = updateStoredAccount(
      accountId,
      {
        fullName: editName,
        role: editRole,
        phone: editPhone,
        studentSbd: editSbd,
        schoolName: editSchool,
        subject: editSubject,
      },
      { actorRole: currentUser?.role },
    );
    if (!res.ok) {
      setUserFeedback({ type: 'err', msg: res.error });
      return;
    }
    if (accountId === currentUser?.id) {
      onSwitchAccount(res.user);
    }
    setAccounts(listAccountsSync());
    setEditingUserId(null);
    setUserFeedback({
      type: 'ok',
      msg: tx(
        `Đã cập nhật thông tin & phân quyền cho ${res.user.fullName} (ID: ${res.user.id}).`,
        `Updated details & permissions for ${res.user.fullName} (ID: ${res.user.id}).`,
      ),
    });
  };

  const handleResetPw = async (accountId: string) => {
    const res = await resetAccountPasswordDirect(accountId, resetPw);
    if (!res.ok) {
      setUserFeedback({ type: 'err', msg: res.error });
      return;
    }
    setResetUserId(null);
    setResetPw('');
    setUserFeedback({
      type: 'ok',
      msg: tx(
        `Đã cấp lại mật khẩu mới cho tài khoản ${res.user.fullName}.`,
        `Password reset for ${res.user.fullName}.`,
      ),
    });
  };

  const handleDeleteUser = (accountId: string) => {
    const next = deleteStoredAccount(accountId);
    setAccounts(next);
    setConfirmDeleteUserId(null);
    setUserFeedback({
      type: 'ok',
      msg: tx('Đã xóa tài khoản khỏi hệ thống.', 'Account removed from system.'),
    });
  };

  const cycleExamStatus = (exam: Exam) => {
    const nextStatus: Exam['status'] =
      exam.status === 'active'
        ? 'closed'
        : exam.status === 'closed'
          ? 'draft'
          : 'active';
    onUpdateExam({ ...exam, status: nextStatus });
  };

  const systemLogsSectionContent = (
    <>
      {/* Summary KPIs */}
      <section
        aria-label={tx('Tổng quan nhật ký hệ thống', 'System audit logs summary')}
        className="grid grid-cols-2 gap-4 sm:grid-cols-4"
      >
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {tx('Tổng sự kiện ghi nhận', 'Total recorded events')}
          </p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-50">
            {logStats.total}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {tx('Lưu trữ tối đa 500 bản ghi gần nhất', 'Stores up to 500 most recent records')}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {tx('Thông tin hoạt động', 'Activity info')}
          </p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-blue-700 tabular-nums dark:text-blue-400">
            {logStats.infoCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {tx('Đăng nhập, tạo đề, nộp bài, lớp học', 'Logins, exams, submissions, classes')}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {tx('Cảnh báo thao tác', 'Action warnings')}
          </p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-amber-600 tabular-nums dark:text-amber-400">
            {logStats.warningCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {tx('Xóa dữ liệu, thoát thi, sai mật khẩu', 'Deletions, exits, wrong passwords')}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {tx('Lỗi / Vi phạm giám sát', 'Errors / Violations')}
          </p>
          <p
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
              logStats.errorCount > 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-slate-900 dark:text-slate-50'
            }`}
          >
            {logStats.errorCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {tx('Chuyển tab, mất mạng, vi phạm quy chế', 'Tab switches, offline, rule violations')}
          </p>
        </div>
      </section>

      {/* Filter & Action Toolbar */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
            <div>
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-slate-50">
                <ScrollText className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                <span>{tx('Nhật ký hoạt động toàn hệ thống', 'Full System Activity Logs')}</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {tx(
                  'Theo dõi thời gian thực mọi thao tác xác thực, đề thi, ngân hàng câu hỏi, lớp học, giám sát và cấu hình của toàn bộ người dùng.',
                  'Real-time tracking of authentication, exams, question bank, classes, proctoring, and configuration actions.',
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => exportSystemLogsCsv(filteredLogs)}
                disabled={filteredLogs.length === 0}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>{tx('Xuất CSV', 'Export CSV')}</span>
              </button>

              <button
                type="button"
                onClick={() => exportSystemLogsJson(filteredLogs)}
                disabled={filteredLogs.length === 0}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{tx('Xuất JSON', 'Export JSON')}</span>
              </button>

              {onClearSystemLogs &&
                (!confirmClearLogs ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClearLogs(true)}
                    disabled={systemLogs.length === 0}
                    className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{tx('Dọn log cũ', 'Clear logs')}</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onClearSystemLogs();
                        setConfirmClearLogs(false);
                        setSelectedLog(null);
                      }}
                      className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                    >
                      {tx('Xác nhận xóa log', 'Confirm clear')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearLogs(false)}
                      className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      {tx('Hủy', 'Cancel')}
                    </button>
                  </div>
                ))}
            </div>
          </div>

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <div className="relative w-full min-w-0 flex-1 sm:min-w-[220px] sm:max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder={tx(
                    'Tìm hành động, chi tiết, tên user, mã phòng...',
                    'Search action, details, user, room code...',
                  )}
                  aria-label={tx('Tìm kiếm nhật ký hệ thống', 'Search system logs')}
                  className="h-10 sm:h-9 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <select
                aria-label={tx('Lọc theo phân khu hệ thống', 'Filter by category')}
                value={logCategoryFilter}
                onChange={(e) =>
                  setLogCategoryFilter(e.target.value as 'all' | SystemLogCategory)
                }
                className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                <option value="all">{tx('Tất cả phân khu', 'All categories')}</option>
                {(Object.entries(LOG_CATEGORY_LABELS) as [SystemLogCategory, string][]).map(
                  ([key, label]) => (
                    <option key={key} value={key}>
                      {localizeLogCategory(key, language) || label}
                    </option>
                  ),
                )}
              </select>

              <select
                aria-label={tx('Lọc theo vai trò thực hiện', 'Filter by actor role')}
                value={logRoleFilter}
                onChange={(e) =>
                  setLogRoleFilter(
                    e.target.value as 'all' | UserRole | 'guest' | 'system',
                  )
                }
                className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                <option value="all">{tx('Mọi vai trò', 'All roles')}</option>
                <option value="admin">{tx('Quản trị viên', 'Administrator')}</option>
                <option value="teacher">{tx('Giáo viên', 'Teacher')}</option>
                <option value="student">{tx('Học sinh', 'Student')}</option>
                <option value="guest">{tx('Khách', 'Guest')}</option>
                <option value="system">{tx('Hệ thống', 'System')}</option>
              </select>
            </div>

            {/* Segmented Level Filter + Row Limit */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-950">
                {(
                  [
                    { id: 'all', label: tx('Tất cả', 'All') },
                    { id: 'info', label: localizeLogLevel('info', language) },
                    { id: 'warning', label: localizeLogLevel('warning', language) },
                    { id: 'error', label: localizeLogLevel('error', language) },
                  ] as const
                ).map((lv) => (
                  <button
                    key={lv.id}
                    type="button"
                    onClick={() => setLogLevelFilter(lv.id)}
                    className={`cursor-pointer whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      logLevelFilter === lv.id
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {lv.label}
                  </button>
                ))}
              </div>

              <select
                aria-label={tx('Số dòng hiển thị', 'Rows to display')}
                value={logLimit}
                onChange={(e) => {
                  const val = e.target.value;
                  setLogLimit(val === 'all' ? 'all' : (Number(val) as 50 | 100 | 250));
                }}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-700 tabular-nums focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                <option value={50}>{tx('50 dòng', '50 rows')}</option>
                <option value={100}>{tx('100 dòng', '100 rows')}</option>
                <option value={250}>{tx('250 dòng', '250 rows')}</option>
                <option value="all">{tx('Tất cả', 'All')}</option>
              </select>
            </div>
          </div>
        </div>

        {/* Log Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                <th className="px-4 py-3 whitespace-nowrap">{tx('Thời gian', 'Time')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{tx('Mức độ', 'Level')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{tx('Phân khu', 'Category')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{tx('Người thực hiện', 'Actor')}</th>
                <th className="px-4 py-3">{tx('Hành động & Chi tiết', 'Action & Details')}</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">{tx('Kiểm tra', 'Inspect')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {displayedLogs.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-12 text-center text-xs text-slate-500 dark:text-slate-400"
                  >
                    <p className="font-semibold text-slate-700 dark:text-slate-200">
                      {tx(
                        'Không có bản ghi nhật ký phù hợp bộ lọc hiện tại.',
                        'No log records match the current filter.',
                      )}
                    </p>
                    {(logSearch ||
                      logCategoryFilter !== 'all' ||
                      logLevelFilter !== 'all' ||
                      logRoleFilter !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setLogSearch('');
                          setLogCategoryFilter('all');
                          setLogLevelFilter('all');
                          setLogRoleFilter('all');
                        }}
                        className="mt-2.5 cursor-pointer text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
                      >
                        {tx('Xóa toàn bộ bộ lọc', 'Clear all filters')}
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                displayedLogs.map((log) => {
                  const roleText =
                    log.actorRole === 'admin'
                      ? tx('Quản trị viên', 'Administrator')
                      : log.actorRole === 'teacher'
                        ? tx('Giáo viên', 'Teacher')
                        : log.actorRole === 'student'
                          ? tx('Học sinh', 'Student')
                          : log.actorRole === 'system'
                            ? tx('Hệ thống', 'System')
                            : tx('Khách', 'Guest');

                  const levelColor =
                    log.level === 'error'
                      ? 'text-red-700 dark:text-red-400'
                      : log.level === 'warning'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-blue-700 dark:text-blue-400';

                  return (
                    <tr
                      key={log.id}
                      onClick={() => setSelectedLog(log)}
                      className="cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/45"
                    >
                      <td className="px-4 py-2.5 font-mono text-[11px] whitespace-nowrap text-slate-600 tabular-nums dark:text-slate-300">
                        <span className="block">
                          {formatRelativeTimeVi(log.timestamp, realtimeNow, language)}
                        </span>
                        <span className="block text-[10px] text-slate-400 dark:text-slate-500">
                          {new Date(log.timestamp).toLocaleString(language === 'en' ? 'en-US' : 'vi-VN')}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${levelColor}`}
                        >
                          {log.level === 'error' ? (
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          ) : log.level === 'warning' ? (
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <Info className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span>{localizeLogLevel(log.level, language)}</span>
                        </span>
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-[11px] font-medium text-slate-700 dark:text-slate-300">
                        {localizeLogCategory(log.category, language)}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {log.actorName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {roleText}
                        </p>
                      </td>
                      <td className="max-w-md px-4 py-2.5">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {log.action}
                          {log.targetLabel && (
                            <span className="ml-1.5 font-mono text-[11px] font-normal text-slate-500 dark:text-slate-400">
                              · {log.targetLabel}
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600 dark:text-slate-300">
                          {log.detail}
                        </p>
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedLog(log);
                          }}
                          aria-label={tx(`Xem chi tiết log ${log.action}`, `View log details ${log.action}`)}
                          className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline dark:text-blue-400"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>{tx('Chi tiết', 'Details')}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {filteredLogs.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-5 py-3 text-[11px] text-slate-500 tabular-nums dark:border-slate-800 dark:text-slate-400">
            <span>
              {tx('Đang hiển thị', 'Showing')} {displayedLogs.length} / {filteredLogs.length}{' '}
              {tx('bản ghi khớp bộ lọc (tổng', 'matching records (total')}{' '}
              {systemLogs.length} {tx('log trong hệ thống).', 'logs in system).')}
            </span>
            <span>
              {tx(
                'Bấm vào bất kỳ dòng nào để xem đầy đủ siêu dữ liệu bản ghi.',
                'Click any row to view complete record metadata.',
              )}
            </span>
          </div>
        )}
      </section>
    </>
  );

  return (
    <MotionConfig reducedMotion="user">
    <div className="mx-auto w-full max-w-7xl px-3 py-5 sm:px-6 sm:py-8 lg:px-8">
      {/* Header */}
      <div className="relative flex flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-4 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] sm:flex-row sm:items-center sm:px-6 sm:py-5 dark:border-slate-800 dark:bg-slate-900/95">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#0057FF] via-[#06B6D4] to-amber-400"
        />
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-[#0057FF] uppercase dark:text-[#22D3EE]">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#0057FF] dark:bg-[#22D3EE]" />
            {tx(
              'Trung tâm Quản trị Hệ thống · Admin Control Panel',
              'System Administration · Admin Control Panel',
            )}
          </p>
          <h1 className="mt-2 flex items-center gap-3 font-display text-xl font-extrabold tracking-tight text-[#061844] sm:text-2xl dark:text-white">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0057FF] to-[#06B6D4] text-white shadow-sm shadow-[#0057FF]/25">
              {activeTab === 'users' ? (
                <Users className="h-4.5 w-4.5" />
              ) : activeTab === 'classes' ? (
                <GraduationCap className="h-4.5 w-4.5" />
              ) : activeTab === 'content' ? (
                <Layers className="h-4.5 w-4.5" />
              ) : activeTab === 'question_bank' ? (
                <Database className="h-4.5 w-4.5" />
              ) : activeTab === 'system' ? (
                systemSubTab === 'logs' ? (
                  <ScrollText className="h-4.5 w-4.5" />
                ) : (
                  <Settings2 className="h-4.5 w-4.5" />
                )
              ) : activeTab === 'logs' ? (
                <ScrollText className="h-4.5 w-4.5" />
              ) : activeTab === 'support' ? (
                <Headphones className="h-4.5 w-4.5" />
              ) : (
                <ShieldCheck className="h-4.5 w-4.5" />
              )}
            </span>
            <span className="truncate bg-gradient-to-r from-[#061844] via-[#0057FF] to-[#0284C7] bg-clip-text text-transparent dark:from-white dark:via-[#60A5FA] dark:to-[#22D3EE]">
              {activeTab === 'users'
                ? tx('Quản lý User', 'User Management')
                : activeTab === 'classes'
                  ? tx('Quản lý Lớp học', 'Class Management')
                  : activeTab === 'content'
                    ? tx('Đề thi & Phòng thi', 'Exams & Exam Rooms')
                    : activeTab === 'question_bank'
                      ? tx('Ngân hàng câu hỏi', 'Question Bank')
                      : activeTab === 'system'
                        ? systemSubTab === 'logs'
                          ? tx('Nhật ký hệ thống', 'System Logs')
                          : tx('Cấu hình Web', 'Web Configuration')
                        : activeTab === 'logs'
                          ? tx('Nhật ký hệ thống', 'System Logs')
                          : activeTab === 'support'
                            ? tx('Hỗ trợ', 'Support')
                            : t.navAdmin}
            </span>
          </h1>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          aria-current={activeTab === 'overview' ? 'page' : undefined}
          className={`inline-flex cursor-pointer items-center gap-2 self-start whitespace-nowrap shrink-0 rounded-xl border border-amber-400 bg-gradient-to-r from-yellow-400 to-amber-400 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-sm shadow-amber-500/20 transition-all duration-150 hover:-translate-y-0.5 hover:from-yellow-300 hover:to-amber-300 hover:shadow-md hover:shadow-amber-500/25 active:translate-y-0 sm:self-auto dark:border-amber-400/80 dark:from-amber-400 dark:to-yellow-400 dark:text-slate-950 dark:hover:from-amber-300 dark:hover:to-yellow-300 ${
            activeTab === 'overview'
              ? 'ring-2 ring-amber-400/50 ring-offset-2 ring-offset-white dark:ring-offset-slate-900'
              : 'opacity-95 hover:opacity-100'
          }`}
        >
          <ShieldCheck className="h-4 w-4 shrink-0 text-slate-950" />
          <span>{t.navAdmin}</span>
        </button>
      </div>

      {/* TAB 1: WEB OVERVIEW & ANALYTICS */}
      <AnimatePresence mode="wait">
      {activeTab === 'overview' && (
        <motion.div
          key="tab-overview"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18 }}
          className="mt-5 space-y-5"
        >
          {/* 6 KPI Cards */}
          <section className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {tx('Tổng tài khoản', 'Total Accounts')}
              </p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-50">
                {accounts.length}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {stats.studentCount} {tx('HS', 'Stu')} · {stats.teacherCount}{' '}
                {tx('GV', 'Tch')} · {stats.adminCount} Admin
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {tx('Đề thi & Phòng thi', 'Exams & Rooms')}
              </p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-blue-700 tabular-nums dark:text-blue-400">
                {exams.length}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {stats.activeExams} {tx('mở', 'open')} · {stats.draftExams}{' '}
                {tx('nháp', 'draft')} · {stats.closedExams} {tx('đóng', 'closed')}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {tx('Ngân hàng câu hỏi', 'Question Bank')}
              </p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-50">
                {questions.length}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                P1: {stats.p1Q} · P2: {stats.p2Q} · P3: {stats.p3Q}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {tx('Lượt nộp bài & TB', 'Submissions & Avg')}
              </p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                {submissions.length}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {tx('TB', 'Avg')} {formatScoreVi(stats.avgScore)}
                {tx('đ', 'pt')} · {tx('Đạt', 'Pass')} {stats.passRate}%
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {tx('Cảnh báo giám sát', 'Proctoring Alerts')}
              </p>
              <p
                className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                  stats.criticalAlerts > 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-slate-900 dark:text-slate-50'
                }`}
              >
                {alerts.length}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {stats.unreadAlerts} {tx('chưa đọc', 'unread')} ·{' '}
                {stats.flaggedSubmissions} {tx('bài có cảnh báo', 'flagged')}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {tx('Lớp học & Học viên', 'Classes & Members')}
              </p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-50">
                {privateClasses.length}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {classStatsSummary.approvedMembers} {tx('HS', 'stu')} · {classStatsSummary.pendingReqs}{' '}
                {tx('chờ duyệt', 'pending')}
              </p>
            </div>
          </section>

          {/* Charts Grid */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Subject Activity Bar Chart */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-50">
                {tx(
                  'Thống kê nội dung & lượt thi theo Môn học',
                  'Content & Exam Activity by Subject',
                )}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {tx(
                  `So sánh số câu hỏi, đề thi và bài nộp trên ${subjects.length} môn`,
                  `Compare questions, exams, and submissions across ${subjects.length} subjects`,
                )}
              </p>
              <div className="mt-4 h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={subjectStatsData}
                    margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: tickFill }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: tickFill }} />
                    <Tooltip content={<SubjectChartTooltip />} />
                    <Bar dataKey="questions" name={tx('Câu hỏi', 'Questions')} fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="exams" name={tx('Đề thi', 'Exams')} fill="#059669" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="submissions" name={tx('Bài nộp', 'Submissions')} fill="#D97706" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-blue-700" />
                  {tx('Câu hỏi', 'Questions')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" />
                  {tx('Đề thi', 'Exams')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-amber-600" />
                  {tx('Bài nộp', 'Submissions')}
                </span>
              </div>
            </div>

            {/* Score Distribution Chart */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-50">
                {tx('Phổ điểm toàn hệ thống', 'System-wide Score Distribution')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {tx(
                  `Phân tầng điểm số trên ${submissions.length} bài thi đã chấm`,
                  `Score breakdown across ${submissions.length} graded submissions`,
                )}
              </p>
              <div className="mt-4 h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={scoreDistributionData}
                    margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: tickFill }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: tickFill }} />
                    <Tooltip content={<SimpleCountTooltip />} />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                      {scoreDistributionData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* User Role Breakdown Pie */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-3 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-50">
                {tx('Cơ cấu tài khoản', 'Account Breakdown')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {tx(
                  'Tỷ lệ Học sinh, Giáo viên & Admin',
                  'Share of Students, Teachers & Admins',
                )}
              </p>
              <div className="mt-3 h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={rolePieData}
                      dataKey="value"
                      nameKey="label"
                      innerRadius={38}
                      outerRadius={66}
                      paddingAngle={3}
                    >
                      {rolePieData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<SimpleCountTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 space-y-1.5 text-xs">
                {rolePieData.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between text-slate-700 dark:text-slate-300"
                  >
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-xs"
                        style={{ backgroundColor: item.color }}
                      />
                      <span>{item.label}</span>
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      {item.value} ({item.percent}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* All Feature Shortcuts Grid */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
              {tx('Điều khiển nhanh toàn bộ chức năng Web', 'Quick Controls')}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {tx(
                'Truy cập tức thì mọi phân khu quản trị và công cụ nghiệp vụ trên hệ thống',
                'Jump straight into every management module and workspace across the platform',
              )}
            </p>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  title: tx('Quản lý User & Phân quyền', 'User & Role Management'),
                  desc: tx(
                    `Tạo mới, sửa vai trò, đặt lại mật khẩu cho ${accounts.length} tài khoản`,
                    `Create, edit roles, and reset passwords for ${accounts.length} accounts`,
                  ),
                  icon: Users,
                  action: () => setActiveTab('users'),
                },
                {
                  title: tx('Lớp học', 'Classes'),
                  desc: tx(
                    `Quản lý ${privateClasses.length} lớp, mã lớp, thành viên & ${classStatsSummary.pendingReqs} yêu cầu chờ duyệt`,
                    `Manage ${privateClasses.length} classes, codes, members & ${classStatsSummary.pendingReqs} pending join requests`,
                  ),
                  icon: GraduationCap,
                  action: () => setActiveTab('classes'),
                },
                {
                  title: tx('Đề thi & Phòng thi', 'Exams & Exam Rooms'),
                  desc: tx(
                    `Điều hành ${exams.length} phòng thi, đóng/mở phòng, giám sát Thông tư 09 & đáp án`,
                    `Control ${exams.length} exam rooms, Circular 09 proctoring & solutions`,
                  ),
                  icon: Layers,
                  action: () => setActiveTab('content'),
                },
                {
                  title: t.navExamManager,
                  desc: tx(
                    `Tạo đề mới, nhập tệp Word/PDF/Excel và quản lý ${exams.length} đề thi, ${privateClasses.length} lớp thi riêng`,
                    `Create exams, import Word/PDF/Excel files, and manage ${exams.length} exams & ${privateClasses.length} private classes`,
                  ),
                  icon: FileSpreadsheet,
                  action: () => onNavigate('exam_manager'),
                },
                {
                  title: tx('Cấu hình Web & Nhật ký hệ thống', 'Web Config & Audit Logs'),
                  desc: tx(
                    `Thiết lập cổng thi, sao lưu, môn học, cảnh báo & tra cứu ${systemLogs.length} nhật ký hoạt động`,
                    `Configure portal, backups, subjects, alerts & audit ${systemLogs.length} activity logs`,
                  ),
                  icon: Settings2,
                  action: () => setActiveTab('system'),
                },
                {
                  title: tx('Hộp thư Hỗ trợ trực tuyến', 'Live Support Inbox'),
                  desc: tx(
                    `Trả lời tin nhắn thời gian thực từ học sinh, giáo viên (${unreadSupportCount} mới)`,
                    `Reply in real time to student & teacher messages (${unreadSupportCount} unread)`,
                  ),
                  icon: Headphones,
                  action: () => setActiveTab('support'),
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <motion.button
                    key={card.title}
                    type="button"
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.99 }}
                    transition={{ duration: 0.14 }}
                    onClick={card.action}
                    className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-left transition-colors hover:border-blue-400 hover:bg-blue-50/50 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:border-blue-700 dark:hover:bg-blue-950/30"
                  >
                    <Icon className="mt-0.5 h-4.5 w-4.5 shrink-0 text-blue-700 dark:text-blue-400" />
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {card.title}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                        {card.desc}
                      </p>
                    </div>
                  </motion.button>
                );
              })}
            </div>
          </section>
        </motion.div>
      )}

      {/* TAB 2: FULL USER MANAGEMENT */}
      {activeTab === 'users' && (
        <motion.div
          key="tab-users"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18 }}
          className="mt-5 space-y-5"
        >
          {/* Toolbar */}
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-full min-w-0 sm:w-auto">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder={tx(
                    'Tìm tên, ID, email, SBD, lớp, trường...',
                    'Search name, ID, email, SBD, class, school...',
                  )}
                  className="h-10 sm:h-9 w-full sm:w-64 rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="inline-flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                {(
                  [
                    { id: 'all', label: `${tx('Tất cả', 'All')} (${accounts.length})` },
                    { id: 'student', label: `${tx('Học sinh', 'Students')} (${stats.studentCount})` },
                    { id: 'teacher', label: `${tx('Giáo viên', 'Teachers')} (${stats.teacherCount})` },
                    { id: 'admin', label: `Admin (${stats.adminCount})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setUserRoleFilter(f.id)}
                    className={`cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      userRoleFilter === f.id
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 sm:inline-flex dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                <span
                  className={`h-2 w-2 rounded-full ${
                    realtimeSync.wsConnected ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                <span>
                  {realtimeSync.lastSyncedAt
                    ? `${tx('Đồng bộ lúc', 'Synced')} ${new Date(
                        realtimeSync.lastSyncedAt,
                      ).toLocaleTimeString(language === 'en' ? 'en-US' : 'vi-VN')}`
                    : tx('Đang kết nối máy chủ', 'Connecting')}
                </span>
              </span>
              <button
                type="button"
                disabled={syncingUsers}
                onClick={() => void handleSyncUsers()}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingUsers ? 'animate-spin' : ''}`} />
                <span>
                  {syncingUsers
                    ? tx('Đang đồng bộ...', 'Syncing...')
                    : tx('Đồng bộ dữ liệu User', 'Sync User Data')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => exportAccountsToCsv(accounts)}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{tx('Xuất CSV User', 'Export Users CSV')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCreateUser((v) => !v);
                  setUserFeedback(null);
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>
                  {showCreateUser
                    ? tx('Ẩn form tạo User', 'Hide Create Form')
                    : tx('Tạo User mới', 'Create User')}
                </span>
              </button>
            </div>
          </div>

          {userFeedback && (
            <div
              role={userFeedback.type === 'err' ? 'alert' : 'status'}
              className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
                userFeedback.type === 'err'
                  ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-300'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300'
              }`}
            >
              {userFeedback.type === 'err' ? (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              )}
              <span>{userFeedback.msg}</span>
            </div>
          )}

          {/* Create New User Panel */}
          {showCreateUser && (
            <form
              onSubmit={handleCreateUser}
              className="rounded-xl border border-blue-200 bg-white p-5 shadow-xs dark:border-blue-900/60 dark:bg-slate-900"
            >
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-50">
                {tx(
                  'Tạo tài khoản mới (Học sinh / Giáo viên / Quản trị viên)',
                  'Create New Account (Student / Teacher / Admin)',
                )}
              </h3>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {tx('Vai trò', 'Role')}
                  </label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                    className="mt-1.5 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="student">
                      {tx('Học sinh (cấp ID HVxxxx)', 'Student (ID HVxxxx)')}
                    </option>
                    <option value="teacher">
                      {tx('Giáo viên (cấp ID GVxxxx)', 'Teacher (ID GVxxxx)')}
                    </option>
                    {currentUser?.role === 'admin' && (
                      <option value="admin">
                        {tx('Quản trị viên Admin (cấp ID ADxxxx)', 'Administrator (ID ADxxxx)')}
                      </option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {tx('Họ và tên', 'Full Name')}
                  </label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Nguyễn Văn A"
                    className="mt-1.5 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {tx('Email đăng nhập', 'Login Email')}
                  </label>
                  <input
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="email@kythi2025.edu.vn"
                    className="mt-1.5 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                {newRole === 'student' ? (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {tx('Số báo danh (trống = tự cấp)', 'Candidate ID (blank = auto)')}
                      </label>
                      <input
                        type="text"
                        value={newSbd}
                        onChange={(e) => setNewSbd(e.target.value.toUpperCase())}
                        placeholder="0102888"
                        className="mt-1.5 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 uppercase dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {tx('Số điện thoại', 'Phone number')}
                      </label>
                      <input
                        type="tel"
                        inputMode="tel"
                        value={newPhone}
                        onChange={(e) => setNewPhone(e.target.value)}
                        placeholder={tx('VD: 0912 345 678', 'e.g., 0912 345 678')}
                        className="mt-1.5 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {tx('Đơn vị / Trường', 'School / Organization')}
                      </label>
                      <input
                        type="text"
                        required
                        value={newSchool}
                        onChange={(e) => setNewSchool(e.target.value)}
                        className="mt-1.5 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {tx('Số điện thoại', 'Phone number')}
                      </label>
                      <input
                        type="tel"
                        inputMode="tel"
                        value={newPhone}
                        onChange={(e) => setNewPhone(e.target.value)}
                        placeholder={tx('VD: 0912 345 678', 'e.g., 0912 345 678')}
                        className="mt-1.5 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                    {newRole === 'teacher' && (
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {tx('Môn phụ trách', 'Teaching Subject')}
                          </label>
                          <button
                            type="button"
                            onClick={() => setAddSubjectModalOpen(true)}
                            className="cursor-pointer whitespace-nowrap text-[11px] font-semibold text-blue-700 hover:underline dark:text-blue-400"
                          >
                            + {tx('Thêm môn', 'Add subject')}
                          </button>
                        </div>
                        <SubjectSearchSelect
                          compact
                          value={newSubject}
                          onChange={(val) => setNewSubject(val)}
                          placeholder={tx('Tìm môn phụ trách...', 'Search subject...')}
                          ariaLabel={tx(
                            'Tìm kiếm và chọn môn phụ trách',
                            'Search and select teaching subject',
                          )}
                          currentUser={currentUser}
                          onOpenAdvancedAdd={() => setAddSubjectModalOpen(true)}
                          className="mt-1.5"
                        />
                      </div>
                    )}
                  </>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {tx('Mật khẩu (≥ 6 ký tự)', 'Password (≥ 6 chars)')}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••"
                    className="mt-1.5 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateUser(false)}
                  className="cursor-pointer rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {tx('Hủy', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{tx('Lưu tài khoản', 'Save Account')}</span>
                </button>
              </div>
            </form>
          )}

          {/* User Directory Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredAccounts.length === 0 ? (
                <div className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  {tx(
                    'Không tìm thấy người dùng phù hợp bộ lọc.',
                    'No users match the current filter.',
                  )}
                </div>
              ) : (
                filteredAccounts.map((acc) => {
                  const isSelf = currentUser?.id === acc.id;
                  const isEditing = editingUserId === acc.id;
                  const isResetting = resetUserId === acc.id;
                  const isConfirmDelete = confirmDeleteUserId === acc.id;

                  return (
                    <div key={acc.id} className="px-5 py-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] font-bold text-slate-700 rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800 dark:text-slate-200">
                              ID: {acc.id}
                            </span>
                            <span className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                              {acc.fullName}
                            </span>
                            <span
                              className={`font-semibold ${
                                acc.role === 'admin'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : acc.role === 'teacher'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-blue-700 dark:text-blue-400'
                              }`}
                            >
                              {acc.role === 'admin'
                                ? tx('Quản trị viên (Admin)', 'Administrator (Admin)')
                                : acc.role === 'teacher'
                                  ? tx('Giáo viên', 'Teacher')
                                  : tx('Học sinh', 'Student')}
                            </span>
                            {isSelf && (
                              <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                {tx('(Phiên hiện tại)', '(Current session)')}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {acc.email}
                            {acc.role === 'student'
                              ? ` · ${tx('SBD', 'ID')} ${acc.studentSbd ?? '—'} · ${tx('SĐT', 'Phone')} ${acc.phone || '—'}`
                              : acc.role === 'teacher'
                                ? ` · ${localizeSubjectName(acc.subject ?? 'toan', getSubjectMeta(acc.subject ?? 'toan').name, language)} · ${acc.schoolName ?? ''}${acc.phone ? ` · ${tx('SĐT', 'Phone')} ${acc.phone}` : ''}`
                                : ` · ${acc.schoolName ?? tx('Ban Quản trị', 'Administration')}${acc.phone ? ` · ${tx('SĐT', 'Phone')} ${acc.phone}` : ''}`}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              isEditing ? setEditingUserId(null) : startEditingUser(acc)
                            }
                            className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="h-3 w-3" />
                            <span>{tx('Sửa / Phân quyền', 'Edit / Role')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetUserId(isResetting ? null : acc.id);
                              setResetPw('');
                              setEditingUserId(null);
                              setConfirmDeleteUserId(null);
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <KeyRound className="h-3 w-3" />
                            <span>{tx('Đặt lại MK', 'Reset PW')}</span>
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() => {
                                const switched = switchSessionAccount(acc.id);
                                if (switched) onSwitchAccount(switched);
                              }}
                              className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-400 dark:hover:bg-blue-950/40"
                            >
                              <ArrowRightLeft className="h-3 w-3" />
                              <span>{tx('Đăng nhập thử', 'Impersonate')}</span>
                            </button>
                          )}
                          {!isSelf && (
                            <button
                              type="button"
                              aria-label={tx(`Xóa ${acc.fullName}`, `Delete ${acc.fullName}`)}
                              onClick={() =>
                                setConfirmDeleteUserId(isConfirmDelete ? null : acc.id)
                              }
                              className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:text-slate-500 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {isEditing && (
                        <div className="mt-3 grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-4 dark:border-slate-700 dark:bg-slate-950/60">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 text-[11px] sm:col-span-4 dark:border-slate-800">
                            <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                              {tx('ID hiện tại', 'Current ID')}: {acc.id}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {tx(
                                'Đổi vai trò sẽ tự động cấp ID mới theo đầu mã vai trò (HV / GV / AD)',
                                'Changing roles automatically assigns a new prefix ID (HV / GV / AD)',
                              )}
                            </span>
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                              {tx('Họ và tên', 'Full name')}
                            </label>
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="mt-1 h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                              {tx('Vai trò', 'Role')}
                            </label>
                            <select
                              value={editRole}
                              disabled={isSelf}
                              onChange={(e) => setEditRole(e.target.value as UserRole)}
                              className="mt-1 h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            >
                              <option value="student">{tx('Học sinh (HVxxxx)', 'Student (HVxxxx)')}</option>
                              <option value="teacher">{tx('Giáo viên (GVxxxx)', 'Teacher (GVxxxx)')}</option>
                              {(currentUser?.role === 'admin' || acc.role === 'admin') && (
                                <option value="admin">Admin (ADxxxx)</option>
                              )}
                            </select>
                          </div>
                          {editRole === 'student' ? (
                            <>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                                  {tx('Số báo danh', 'Candidate ID')}
                                </label>
                                <input
                                  type="text"
                                  value={editSbd}
                                  onChange={(e) => setEditSbd(e.target.value.toUpperCase())}
                                  className="mt-1 h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 font-mono text-xs uppercase text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                                  {tx('Số điện thoại', 'Phone number')}
                                </label>
                                <input
                                  type="tel"
                                  inputMode="tel"
                                  value={editPhone}
                                  onChange={(e) => setEditPhone(e.target.value)}
                                  placeholder={tx('VD: 0912 345 678', 'e.g., 0912 345 678')}
                                  className="mt-1 h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 font-mono text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                />
                              </div>
                            </>
                          ) : (
                            <>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                                  {tx('Đơn vị / Trường', 'School / Unit')}
                                </label>
                                <input
                                  type="text"
                                  value={editSchool}
                                  onChange={(e) => setEditSchool(e.target.value)}
                                  className="mt-1 h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                                  {tx('Số điện thoại', 'Phone number')}
                                </label>
                                <input
                                  type="tel"
                                  inputMode="tel"
                                  value={editPhone}
                                  onChange={(e) => setEditPhone(e.target.value)}
                                  placeholder={tx('VD: 0912 345 678', 'e.g., 0912 345 678')}
                                  className="mt-1 h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 font-mono text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                />
                              </div>
                              {editRole === 'teacher' && (
                                <div className="sm:col-span-2">
                                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                                    {tx('Môn phụ trách', 'Subject')}
                                  </label>
                                  <SubjectSearchSelect
                                    compact
                                    value={editSubject}
                                    onChange={(val) => setEditSubject(val)}
                                    placeholder={tx('Tìm môn phụ trách...', 'Search subject...')}
                                    ariaLabel={tx('Tìm kiếm và chọn môn phụ trách', 'Search and select subject')}
                                    currentUser={currentUser}
                                    onOpenAdvancedAdd={() => setAddSubjectModalOpen(true)}
                                    className="mt-1"
                                  />
                                </div>
                              )}
                            </>
                          )}
                          <div className="flex items-center justify-end gap-2 sm:col-span-4">
                            <button
                              type="button"
                              onClick={() => setEditingUserId(null)}
                              className="cursor-pointer rounded-md border border-slate-300 px-3 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              {tx('Hủy', 'Cancel')}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveEditUser(acc.id)}
                              className="cursor-pointer rounded-md bg-blue-700 px-3 py-1 text-[11px] font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                            >
                              {tx('Lưu thay đổi', 'Save changes')}
                            </button>
                          </div>
                        </div>
                      )}

                      {isResetting && (
                        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-950/60">
                          <input
                            type="password"
                            minLength={6}
                            value={resetPw}
                            onChange={(e) => setResetPw(e.target.value)}
                            placeholder={tx('Mật khẩu mới (≥ 6 ký tự)', 'New password (≥ 6 chars)')}
                            className="h-8 min-w-[200px] flex-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => void handleResetPw(acc.id)}
                            className="cursor-pointer rounded-md bg-blue-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                          >
                            {tx('Cập nhật mật khẩu', 'Update password')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setResetUserId(null)}
                            className="cursor-pointer rounded-md border border-slate-300 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300"
                          >
                            {tx('Hủy', 'Cancel')}
                          </button>
                        </div>
                      )}

                      {isConfirmDelete && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                          <span>
                            {tx('Xác nhận xóa vĩnh viễn tài khoản', 'Permanently delete account')}{' '}
                            <strong>{acc.fullName}</strong>?
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleDeleteUser(acc.id)}
                              className="cursor-pointer rounded-md bg-red-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                            >
                              {tx('Xóa ngay', 'Delete now')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteUserId(null)}
                              className="cursor-pointer rounded-md border border-red-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:border-red-800 dark:bg-slate-900 dark:text-slate-200"
                            >
                              {tx('Hủy', 'Cancel')}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </motion.div>
      )}

      {/* TAB: CLASSES & LEARNING HUB */}
      {activeTab === 'classes' && (
        <motion.div
          key="tab-classes"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18 }}
          className="mt-5"
        >
          <AdminClassesModule
            currentUser={currentUser}
            accounts={accounts}
            privateClasses={privateClasses}
            classJoinRequests={classJoinRequests}
            classMaterials={classMaterials}
            classAssignments={classAssignments}
            assignmentSubmissions={assignmentSubmissions}
            classSchedules={classSchedules}
            classFeedPosts={classFeedPosts}
            exams={exams}
            onAddPrivateClass={onAddPrivateClass}
            onUpdatePrivateClass={onUpdatePrivateClass}
            onDeletePrivateClass={onDeletePrivateClass}
            onReviewJoinRequest={onReviewJoinRequest}
            onRemoveClassMember={onRemoveClassMember}
            onDeleteClassMaterial={onDeleteClassMaterial}
            onDeleteClassAssignment={onDeleteClassAssignment}
            onDeleteAssignmentSubmission={onDeleteAssignmentSubmission}
            onAddScheduleSlot={onAddScheduleSlot}
            onUpdateScheduleSlot={onUpdateScheduleSlot}
            onDeleteScheduleSlot={onDeleteScheduleSlot}
            onAddClassFeedPost={onAddClassFeedPost}
            onUpdateClassFeedPost={onUpdateClassFeedPost}
            onDeleteClassFeedPost={onDeleteClassFeedPost}
            onEnterClass={onEnterClass}
          />
        </motion.div>
      )}

      {/* TAB 3: CONTENT (SYNCHRONIZED SCALE) */}
      {activeTab === 'content' && (
        <motion.div
          key="tab-content"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18 }}
          className="mt-5"
        >
          {/* Section Header */}
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-end dark:border-slate-800">
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
                {tx('Điều hành tất cả Đề thi & Phòng thi', 'Manage All Exams & Rooms')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {tx(
                  'Đóng/mở phòng thi, bật tắt giám sát Thông tư 09, hiện/ẩn đáp án, thi thử hoặc mở trình soạn thảo đề.',
                  'Open/close exam rooms, toggle Circular 09 proctoring, toggle solutions, preview exams, or open manager.',
                )}
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-4">
            {/* Search & Filter Toolbar */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-col gap-2.5 md:flex-row md:items-center">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                  <input
                    type="text"
                    value={examSearch}
                    onChange={(e) => setExamSearch(e.target.value)}
                    placeholder={tx(
                      'Tìm theo tên đề thi, mã phòng, môn học hoặc lớp...',
                      'Search by exam title, room code, subject, or class...',
                    )}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white pr-9 pl-9 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500"
                  />
                  {examSearch && (
                    <button
                      type="button"
                      onClick={() => setExamSearch('')}
                      aria-label={tx('Xóa từ khóa tìm kiếm', 'Clear search')}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('exam_manager')}
                    className="inline-flex h-10 cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-3.5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>{tx('Quản lý Đề', 'Exam Manager')}</span>
                  </button>
                  {onDeleteAllExams && (
                    <button
                      type="button"
                      disabled={exams.length === 0}
                      onClick={() => {
                        setContentFeedback(null);
                        setConfirmDeleteAllExamsOpen(true);
                      }}
                      className="inline-flex h-10 cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-red-200 bg-red-50 px-3.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span className="tabular-nums">
                        {tx('Xóa hết đề', 'Delete all')} ({exams.length})
                      </span>
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-950">
                    {(
                      [
                        { id: 'all', label: tx('Tất cả', 'All') },
                        { id: 'active', label: tx('Đang mở', 'Active') },
                        { id: 'draft', label: tx('Bản nháp', 'Draft') },
                        { id: 'closed', label: tx('Đã đóng', 'Closed') },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setExamStatusFilter(opt.id)}
                        className={`cursor-pointer whitespace-nowrap shrink-0 rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                          examStatusFilter === opt.id
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-slate-600 tabular-nums dark:text-slate-400">
                    <span>
                      <strong className="text-slate-900 dark:text-slate-100">
                        {filteredExams.length}
                      </strong>{' '}
                      {tx('đề thi', 'exams')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <strong className="text-slate-900 dark:text-slate-100">
                        {stats.activeExams}
                      </strong>{' '}
                      {tx('phòng đang mở', 'active rooms')}
                    </span>
                    {(examSearch.trim() !== '' || examStatusFilter !== 'all') && (
                      <>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() => {
                            setExamSearch('');
                            setExamStatusFilter('all');
                          }}
                          className="cursor-pointer font-semibold text-blue-700 hover:underline dark:text-blue-400"
                        >
                          {tx('Đặt lại bộ lọc', 'Reset filters')}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {contentFeedback && (
              <div
                role="status"
                className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{contentFeedback}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setContentFeedback(null)}
                  aria-label={tx('Đóng thông báo', 'Close notice')}
                  className="cursor-pointer rounded p-1 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Exam Cards List */}
            {filteredExams.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
                <p className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  {exams.length === 0
                    ? tx('Chưa có đề thi nào trong hệ thống', 'No exams in the system yet')
                    : tx('Không tìm thấy đề thi phù hợp', 'No matching exams found')}
                </p>
                <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {exams.length === 0
                    ? tx(
                        'Bạn có thể tạo đề mới ở Trình Quản lý Đề hoặc khôi phục dữ liệu mẫu ở tab Cấu hình & Giám sát.',
                        'Create one in Exam Manager or restore sample data under Config & Monitoring.',
                      )
                    : tx(
                        'Thử thay đổi từ khóa tìm kiếm hoặc đặt lại bộ lọc trạng thái phòng thi.',
                        'Try adjusting your search keywords or resetting the room status filter.',
                      )}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredExams.map((exam) => {
                  const attempts = submissions.filter((s) => s.examId === exam.id).length;
                  const totalQ =
                    exam.part1QuestionIds.length +
                    exam.part2QuestionIds.length +
                    exam.part3QuestionIds.length;
                  const isDel = confirmDeleteExamId === exam.id;

                  return (
                    <section
                      key={exam.id}
                      className="overflow-hidden rounded-xl border border-slate-200 bg-white px-5 py-4 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
                    >
                      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="rounded-md bg-blue-50 px-2 py-0.5 font-mono text-xs font-bold text-blue-700 ring-1 ring-inset ring-blue-200/80 dark:bg-blue-950/60 dark:text-blue-300 dark:ring-blue-800/70">
                              {exam.roomCode}
                            </span>
                            <h3 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-slate-50">
                              {exam.title}
                            </h3>
                          </div>
                          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                            {localizeSubjectName(exam.subject, getSubjectMeta(exam.subject).name, language)} ·{' '}
                            {localizeGradeText(formatExamClassScope(exam), language)} ·{' '}
                            {totalQ} {tx('câu', 'qs')} · {getExamDurationMinutes(exam)} {tx('phút', 'min')} ·{' '}
                            {attempts} {tx('lượt nộp', 'submissions')} ·{' '}
                            {tx('Tạo bởi', 'By')} {exam.createdBy}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => cycleExamStatus(exam)}
                            className={`cursor-pointer whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                              exam.status === 'active'
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : exam.status === 'draft'
                                  ? 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                                  : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {exam.status === 'active'
                              ? tx('Đang mở', 'Active')
                              : exam.status === 'draft'
                                ? tx('Bản nháp', 'Draft')
                                : tx('Đã đóng', 'Closed')}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              onUpdateExam({
                                ...exam,
                                strictProctoring: !exam.strictProctoring,
                              })
                            }
                            className={`cursor-pointer whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                              exam.strictProctoring
                                ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
                                : 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                            }`}
                          >
                            {exam.strictProctoring
                              ? tx('Giám sát: Bật', 'Proctoring: On')
                              : tx('Giám sát: Tắt', 'Proctoring: Off')}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              onUpdateExam({
                                ...exam,
                                showSolutionsAfterSubmit: !exam.showSolutionsAfterSubmit,
                              })
                            }
                            className={`cursor-pointer whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                              exam.showSolutionsAfterSubmit
                                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300'
                                : 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                            }`}
                          >
                            {exam.showSolutionsAfterSubmit
                              ? tx('Đáp án: Hiện', 'Keys: Show')
                              : tx('Đáp án: Ẩn', 'Keys: Hide')}
                          </button>

                          {onStartExam && (
                            <button
                              type="button"
                              disabled={exam.status !== 'active'}
                              onClick={() => onStartExam(exam)}
                              className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950/70"
                            >
                              <Play className="h-3.5 w-3.5" />
                              <span>{tx('Thi thử', 'Test')}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onPrintExam(exam)}
                            className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            <span>{tx('In A4', 'Print A4')}</span>
                          </button>

                          <button
                            type="button"
                            aria-label={tx(`Xóa đề ${exam.title}`, `Delete exam ${exam.title}`)}
                            onClick={() => setConfirmDeleteExamId(isDel ? null : exam.id)}
                            className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-slate-700 dark:bg-slate-800 dark:text-red-400 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>{tx('Xóa', 'Delete')}</span>
                          </button>
                        </div>
                      </div>

                      {isDel && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                          <span>
                            {tx('Xóa đề thi', 'Delete exam')} <strong>{exam.title}</strong>?
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteExam(exam.id);
                                setConfirmDeleteExamId(null);
                              }}
                              className="cursor-pointer rounded-md bg-red-600 px-3 py-1 text-xs font-semibold text-white hover:bg-red-700"
                            >
                              {tx('Xác nhận xóa', 'Confirm delete')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteExamId(null)}
                              className="cursor-pointer rounded-md border border-red-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 dark:border-red-800 dark:bg-slate-900 dark:text-slate-200"
                            >
                              {tx('Hủy', 'Cancel')}
                            </button>
                          </div>
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </div>
        </motion.div>
      )}

      {/* TAB: QUESTION BANK */}
      {activeTab === 'question_bank' && (
        <motion.div
          key="tab-question-bank"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18 }}
          className="mt-5"
        >
          <AdminQuestionBankPanel
            questions={questions}
            exams={exams}
            onDeleteQuestion={onDeleteQuestion}
            onDeleteAllQuestions={
              onDeleteAllQuestions
                ? () => {
                    setContentFeedback(null);
                    setConfirmDeleteAllQuestionsOpen(true);
                  }
                : undefined
            }
            onOpenFullQuestionBank={() => onNavigate('question_bank')}
          />
        </motion.div>
      )}

      {/* TAB 4: SYSTEM CONFIG, ALERTS & AUDIT LOGS (SPLIT INTO 2 SECTIONS) */}
      {activeTab === 'system' && (
        <motion.div
          key="tab-system"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18 }}
          className="mt-5 space-y-5"
        >
          {/* Section Header + 2-Tab Switcher */}
          <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-center dark:border-slate-800">
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
                {systemSubTab === 'logs'
                  ? tx('Nhật ký hoạt động toàn hệ thống', 'Full System Audit Logs')
                  : tx('Cấu hình Web, Cảnh báo & Môn học', 'Web Config, Alerts & Subject Catalog')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {systemSubTab === 'logs'
                  ? tx(
                      'Theo dõi thời gian thực các sự kiện đăng nhập, phòng thi, dữ liệu và bảo mật trên toàn hệ thống.',
                      'Real-time tracking of logins, exams, data operations, and security events system-wide.',
                    )
                  : tx(
                      'Thiết lập quyền truy cập cổng thi, thông báo toàn trang, sao lưu dữ liệu, cảnh báo giám sát và danh mục môn học.',
                      'Manage portal access flags, system announcements, backups, proctoring alerts, and subject catalog.',
                    )}
              </p>
            </div>

            <div className="inline-flex flex-wrap gap-1 self-start rounded-xl border border-slate-200 bg-slate-100/80 p-1 sm:self-auto dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setSystemSubTab('config')}
                className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  systemSubTab === 'config'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Settings2 className="h-3.5 w-3.5 shrink-0" />
                <span>{tx('Cấu hình Web & Cảnh báo', 'Web Config & Alerts')}</span>
              </button>
              <button
                type="button"
                onClick={() => setSystemSubTab('logs')}
                className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  systemSubTab === 'logs'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <ScrollText className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {tx('Nhật ký hệ thống', 'System Logs')} ({systemLogs.length})
                </span>
              </button>
            </div>
          </div>

          <AnimatePresence mode="wait">
          {systemSubTab === 'config' ? (
          <motion.div
            key="system-sub-config"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            className="grid grid-cols-1 gap-6 lg:grid-cols-12"
          >
          {/* Web Feature Flags & Announcements */}
          <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
                {tx(
                  'Cấu hình tính năng & Chính sách truy cập Web',
                  'Feature Configuration & Web Access Policy',
                )}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {tx(
                  'Các thiết lập này áp dụng trực tiếp cho màn hình Đăng nhập và Cổng phòng thi',
                  'These settings apply directly to the Login screen and Exam Portal',
                )}
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50">
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {tx('Cho phép tự đăng ký tài khoản mới', 'Allow self-registration')}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {tx(
                      'Khi tắt, chỉ Admin hoặc Giáo viên mới có thể tạo tài khoản Học sinh / Giáo viên.',
                      'When off, only Admins or Teachers can create Student / Teacher accounts.',
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={systemConfig.allowSelfRegistration}
                  aria-label={tx('Cho phép tự đăng ký tài khoản mới', 'Allow self-registration')}
                  onClick={() =>
                    onUpdateSystemConfig({
                      allowSelfRegistration: !systemConfig.allowSelfRegistration,
                    })
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors ${
                    systemConfig.allowSelfRegistration
                      ? 'bg-blue-700 dark:bg-blue-600'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <motion.span
                    layout
                    transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                    className={`h-5 w-5 rounded-full bg-white shadow-xs ${
                      systemConfig.allowSelfRegistration ? 'ml-auto' : 'ml-0'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50">
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {tx('Cho phép xem trước cổng thi ở Chế độ Khách', 'Allow Guest preview mode')}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {tx(
                      'Hiển thị nút “Xem thử không cần đăng nhập” tại màn hình Đăng nhập.',
                      'Displays the “Preview without signing in” option on the login page.',
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={systemConfig.allowGuestPreview}
                  aria-label={tx('Cho phép xem trước cổng thi ở Chế độ Khách', 'Allow Guest preview mode')}
                  onClick={() =>
                    onUpdateSystemConfig({
                      allowGuestPreview: !systemConfig.allowGuestPreview,
                    })
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors ${
                    systemConfig.allowGuestPreview
                      ? 'bg-blue-700 dark:bg-blue-600'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <motion.span
                    layout
                    transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                    className={`h-5 w-5 rounded-full bg-white shadow-xs ${
                      systemConfig.allowGuestPreview ? 'ml-auto' : 'ml-0'
                    }`}
                  />
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {tx('Hiển thị thông báo toàn cổng thi', 'Show portal-wide announcement')}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {tx(
                        'Ghim biểu ngữ thông báo khẩn hoặc lịch thi trên đầu trang Phòng thi.',
                        'Pins an urgent notice or exam schedule banner at the top of the portal.',
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={systemConfig.announcementEnabled}
                    aria-label={tx('Hiển thị thông báo toàn cổng thi', 'Show portal-wide announcement')}
                    onClick={() =>
                      onUpdateSystemConfig({
                        announcementEnabled: !systemConfig.announcementEnabled,
                      })
                    }
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors ${
                      systemConfig.announcementEnabled
                        ? 'bg-blue-700 dark:bg-blue-600'
                        : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <motion.span
                      layout
                      transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                      className={`h-5 w-5 rounded-full bg-white shadow-xs ${
                        systemConfig.announcementEnabled ? 'ml-auto' : 'ml-0'
                      }`}
                    />
                  </button>
                </div>

                <textarea
                  rows={2}
                  value={systemConfig.announcementText}
                  onChange={(e) =>
                    onUpdateSystemConfig({ announcementText: e.target.value })
                  }
                  placeholder={tx(
                    'Nhập nội dung thông báo gửi thí sinh & giáo viên...',
                    'Enter announcement message for students & teachers...',
                  )}
                  className="mt-3 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {/* Backup & Reset */}
            <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
              <h3 className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                <Database className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                <span>
                  {tx('Sao lưu & Khôi phục dữ liệu Web', 'Backup & Restore Web Data')} ({stats.storageKb} KB)
                </span>
              </h3>
              {contentFeedback && (
                <div
                  role="status"
                  className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                >
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{contentFeedback}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setContentFeedback(null)}
                    className="cursor-pointer whitespace-nowrap shrink-0 text-[11px] font-semibold underline hover:no-underline"
                  >
                    {tx('Đóng', 'Close')}
                  </button>
                </div>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={syncingBundle}
                  onClick={() => void handleExportSyncBundle()}
                  className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-55 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950/70"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{tx('Xuất gói đồng bộ (.json)', 'Export Sync Bundle (.json)')}</span>
                </button>

                <button
                  type="button"
                  disabled={syncingBundle}
                  onClick={() => syncBundleInputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-55 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{tx('Nhập & gộp dữ liệu (.json)', 'Import & Merge (.json)')}</span>
                </button>
                <input
                  ref={syncBundleInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={(e) => void handleImportSyncBundleFile(e)}
                  className="hidden"
                />

                {onDeleteAllExams && (
                  <button
                    type="button"
                    disabled={exams.length === 0}
                    onClick={() => {
                      setContentFeedback(null);
                      setConfirmDeleteAllExamsOpen(true);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span className="tabular-nums">
                      {tx('Xóa tất cả đề thi', 'Delete all exams')} ({exams.length})
                    </span>
                  </button>
                )}

                {onDeleteAllQuestions && (
                  <button
                    type="button"
                    disabled={questions.length === 0}
                    onClick={() => {
                      setContentFeedback(null);
                      setConfirmDeleteAllQuestionsOpen(true);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span className="tabular-nums">
                      {tx('Xóa hết câu hỏi', 'Delete all questions')} ({questions.length})
                    </span>
                  </button>
                )}

                {!confirmResetAll ? (
                  <button
                    type="button"
                    onClick={() => setConfirmResetAll(true)}
                    className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>{tx('Khôi phục dữ liệu gốc', 'Restore default data')}</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onResetAllData();
                        setAccounts(listAccountsSync());
                        setConfirmResetAll(false);
                      }}
                      className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700"
                    >
                      {tx('Xác nhận khôi phục toàn bộ', 'Confirm full reset')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetAll(false)}
                      className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
                    >
                      {tx('Hủy', 'Cancel')}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* System Proctoring Alerts Monitor */}
          <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-6 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-slate-50">
                  <BellRing className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  <span>
                    {tx('Nhật ký cảnh báo giám sát', 'Proctoring Alerts Log')} ({alerts.length})
                  </span>
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {tx(
                    'Theo dõi chuyển tab, mất kết nối mạng hoặc tạm dừng thi trên toàn hệ thống',
                    'Track tab switches, network disconnects, or paused sessions system-wide',
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSystemSubTab('logs');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="cursor-pointer whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800/70 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950"
                >
                  {tx('Mở nhật ký hệ thống', 'Open system logs')}
                </button>
                <button
                  type="button"
                  onClick={onTriggerTestAlert}
                  className="cursor-pointer rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {tx('+ Thử cảnh báo', '+ Test alert')}
                </button>
                <button
                  type="button"
                  onClick={onMarkAllAlertsRead}
                  className="cursor-pointer rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-400 dark:hover:bg-blue-950/40"
                >
                  {tx('Đọc tất cả', 'Mark all read')}
                </button>
                <button
                  type="button"
                  onClick={onClearAlerts}
                  className="cursor-pointer rounded-lg border border-red-200 px-2.5 py-1.5 text-[11px] font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  {tx('Xóa hết', 'Clear all')}
                </button>
              </div>
            </div>

            <div className="mt-4 max-h-96 flex-1 space-y-2.5 overflow-y-auto pr-1">
              {alerts.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
                  {tx(
                    'Hiện chưa có cảnh báo giám sát nào được ghi nhận.',
                    'No proctoring alerts have been recorded yet.',
                  )}
                </div>
              ) : (
                alerts.map((al) => (
                  <div
                    key={al.id}
                    className={`rounded-lg border p-3 text-xs ${
                      !al.read
                        ? 'border-amber-300 bg-amber-50/60 dark:border-amber-800/70 dark:bg-amber-950/30'
                        : 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-950/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 dark:text-slate-100">
                          {al.title} ·{' '}
                          <span className="font-medium text-blue-700 dark:text-blue-400">
                            {al.studentName} ({al.studentSbd})
                          </span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                          {al.detail}
                        </p>
                        <p className="mt-1 font-mono text-[10px] text-slate-400 tabular-nums">
                          {tx('Phòng', 'Room')} {al.roomCode} ·{' '}
                          {formatRelativeTimeVi(al.timestamp, realtimeNow, language)} ·{' '}
                          {new Date(al.timestamp).toLocaleString(language === 'en' ? 'en-US' : 'vi-VN')}
                        </p>
                      </div>
                      {!al.read && (
                        <button
                          type="button"
                          onClick={() => onMarkAlertRead(al.id)}
                          className="shrink-0 cursor-pointer rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          {tx('Đã xem', 'Mark read')}
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* System Subject Catalog Management (search-to-reveal) */}
          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-12 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-slate-50">
                  <BookOpen className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                  <span>
                    {tx('Tra cứu & Quản lý môn học', 'Subject Catalog Lookup & Management')} (
                    {subjects.length} {tx('môn đang hoạt động', 'active subjects')})
                  </span>
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {tx(
                    'Tìm kiếm tên môn học để xem thông tin, kích hoạt từ danh mục hoặc thêm môn học tùy chỉnh mới.',
                    'Search subjects to view info, activate from the catalog, or add a custom subject.',
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddSubjectModalOpen(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{tx('Thêm môn học mới', 'Add new subject')}</span>
              </button>
            </div>

            <div className="relative max-w-md">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={subjectCatalogSearch}
                onChange={(e) => setSubjectCatalogSearch(e.target.value)}
                placeholder={tx(
                  'Nhập tên môn học để tìm kiếm (VD: Ngữ văn, Sinh học, Toán...)',
                  'Enter subject name to search (e.g., Math, Literature, Biology...)',
                )}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white pr-8 pl-9 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {subjectCatalogSearch && (
                <button
                  type="button"
                  aria-label={tx('Xóa từ khóa tìm môn', 'Clear subject search')}
                  onClick={() => setSubjectCatalogSearch('')}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {!subjectCatalogSearch.trim() ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-6 text-center dark:border-slate-700 dark:bg-slate-950/40">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {tx(
                    'Nhập tên môn học vào ô tìm kiếm phía trên để hiển thị danh sách kết quả khớp.',
                    'Enter a subject name in the search box above to display matching results.',
                  )}
                </p>
              </div>
            ) : (() => {
              const matched = searchSubjectCandidates(subjectCatalogSearch);
              if (matched.length === 0) {
                return (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-6 text-center dark:border-slate-700 dark:bg-slate-950/40">
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {tx('Không tìm thấy môn', 'Subject not found')} &ldquo;{subjectCatalogSearch.trim()}&rdquo;.{' '}
                      {tx('Bạn có thể nhấn', 'You can click')}{' '}
                      <button
                        type="button"
                        onClick={() => setAddSubjectModalOpen(true)}
                        className="cursor-pointer font-semibold text-blue-700 hover:underline dark:text-blue-400"
                      >
                        {tx('Thêm môn học mới', 'Add new subject')}
                      </button>{' '}
                      {tx('để tạo môn này.', 'to create it.')}
                    </p>
                  </div>
                );
              }
              return (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {matched.map((cand) => {
                    const qCount = cand.isRegistered
                      ? questions.filter((q) => q.subject === cand.id).length
                      : 0;
                    const exCount = cand.isRegistered
                      ? exams.filter((e) => e.subject === cand.id).length
                      : 0;
                    const displayCandName = cand.isCustom
                      ? cand.name
                      : localizeSubjectName(cand.id, cand.name, language);
                    return (
                      <div
                        key={`${cand.id}_${cand.name}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/40"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="truncate font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                              {displayCandName}
                            </p>
                            <span className="font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                              ({cand.shortName})
                            </span>
                          </div>
                          <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                            {cand.isRegistered
                              ? `${cand.defaultDuration} ${tx('phút', 'min')} · ${qCount} ${tx('câu', 'qs')} · ${exCount} ${tx('đề', 'exams')} · ${cand.isCustom ? tx('Tùy chỉnh', 'Custom') : tx('Hệ thống', 'System')}`
                              : `${cand.defaultDuration} ${tx('phút', 'min')} · ${tx('Chưa kích hoạt', 'Inactive')}`}
                          </p>
                        </div>

                        {!cand.isRegistered ? (
                          <button
                            type="button"
                            onClick={() => {
                              ensureCatalogSubjectRegistered(
                                cand,
                                currentUser
                                  ? {
                                      id: currentUser.id,
                                      name: currentUser.fullName,
                                      role: currentUser.role,
                                    }
                                  : { name: tx('Quản trị viên', 'Administrator'), role: 'admin' },
                              );
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950/70"
                          >
                            <Plus className="h-3 w-3" />
                            <span>{tx('Kích hoạt', 'Activate')}</span>
                          </button>
                        ) : (
                          cand.isCustom &&
                          (confirmDeleteSubjectId === cand.id ? (
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  deleteCustomSubject(
                                    cand.id,
                                    currentUser
                                      ? {
                                          id: currentUser.id,
                                          name: currentUser.fullName,
                                          role: currentUser.role,
                                        }
                                      : { name: tx('Quản trị viên', 'Administrator'), role: 'admin' },
                                  );
                                  setConfirmDeleteSubjectId(null);
                                }}
                                className="cursor-pointer whitespace-nowrap rounded-md bg-red-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                              >
                                {tx('Xóa', 'Delete')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSubjectId(null)}
                                className="cursor-pointer whitespace-nowrap rounded-md border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
                              >
                                {tx('Hủy', 'Cancel')}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              aria-label={tx(`Xóa môn ${displayCandName}`, `Delete subject ${displayCandName}`)}
                              onClick={() => setConfirmDeleteSubjectId(cand.id)}
                              className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:text-slate-500 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ))
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </section>
          </motion.div>
          ) : (
          <motion.div
            key="system-sub-logs"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            className="space-y-5"
          >
            {systemLogsSectionContent}
          </motion.div>
          )}
          </AnimatePresence>
        </motion.div>
      )}

      {/* TAB 5: FULL SYSTEM AUDIT LOGS */}
      {activeTab === 'logs' && (
        <motion.div
          key="tab-logs"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18 }}
          className="mt-5 space-y-5"
        >
          {systemLogsSectionContent}
        </motion.div>
      )}

      {/* TAB 6: LIVE SUPPORT CHAT INBOX */}
      {activeTab === 'support' && (
        <motion.div
          key="tab-support"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18 }}
          className="mt-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400">
                <Headphones className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-slate-50">
                  {t.supportModalTitleAdmin}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.supportModalSubtitleAdmin}
                </p>
              </div>
            </div>
          </div>
          <AdminSupportInbox currentUser={currentUser} />
        </motion.div>
      )}
      </AnimatePresence>

      {/* Modal: System Log Detail Inspector */}
      {selectedLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2.5 sm:p-4 backdrop-blur-xs"
          onClick={() => setSelectedLog(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="syslog-detail-title"
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90dvh] w-[95vw] sm:w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-blue-700 dark:text-blue-400">
                  {localizeLogCategory(selectedLog.category, language)} ·{' '}
                  {localizeLogLevel(selectedLog.level, language)}
                </p>
                <h3
                  id="syslog-detail-title"
                  className="mt-0.5 break-words font-display text-base font-bold text-slate-900 dark:text-slate-50"
                >
                  {selectedLog.action}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                aria-label={tx('Đóng chi tiết nhật ký', 'Close log details')}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {tx('Mã bản ghi (ID)', 'Record ID')}
                  </p>
                  <p className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {selectedLog.id}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {tx('Thời điểm ghi', 'Timestamp')}
                  </p>
                  <p className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {new Date(selectedLog.timestamp).toLocaleString(language === 'en' ? 'en-US' : 'vi-VN')}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {tx('Người thực hiện', 'Actor')}
                  </p>
                  <p className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                    {selectedLog.actorName} ({selectedLog.actorRole})
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {tx('Đối tượng liên quan', 'Target')}
                  </p>
                  <p className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {selectedLog.targetLabel ?? '—'}
                  </p>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {tx('Mô tả chi tiết sự kiện', 'Event description')}
                </p>
                <p className="mt-1.5 leading-relaxed text-slate-800 dark:text-slate-200">
                  {selectedLog.detail}
                </p>
              </div>

              <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {tx('Dữ liệu kỹ thuật (JSON)', 'Technical data (JSON)')}
                </p>
                <pre className="mt-1.5 max-h-40 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                  {JSON.stringify(selectedLog, null, 2)}
                </pre>
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-200 px-6 py-3.5 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                {tx('Đóng', 'Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal: Delete All Exams */}
      {confirmDeleteAllExamsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2.5 sm:p-4 backdrop-blur-xs"
          onClick={() => setConfirmDeleteAllExamsOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-all-exams-title"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-[95vw] sm:w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3
                  id="delete-all-exams-title"
                  className="font-display text-base font-bold text-slate-900 dark:text-slate-50"
                >
                  {tx('Xác nhận xóa tất cả đề thi?', 'Confirm delete all exams?')}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {tx('Thao tác này sẽ xóa vĩnh viễn toàn bộ', 'This will permanently delete all')}{' '}
                  <strong className="font-mono text-red-700 tabular-nums dark:text-red-400">
                    {exams.length} {tx('đề thi', 'exams')}
                  </strong>{' '}
                  {tx(
                    'đang có trong danh sách điều hành của Quản trị viên.',
                    'currently in the administrator list.',
                  )}
                </p>
                <ul className="mt-3 space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <li className="tabular-nums">
                    • {tx('Ngân hàng câu hỏi', 'Question bank')} ({questions.length} {tx('câu', 'qs')}){' '}
                    {tx('và lịch sử bài nộp', 'and submission history')} ({submissions.length}{' '}
                    {tx('lượt', 'attempts')}) {tx('vẫn được giữ nguyên.', 'will be preserved.')}
                  </li>
                  <li>
                    •{' '}
                    {tx(
                      'Đề thi riêng tư của giáo viên khác (nếu có) vẫn được bảo toàn biệt lập.',
                      'Private exams belonging to other teachers (if any) remain isolated.',
                    )}
                  </li>
                  <li>
                    •{' '}
                    {tx(
                      'Sau khi xóa, bạn có thể tạo đề mới hoặc dùng nút Khôi phục dữ liệu gốc.',
                      'After deleting, you can create new exams or use Restore default data.',
                    )}
                  </li>
                </ul>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteAllExamsOpen(false)}
                className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {tx('Hủy', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const deletedCount = exams.length;
                  onDeleteAllExams?.();
                  setConfirmDeleteExamId(null);
                  setConfirmDeleteAllExamsOpen(false);
                  setContentFeedback(
                    tx(
                      `Đã xóa toàn bộ ${deletedCount} đề thi khỏi danh sách quản trị.`,
                      `Deleted all ${deletedCount} exams from the admin list.`,
                    ),
                  );
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-500"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="tabular-nums">
                  {tx('Xác nhận xóa tất cả', 'Confirm delete all')} ({exams.length})
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal: Delete All Questions */}
      {confirmDeleteAllQuestionsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2.5 sm:p-4 backdrop-blur-xs"
          onClick={() => setConfirmDeleteAllQuestionsOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-delete-all-questions-title"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-[95vw] sm:w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3
                  id="admin-delete-all-questions-title"
                  className="font-display text-base font-bold text-slate-900 dark:text-slate-50"
                >
                  {tx('Xác nhận xóa hết câu hỏi?', 'Confirm delete all questions?')}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {tx('Thao tác này sẽ xóa vĩnh viễn toàn bộ', 'This will permanently delete all')}{' '}
                  <strong className="font-mono text-red-700 tabular-nums dark:text-red-400">
                    {questions.length} {tx('câu hỏi', 'questions')}
                  </strong>{' '}
                  {tx(
                    'trong Ngân hàng câu hỏi và gỡ liên kết câu hỏi khỏi các đề thi hiện tại.',
                    'in the Question Bank and unlink them from current exams.',
                  )}
                </p>
                <ul className="mt-3 space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <li className="tabular-nums">
                    • {tx('Lịch sử bài nộp', 'Submission history')} ({submissions.length}{' '}
                    {tx('lượt', 'attempts')}){' '}
                    {tx('và tài khoản người dùng vẫn được giữ nguyên.', 'and user accounts remain intact.')}
                  </li>
                  <li>
                    •{' '}
                    {tx(
                      'Bạn có thể nhập file mới ở Ngân hàng câu hỏi hoặc dùng Khôi phục dữ liệu gốc.',
                      'You can import new files in Question Bank or use Restore default data.',
                    )}
                  </li>
                </ul>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteAllQuestionsOpen(false)}
                className="cursor-pointer whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {tx('Hủy', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const deletedCount = questions.length;
                  onDeleteAllQuestions?.();
                  setConfirmDeleteAllQuestionsOpen(false);
                  setContentFeedback(
                    tx(
                      `Đã xóa toàn bộ ${deletedCount} câu hỏi khỏi Ngân hàng câu hỏi.`,
                      `Deleted all ${deletedCount} questions from the Question Bank.`,
                    ),
                  );
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-500"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="tabular-nums">
                  {tx('Xác nhận xóa hết', 'Confirm delete all')} ({questions.length})
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      <AddSubjectModal
        open={addSubjectModalOpen}
        onClose={() => setAddSubjectModalOpen(false)}
        currentUser={currentUser}
        onSubjectAdded={(created) => {
          setNewSubject(created.id);
          setAddSubjectModalOpen(false);
        }}
      />
    </div>
    </MotionConfig>
  );
}
