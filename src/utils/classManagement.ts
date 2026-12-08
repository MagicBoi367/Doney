import { derivePrivateClassCode } from '../data/studentPortalData';
import type {
  AssignmentSubmission,
  ClassAssignment,
  ClassJoinRequest,
  ClassMaterial,
  Exam,
  ExamSubmission,
  TeacherPrivateClass,
  UserAccount,
  UserRole,
} from '../types/exam';
import { localizeSubjectName } from './i18n';
import { getSubjectMeta } from './scoring2025';
import { includesNormalizedVi, normalizeVietnameseSearch } from './textSearch';

const HONORIFIC_EXTRACT_RE =
  /^(PGS\.?\s*TS\.?|GS\.?\s*TS\.?|PGS\.?|GS\.?|ThS\.?|TS\.?|CN\.?|KS\.?|Cô|Thầy)\s+(.+)$/i;

const HONORIFIC_PART_RE = /^(ths|ts|pgs|gs|cn|ks|cô|co|thầy|thay)\.?$/i;

export function getActiveAccountMap(
  accounts: readonly UserAccount[],
): Map<string, UserAccount> {
  const map = new Map<string, UserAccount>();
  for (const acc of accounts) {
    if (acc && acc.id) {
      map.set(acc.id, acc);
    }
  }
  return map;
}

export function isAdminAccountId(
  userId: string | undefined | null,
  accounts: readonly UserAccount[],
): boolean {
  if (!userId) return false;
  const acc = accounts.find((a) => a.id === userId);
  if (acc) return acc.role === 'admin';
  return /^AD\d{4}$/i.test(userId.trim());
}

export function isStaffAccountId(
  userId: string | undefined | null,
  accounts: readonly UserAccount[],
): boolean {
  if (!userId) return false;
  const acc = accounts.find((a) => a.id === userId);
  if (acc) return acc.role === 'admin' || acc.role === 'teacher';
  return /^(AD|GV)\d{4}$/i.test(userId.trim());
}

export function isSampleOrGuestStudentId(studentUserId: string | undefined | null): boolean {
  if (!studentUserId) return true;
  const id = studentUserId.trim();
  return (
    !id ||
    id === 'guest_student' ||
    id.startsWith('demo_student_') ||
    id.startsWith('sample_')
  );
}

/**
 * Keeps only classes owned by an existing (non-deleted) teacher or admin account.
 */
export function filterValidClasses(
  classes: readonly TeacherPrivateClass[],
  accounts: readonly UserAccount[],
): TeacherPrivateClass[] {
  if (accounts.length === 0) return [];
  const accountMap = getActiveAccountMap(accounts);
  return classes.filter((cls) => {
    if (!cls || !cls.id || !cls.ownerTeacherId) return false;
    const owner = accountMap.get(cls.ownerTeacherId);
    if (!owner) return false;
    return owner.role === 'teacher' || owner.role === 'admin';
  });
}

/**
 * Keeps only real, active student join/member records:
 * - Excludes deleted student accounts
 * - Excludes admin and teacher accounts (admin must NEVER appear in member lists/counts)
 * - Excludes guest / demo sample records
 * - Optionally restricts to valid existing class IDs
 */
export function filterValidStudentJoinRequests(
  requests: readonly ClassJoinRequest[],
  accounts: readonly UserAccount[],
  validClassIds?: ReadonlySet<string>,
): ClassJoinRequest[] {
  if (accounts.length === 0) return [];
  const accountMap = getActiveAccountMap(accounts);
  return requests.filter((req) => {
    if (!req || !req.id || !req.classId) return false;
    if (validClassIds && !validClassIds.has(req.classId)) return false;
    if (isSampleOrGuestStudentId(req.studentUserId)) return false;
    const acc = accountMap.get(req.studentUserId);
    if (!acc) return false;
    return acc.role === 'student';
  });
}

/**
 * Excludes any submission authored by an admin so admins never show up in
 * class score tables, leaderboards, or Excel exports.
 */
export function filterNonAdminExamSubmissions(
  submissions: readonly ExamSubmission[],
  accounts: readonly UserAccount[],
): ExamSubmission[] {
  return submissions.filter((sub) => {
    if (sub.submittedByRole === 'admin') return false;
    if (isAdminAccountId(sub.submittedByUserId, accounts)) return false;
    return true;
  });
}

export function filterNonAdminAssignmentSubmissions(
  submissions: readonly AssignmentSubmission[],
  accounts: readonly UserAccount[],
): AssignmentSubmission[] {
  return submissions.filter((sub) => {
    if (isSampleOrGuestStudentId(sub.studentUserId)) return false;
    if (isStaffAccountId(sub.studentUserId, accounts)) return false;
    if (accounts.length > 0 && !accounts.some((a) => a.id === sub.studentUserId)) {
      return false;
    }
    return true;
  });
}

