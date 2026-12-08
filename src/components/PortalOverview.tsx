import { BellRing, LogIn } from 'lucide-react';
import type {
  AssignmentSubmission,
  ClassAssignment,
  ClassFeedPost,
  ClassJoinRequest,
  ClassMaterial,
  ClassScheduleSlot,
  Exam,
  ExamSubmission,
  FeedReactionKey,
  Question,
  QuestionBankFileRecord,
  SystemConfig,
  TeacherPrivateClass,
  UserAccount,
  UserRole,
} from '../types/exam';
import { useLanguage } from '../utils/i18n';
import { AdminHomeOverview } from './AdminHomeOverview';
import type { AppView } from './Header';
import {
  StudentHomeDashboard,
  type StudentClassRoomTab,
  type StudentHomeSectionId,
} from './StudentHomeDashboard';
import {
  TeacherHomeDashboard,
  type TeacherClassRoomTab,
} from './TeacherHomeDashboard';

interface PortalOverviewProps {
  role: UserRole;
  currentUser: UserAccount | null;
  systemConfig?: SystemConfig;
  privateClasses?: TeacherPrivateClass[];
  allPrivateClasses?: TeacherPrivateClass[];
  classJoinRequests?: ClassJoinRequest[];
  classMaterials?: ClassMaterial[];
  classAssignments?: ClassAssignment[];
  assignmentSubmissions?: AssignmentSubmission[];
  classSchedules?: ClassScheduleSlot[];
  classFeedPosts?: ClassFeedPost[];
  onAddPrivateClass?: (cls: TeacherPrivateClass) => { ok: boolean; error?: string } | void;
  onUpdatePrivateClass?: (cls: TeacherPrivateClass) => void;
  onDeletePrivateClass?: (id: string) => void;
  onRequestJoinClass?: (targetClass: TeacherPrivateClass) => {
    ok: boolean;
    error?: string;
    request?: ClassJoinRequest;
  };
  onCancelJoinRequest?: (requestId: string) => void;
  onReviewJoinRequest?: (requestId: string, decision: 'approved' | 'rejected') => void;
  onRemoveClassMember?: (classId: string, studentUserId: string) => void;
  onAddClassMaterial?: (material: ClassMaterial) => void;
  onUpdateClassMaterial?: (material: ClassMaterial) => void;
  onDeleteClassMaterial?: (id: string) => void;
  onAddClassAssignment?: (assignment: ClassAssignment) => void;
  onUpdateClassAssignment?: (assignment: ClassAssignment) => void;
  onDeleteClassAssignment?: (id: string) => void;
  onAddAssignmentSubmission?: (submission: AssignmentSubmission) => void;
  onDeleteAssignmentSubmission?: (id: string) => void;
  onAddScheduleSlot?: (slot: ClassScheduleSlot) => void;
  onUpdateScheduleSlot?: (slot: ClassScheduleSlot) => void;
  onDeleteScheduleSlot?: (id: string) => void;
  onAddClassFeedPost?: (post: ClassFeedPost) => void;
  onUpdateClassFeedPost?: (post: ClassFeedPost) => void;
  onDeleteClassFeedPost?: (id: string) => void;
  onToggleClassFeedPostReaction?: (
    postId: string,
    reaction: FeedReactionKey,
    userId: string,
  ) => void;
  onChangeRole: (role: UserRole) => void;
  onOpenAuth: (mode?: 'login' | 'register') => void;
  exams: Exam[];
  questions: Question[];
  submissions: ExamSubmission[];
  onAddExam?: (exam: Exam) => void;
  onUpdateExam?: (exam: Exam) => void;
  onDeleteExam?: (id: string) => void;
  onDeleteSubmission?: (id: string) => void;
  onAddQuestion?: (question: Question) => void;
  onUpdateQuestion?: (question: Question) => void;
  onImportQuestions?: (incoming: Question[]) => void;
  onRecordUploadedFiles?: (files: QuestionBankFileRecord[]) => void;
  onSelectExamToStart: (exam: Exam) => void;
  onJoinByRoomCode: (code: string) => string | null;
  onOpenPrintableExam: (exam: Exam) => void;
  onViewExamResults?: (examId: string, className?: string) => void;
  onNavigate: (view: AppView) => void;
  onCreateExam: () => void;
  onViewSubmission: (sub: ExamSubmission) => void;
  activeStudentSection?: StudentHomeSectionId | null;
  onClearStudentSection?: () => void;
  studentOverviewResetNonce?: number;
  requestedStudentSection?: { sectionId: StudentHomeSectionId; nonce: number } | null;
  onStudentSectionActivated?: (sectionId: StudentHomeSectionId) => void;
  activeStudentClassId?: string | null;
  onActiveStudentClassChange?: (classId: string | null) => void;
  activeStudentClassTab?: StudentClassRoomTab | null;
  onActiveStudentClassTabChange?: (tab: StudentClassRoomTab | null) => void;
  activeTeacherClassId?: string | null;
  onActiveTeacherClassChange?: (classId: string | null) => void;
  activeTeacherClassTab?: TeacherClassRoomTab | null;
  onActiveTeacherClassTabChange?: (tab: TeacherClassRoomTab | null) => void;
  teacherClassEditNonce?: number;
  teacherClassShareNonce?: number;
  teacherClassAvatarNonce?: number;
  requestedTeacherScoreExam?: { examId: string; nonce: number } | null;
  onConsumeRequestedTeacherScoreExam?: () => void;
}