/**
 * RBAC check for viewing a class in portal management:
 * - Admin can view/manage all classes
 * - Teacher can only view/manage their own classes
 */
export function canActorViewClass(
  actor: Pick<UserAccount, 'id' | 'role'> | null | undefined,
  targetClass: Pick<TeacherPrivateClass, 'ownerTeacherId'> | null | undefined,
): boolean {
  if (!actor || !targetClass) return false;
  if (actor.role === 'admin') return true;
  if (actor.role === 'teacher') {
    return Boolean(targetClass.ownerTeacherId && targetClass.ownerTeacherId === actor.id);
  }
  return false;
}

/**
 * RBAC check for creating, editing, deleting, approving members,
 * or modifying content/assignments/schedules/announcements inside a class:
 * - Admin has full teacher-owner powers for any class
 * - Teacher only has powers for classes they own
 */
export function canActorManageClass(
  actor: Pick<UserAccount, 'id' | 'role'> | null | undefined,
  targetClass: Pick<TeacherPrivateClass, 'ownerTeacherId'> | null | undefined,
): boolean {
  if (!actor || !targetClass) return false;
  if (actor.role === 'admin') return true;
  if (actor.role === 'teacher') {
    return Boolean(targetClass.ownerTeacherId && targetClass.ownerTeacherId === actor.id);
  }
  return false;
}

export function canActorCreateClass(
  actor: Pick<UserAccount, 'id' | 'role'> | null | undefined,
  ownerTeacherId: string,
  _ownedClassesCount?: number,
): boolean {
  if (!actor) return false;
  if (actor.role === 'admin') return true;
  if (actor.role === 'teacher') {
    return ownerTeacherId === actor.id;
  }
  return false;
}

export function getTeacherDisplayMeta(fullName: string, role: UserRole): {
  fullName: string;
  honorific: string | null;
  initials: string;
  roleTitleVi: string;
  roleTitleEn: string;
} {
  const cleanName = fullName.trim();
  const honorificMatch = cleanName.match(HONORIFIC_EXTRACT_RE);
  const honorific = honorificMatch ? honorificMatch[1].trim() : null;

  const withoutParens = cleanName.replace(/\([^)]*\)/g, ' ');
  const rawParts = withoutParens
    .trim()
    .split(/\s+/)
    .map((p) => p.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(Boolean);
  const cleanedParts = rawParts.filter((p) => !HONORIFIC_PART_RE.test(p));
  const parts = cleanedParts.length > 0 ? cleanedParts : rawParts;

  let initials = 'GV';
  if (parts.length === 1) {
    initials = parts[0].slice(0, 2).toUpperCase();
  } else if (parts.length > 1) {
    initials = `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
  }

  return {
    fullName: cleanName,
    honorific,
    initials,
    roleTitleVi:
      role === 'admin'
        ? 'Quản trị viên'
        : honorific
          ? `${honorific} · Giáo viên phụ trách`
          : 'Giáo viên phụ trách',
    roleTitleEn:
      role === 'admin'
        ? 'Administrator'
        : honorific
          ? `${honorific} · Instructor`
          : 'Instructor',
  };
}

export interface TeacherClassCardItem {
  classItem: TeacherPrivateClass;
  classCode: string;
  subjectName: string;
  studentCount: number;
  pendingCount: number;
  examCount: number;
  materialCount: number;
  assignmentCount: number;
  isMatched: boolean;
}

export interface TeacherClassGroup {
  teacher: UserAccount;
  classes: TeacherClassCardItem[];
  totalClasses: number;
  totalStudents: number;
  totalPending: number;
  totalExams: number;
  matchedByClassOrCode: boolean;
}

export interface BuildTeacherClassGroupsInput {
  classes: readonly TeacherPrivateClass[];
  accounts: readonly UserAccount[];
  joinRequests: readonly ClassJoinRequest[];
  exams: readonly Exam[];
  materials?: readonly ClassMaterial[];
  assignments?: readonly ClassAssignment[];
  searchQuery: string;
  gradeFilter: string;
  subjectFilter: string;
  language: 'vi' | 'en';
}

export function buildTeacherClassGroups(input: BuildTeacherClassGroupsInput): {
  groups: TeacherClassGroup[];
  totalTeachers: number;
  totalClasses: number;
  totalStudents: number;
  totalPending: number;
  matchedTeacherIdsToAutoExpand: string[];
} {
  const {
    classes,
    accounts,
    joinRequests,
    exams,
    materials = [],
    assignments = [],
    searchQuery,
    gradeFilter,
    subjectFilter,
    language,
  } = input;

  const accountMap = getActiveAccountMap(accounts);
  const validClasses = filterValidClasses(classes, accounts);
  const validClassIds = new Set(validClasses.map((c) => c.id));
  const validRequests = filterValidStudentJoinRequests(
    joinRequests,
    accounts,
    validClassIds,
  );

  const approvedByClass = new Map<string, number>();
  const pendingByClass = new Map<string, number>();
  for (const req of validRequests) {
    if (req.status === 'approved') {
      approvedByClass.set(req.classId, (approvedByClass.get(req.classId) ?? 0) + 1);
    } else if (req.status === 'pending') {
      pendingByClass.set(req.classId, (pendingByClass.get(req.classId) ?? 0) + 1);
    }
  }

  const examsByClass = new Map<string, number>();
  for (const ex of exams) {
    if (ex.privateClassId && validClassIds.has(ex.privateClassId)) {
      examsByClass.set(ex.privateClassId, (examsByClass.get(ex.privateClassId) ?? 0) + 1);
    }
  }

  const materialsByClass = new Map<string, number>();
  for (const mat of materials) {
    if (mat.classId && validClassIds.has(mat.classId)) {
      materialsByClass.set(mat.classId, (materialsByClass.get(mat.classId) ?? 0) + 1);
    }
  }

  const assignmentsByClass = new Map<string, number>();
  for (const asg of assignments) {
    if (asg.classId && validClassIds.has(asg.classId)) {
      assignmentsByClass.set(asg.classId, (assignmentsByClass.get(asg.classId) ?? 0) + 1);
    }
  }

  const normQuery = normalizeVietnameseSearch(searchQuery);
  const hasQuery = normQuery.length > 0;

  const groupedMap = new Map<string, TeacherClassGroup>();

  for (const cls of validClasses) {
    if (gradeFilter !== 'all' && String(cls.grade) !== gradeFilter) {
      continue;
    }
    const subjId = cls.subject ?? 'toan';
    if (subjectFilter !== 'all' && subjId !== subjectFilter) {
      continue;
    }

    const teacher = accountMap.get(cls.ownerTeacherId);
    if (!teacher) continue;

    const classCode = derivePrivateClassCode(cls);
    const subjMeta = getSubjectMeta(subjId);
    const subjectName = localizeSubjectName(subjId, subjMeta.name, language);

    const teacherMatches =
      !hasQuery ||
      includesNormalizedVi(teacher.fullName, normQuery) ||
      includesNormalizedVi(teacher.id, normQuery);

    const classMatches =
      hasQuery &&
      (includesNormalizedVi(cls.name, normQuery) ||
        includesNormalizedVi(classCode, normQuery) ||
        includesNormalizedVi(subjectName, normQuery) ||
        includesNormalizedVi(subjMeta.name, normQuery));

    if (hasQuery && !teacherMatches && !classMatches) {
      continue;
    }

    const item: TeacherClassCardItem = {
      classItem: cls,
      classCode,
      subjectName,
      studentCount: approvedByClass.get(cls.id) ?? 0,
      pendingCount: pendingByClass.get(cls.id) ?? 0,
      examCount: examsByClass.get(cls.id) ?? 0,
      materialCount: materialsByClass.get(cls.id) ?? 0,
      assignmentCount: assignmentsByClass.get(cls.id) ?? 0,
      isMatched: Boolean(classMatches),
    };

    const existingGroup = groupedMap.get(teacher.id);
    if (existingGroup) {
      existingGroup.classes.push(item);
      existingGroup.totalClasses += 1;
      existingGroup.totalStudents += item.studentCount;
      existingGroup.totalPending += item.pendingCount;
      existingGroup.totalExams += item.examCount;
      if (item.isMatched) {
        existingGroup.matchedByClassOrCode = true;
      }
    } else {
      groupedMap.set(teacher.id, {
        teacher,
        classes: [item],
        totalClasses: 1,
        totalStudents: item.studentCount,
        totalPending: item.pendingCount,
        totalExams: item.examCount,
        matchedByClassOrCode: item.isMatched,
      });
    }
  }

  const groups = Array.from(groupedMap.values())
    .filter((g) => g.classes.length > 0)
    .map((g) => ({
      ...g,
      classes: [...g.classes].sort((a, b) => {
        if (a.isMatched !== b.isMatched) return a.isMatched ? -1 : 1;
        return (
          (Date.parse(b.classItem.createdAt) || 0) -
          (Date.parse(a.classItem.createdAt) || 0)
        );
      }),
    }))
    .sort((a, b) => {
      if (b.totalClasses !== a.totalClasses) return b.totalClasses - a.totalClasses;
      return a.teacher.fullName.localeCompare(b.teacher.fullName, 'vi');
    });

  const matchedTeacherIdsToAutoExpand = groups
    .filter((g) => g.matchedByClassOrCode)
    .map((g) => g.teacher.id);

  let totalClasses = 0;
  let totalStudents = 0;
  let totalPending = 0;
  for (const g of groups) {
    totalClasses += g.totalClasses;
    totalStudents += g.totalStudents;
    totalPending += g.totalPending;
  }

  return {
    groups,
    totalTeachers: groups.length,
    totalClasses,
    totalStudents,
    totalPending,
    matchedTeacherIdsToAutoExpand,
  };
}