export function PortalOverview({
  role,
  currentUser,
  systemConfig,
  privateClasses = [],
  allPrivateClasses = [],
  classJoinRequests = [],
  classMaterials = [],
  classAssignments = [],
  assignmentSubmissions = [],
  classSchedules = [],
  classFeedPosts = [],
  onAddPrivateClass,
  onUpdatePrivateClass,
  onDeletePrivateClass,
  onRequestJoinClass,
  onCancelJoinRequest,
  onReviewJoinRequest,
  onRemoveClassMember,
  onAddClassMaterial,
  onUpdateClassMaterial,
  onDeleteClassMaterial,
  onAddClassAssignment,
  onUpdateClassAssignment,
  onDeleteClassAssignment,
  onAddAssignmentSubmission,
  onDeleteAssignmentSubmission,
  onAddScheduleSlot,
  onUpdateScheduleSlot,
  onDeleteScheduleSlot,
  onAddClassFeedPost,
  onUpdateClassFeedPost,
  onDeleteClassFeedPost,
  onToggleClassFeedPostReaction,
  onChangeRole,
  onOpenAuth,
  exams,
  questions,
  submissions,
  onAddExam,
  onUpdateExam,
  onDeleteExam,
  onDeleteSubmission,
  onAddQuestion,
  onUpdateQuestion,
  onImportQuestions,
  onRecordUploadedFiles,
  onSelectExamToStart,
  onJoinByRoomCode,
  onOpenPrintableExam,
  onViewExamResults,
  onNavigate,
  onCreateExam,
  onViewSubmission,
  activeStudentSection = null,
  onClearStudentSection,
  studentOverviewResetNonce = 0,
  requestedStudentSection,
  onStudentSectionActivated,
  activeStudentClassId,
  onActiveStudentClassChange,
  activeStudentClassTab,
  onActiveStudentClassTabChange,
  activeTeacherClassId,
  onActiveTeacherClassChange,
  activeTeacherClassTab,
  onActiveTeacherClassTabChange,
  teacherClassEditNonce,
  teacherClassShareNonce,
  teacherClassAvatarNonce,
  requestedTeacherScoreExam = null,
  onConsumeRequestedTeacherScoreExam,
}: PortalOverviewProps) {
  const { tx } = useLanguage();

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-3 py-5 sm:px-6 sm:py-8 lg:px-8">
      {systemConfig?.announcementEnabled && systemConfig.announcementText.trim() && (
        <div
          role="status"
          className="mb-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/85 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-200"
        >
          <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="min-w-0 flex-1">
            <span className="font-bold">{tx('Thông báo hệ thống:', 'System announcement:')} </span>
            <span>{systemConfig.announcementText}</span>
          </div>
          {role === 'admin' && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="cursor-pointer whitespace-nowrap shrink-0 font-semibold text-amber-800 underline hover:text-amber-950 dark:text-amber-300 dark:hover:text-amber-100"
            >
              {tx('Chỉnh sửa', 'Edit')}
            </button>
          )}
        </div>
      )}

      {/* Workspace Mode Toolbar for guest preview (kept outside <header> per Top Bar Contract) */}
      {!currentUser && (
        <div className="mb-6 flex flex-col justify-end gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-center dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="group"
              aria-label={tx('Chế độ làm việc', 'Workspace mode')}
              className="inline-flex items-center gap-1 self-start rounded-lg bg-slate-100 p-1 sm:self-auto dark:bg-slate-800"
            >
              <button
                type="button"
                onClick={() => onChangeRole('student')}
                className={`cursor-pointer whitespace-nowrap shrink-0 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors duration-150 ${
                  role === 'student'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {tx('Thí sinh dự thi', 'Student Mode')}
              </button>
              <button
                type="button"
                onClick={() => onChangeRole('teacher')}
                className={`cursor-pointer whitespace-nowrap shrink-0 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors duration-150 ${
                  role === 'teacher'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {tx('Giáo viên & Hội đồng thi', 'Teacher & Exam Board')}
              </button>
            </div>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>{tx('Đăng nhập / Đăng ký', 'Sign In / Register')}</span>
            </button>
          </div>
        </div>
      )}

      {role === 'student' ? (
        <StudentHomeDashboard
          currentUser={currentUser}
          exams={exams}
          questions={questions}
          submissions={submissions}
          allPrivateClasses={allPrivateClasses}
          classJoinRequests={classJoinRequests}
          classMaterials={classMaterials}
          classAssignments={classAssignments}
          assignmentSubmissions={assignmentSubmissions}
          onAddAssignmentSubmission={onAddAssignmentSubmission}
          classSchedules={classSchedules}
          classFeedPosts={classFeedPosts}
          onToggleClassFeedPostReaction={onToggleClassFeedPostReaction}
          onRequestJoinClass={(cls) =>
            onRequestJoinClass
              ? onRequestJoinClass(cls)
              : { ok: false, error: 'Chức năng gửi yêu cầu chưa sẵn sàng.' }
          }
          onCancelJoinRequest={(reqId) => onCancelJoinRequest?.(reqId)}
          onLeaveClassMembership={(classId) =>
            onRemoveClassMember?.(classId, currentUser?.id ?? 'guest_student')
          }
          onSelectExamToStart={onSelectExamToStart}
          onJoinByRoomCode={onJoinByRoomCode}
          onOpenPrintableExam={onOpenPrintableExam}
          onNavigate={onNavigate}
          onViewSubmission={onViewSubmission}
          activeSection={activeStudentSection}
          onClearSection={onClearStudentSection}
          overviewResetNonce={studentOverviewResetNonce}
          requestedSection={requestedStudentSection}
          onSectionActivated={onStudentSectionActivated}
          activeClassId={activeStudentClassId}
          onActiveClassChange={onActiveStudentClassChange}
          activeClassTab={activeStudentClassTab}
          onActiveClassTabChange={onActiveStudentClassTabChange}
        />
      ) : role === 'teacher' || (role === 'admin' && Boolean(activeTeacherClassId)) ? (
        <TeacherHomeDashboard
          currentUser={currentUser}
          exams={exams}
          questions={questions}
          submissions={submissions}
          privateClasses={role === 'admin' ? allPrivateClasses : privateClasses}
          allPrivateClasses={allPrivateClasses}
          classJoinRequests={classJoinRequests}
          classMaterials={classMaterials}
          classAssignments={classAssignments}
          assignmentSubmissions={assignmentSubmissions}
          classSchedules={classSchedules}
          classFeedPosts={classFeedPosts}
          onAddPrivateClass={(cls) =>
            onAddPrivateClass
              ? onAddPrivateClass(cls)
              : { ok: false, error: 'Chức năng tạo lớp chưa sẵn sàng.' }
          }
          onUpdatePrivateClass={(cls) => onUpdatePrivateClass?.(cls)}
          onDeletePrivateClass={(id) => onDeletePrivateClass?.(id)}
          onReviewJoinRequest={(reqId, decision) =>
            onReviewJoinRequest?.(reqId, decision)
          }
          onRemoveClassMember={(classId, studentUserId) =>
            onRemoveClassMember?.(classId, studentUserId)
          }
          onAddClassMaterial={(mat) => onAddClassMaterial?.(mat)}
          onUpdateClassMaterial={(mat) => onUpdateClassMaterial?.(mat)}
          onDeleteClassMaterial={(id) => onDeleteClassMaterial?.(id)}
          onAddClassAssignment={(asg) => onAddClassAssignment?.(asg)}
          onUpdateClassAssignment={(asg) => onUpdateClassAssignment?.(asg)}
          onDeleteClassAssignment={(id) => onDeleteClassAssignment?.(id)}
          onDeleteAssignmentSubmission={(id) => onDeleteAssignmentSubmission?.(id)}
          onAddScheduleSlot={(slot) => onAddScheduleSlot?.(slot)}
          onUpdateScheduleSlot={(slot) => onUpdateScheduleSlot?.(slot)}
          onDeleteScheduleSlot={(id) => onDeleteScheduleSlot?.(id)}
          onAddClassFeedPost={(post) => onAddClassFeedPost?.(post)}
          onUpdateClassFeedPost={(post) => onUpdateClassFeedPost?.(post)}
          onDeleteClassFeedPost={(id) => onDeleteClassFeedPost?.(id)}
          onToggleClassFeedPostReaction={onToggleClassFeedPostReaction}
          onAddExam={onAddExam}
          onUpdateExam={onUpdateExam}
          onDeleteExam={onDeleteExam}
          onDeleteSubmission={onDeleteSubmission}
          onAddQuestion={onAddQuestion}
          onUpdateQuestion={onUpdateQuestion}
          onImportQuestions={onImportQuestions}
          onRecordUploadedFiles={onRecordUploadedFiles}
          onSelectExamToStart={onSelectExamToStart}
          onOpenPrintableExam={onOpenPrintableExam}
          onViewExamResults={onViewExamResults}
          onNavigate={onNavigate}
          onViewSubmission={onViewSubmission}
          onOpenAuth={onOpenAuth}
          activeSection={activeStudentSection}
          onClearSection={onClearStudentSection}
          overviewResetNonce={studentOverviewResetNonce}
          requestedSection={requestedStudentSection}
          onSectionActivated={onStudentSectionActivated}
          activeClassId={activeTeacherClassId}
          onActiveClassChange={onActiveTeacherClassChange}
          activeClassTab={activeTeacherClassTab}
          onActiveClassTabChange={onActiveTeacherClassTabChange}
          editClassModalRequest={teacherClassEditNonce}
          shareClassModalRequest={teacherClassShareNonce}
          avatarClassModalRequest={teacherClassAvatarNonce}
          requestedScoreExam={requestedTeacherScoreExam}
          onConsumeRequestedScoreExam={onConsumeRequestedTeacherScoreExam}
        />
      ) : (
        <AdminHomeOverview
          currentUser={currentUser}
          exams={exams}
          questions={questions}
          submissions={submissions}
          allPrivateClasses={allPrivateClasses}
          classJoinRequests={classJoinRequests}
          classSchedules={classSchedules}
          classFeedPosts={classFeedPosts}
          overviewResetNonce={studentOverviewResetNonce}
          activeSection={activeStudentSection}
          requestedSection={requestedStudentSection}
          onAddPrivateClass={onAddPrivateClass}
          onUpdatePrivateClass={onUpdatePrivateClass}
          onDeletePrivateClass={onDeletePrivateClass}
          onAddClassFeedPost={onAddClassFeedPost}
          onUpdateClassFeedPost={onUpdateClassFeedPost}
          onDeleteClassFeedPost={onDeleteClassFeedPost}
          onToggleClassFeedPostReaction={onToggleClassFeedPostReaction}
          onEnterClass={(clsId) => {
            onActiveTeacherClassChange?.(clsId);
            onActiveTeacherClassTabChange?.('overview');
          }}
          onReviewJoinRequest={onReviewJoinRequest}
          onAddScheduleSlot={onAddScheduleSlot}
          onUpdateScheduleSlot={onUpdateScheduleSlot}
          onDeleteScheduleSlot={onDeleteScheduleSlot}
          onSelectExamToStart={onSelectExamToStart}
          onOpenPrintableExam={onOpenPrintableExam}
          onNavigate={onNavigate}
          onCreateExam={onCreateExam}
          onViewSubmission={onViewSubmission}
        />
      )}
    </div>
  );
}
