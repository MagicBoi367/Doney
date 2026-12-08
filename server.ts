import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';

import {
  APP_ROOT,
  closePool,
  initDatabase,
  isMysqlConnected,
  XAMPP_MYSQL_ERROR_MESSAGE,
} from './db';
import {
  loadFullSnapshotFromMysql,
  patchUserStateInMysql,
  removeSliceItemInMysql,
  saveFullSnapshotToMysql,
  saveSliceToMysql,
  UPLOADS_ROOT,
  upsertSliceItemInMysql,
} from './mysqlStore';

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(APP_ROOT, '.data');
const STORE_FILE = path.join(DATA_DIR, 'realtime-store.json');
const SERVER_EPOCH = `ep_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

let mysqlWriteChain: Promise<void> = Promise.resolve();

function enqueueMysqlWrite(task: () => Promise<void>): Promise<void> {
  const next = mysqlWriteChain.then(task);
  mysqlWriteChain = next.catch(() => undefined);
  return next;
}

async function refreshStoreStateFromMysql(): Promise<void> {
  if (!isMysqlConnected()) return;
  await mysqlWriteChain;
  const mysqlSnap = await loadFullSnapshotFromMysql();
  storeState.initialized = mysqlSnap.initialized;
  storeState.version = mysqlSnap.version;
  storeState.deletedAccountIds = mysqlSnap.deletedAccountIds;
  storeState.data = mysqlSnap.data;
}

const SLICE_SYNC_ORDER = [
  'accounts',
  'customSubjects',
  'systemConfig',
  'privateClasses',
  'classJoinRequests',
  'classMaterials',
  'classAssignments',
  'assignmentSubmissions',
  'classSchedules',
  'classFeedPosts',
  'questions',
  'questionBankFiles',
  'exams',
  'submissions',
  'teacherAlerts',
  'systemLogs',
  'supportChats',
  'userStates',
];

const VALID_SLICES = new Set([
  'questions',
  'questionBankFiles',
  'exams',
  'submissions',
  'privateClasses',
  'classJoinRequests',
  'classMaterials',
  'classAssignments',
  'assignmentSubmissions',
  'classSchedules',
  'classFeedPosts',
  'systemConfig',
  'accounts',
  'customSubjects',
  'teacherAlerts',
  'systemLogs',
  'supportChats',
  'userStates',
]);

interface StoreFileShape {
  initialized: boolean;
  version: number;
  deletedAccountIds?: string[];
  data: Record<string, unknown>;
}

const storeState: StoreFileShape = {
  initialized: false,
  version: 0,
  deletedAccountIds: [],
  data: {},
};

function loadStoreFromDisk(): void {
  try {
    if (!fs.existsSync(STORE_FILE)) return;
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<StoreFileShape>;
    if (
      parsed &&
      typeof parsed === 'object' &&
      parsed.initialized &&
      parsed.data &&
      typeof parsed.data === 'object'
    ) {
      storeState.initialized = true;
      storeState.version = typeof parsed.version === 'number' ? parsed.version : 1;
      storeState.deletedAccountIds = Array.isArray(parsed.deletedAccountIds)
        ? parsed.deletedAccountIds.filter((id): id is string => typeof id === 'string')
        : [];
      for (const [k, v] of Object.entries(parsed.data)) {
        if (VALID_SLICES.has(k)) {
          storeState.data[k] = v;
        }
      }
    }
  } catch (err) {
    console.error('[realtime] Failed to load store from disk:', err);
  }
}

let flushTimer: NodeJS.Timeout | null = null;

function flushStoreSync(): void {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${STORE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(storeState), 'utf8');
    fs.renameSync(tmpFile, STORE_FILE);
  } catch (err) {
    console.error('[realtime] Failed to flush store to disk:', err);
  }
}

function scheduleFlush(mysqlTask?: () => Promise<void>): Promise<void> {
  if (isMysqlConnected() && mysqlTask) {
    return enqueueMysqlWrite(mysqlTask);
  }
  if (flushTimer) return Promise.resolve();
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushStoreSync();
  }, 120);
  return Promise.resolve();
}

interface IncomingMutation {
  type?: string;
  slice?: string;
  value?: unknown;
  patches?: Record<string, unknown>;
  item?: { id?: string } & Record<string, unknown>;
  prepend?: boolean;
  id?: string;
  alert?: { id?: string } & Record<string, unknown>;
  entry?: { id?: string } & Record<string, unknown>;
  threadId?: string;
  userId?: string;
  userName?: string;
  userEmail?: string;
  userRole?: string;
  message?: {
    id?: string;
    threadId?: string;
    senderId?: string;
    senderName?: string;
    senderRole?: string;
    text?: string;
    attachments?: Array<{
      name?: string;
      mimeType?: string;
      size?: number;
      dataUrl?: string;
    }>;
    createdAt?: string;
  };
  viewerRole?: string;
  status?: 'open' | 'resolved';
  data?: Record<string, unknown>;
  clientId?: string;
  actorId?: string;
  stateKey?: string;
}

interface ServerAccountRecord {
  id: string;
  role: string;
  email?: string;
  fullName?: string;
  enrolledClassIds?: string[];
  [key: string]: unknown;
}

interface ServerQuestionBankFileRecord {
  id: string;
  uploaderId: string;
  uploaderRole?: string;
  fileName: string;
  uploadedAt?: string;
  [key: string]: unknown;
}

function getValidServerStaffAccounts(): Map<string, ServerAccountRecord> {
  const map = new Map<string, ServerAccountRecord>();
  const rawAccounts = storeState.data.accounts;
  if (!Array.isArray(rawAccounts)) return map;
  for (const entry of rawAccounts) {
    if (!entry || typeof entry !== 'object') continue;
    const acc = entry as Partial<ServerAccountRecord>;
    if (
      typeof acc.id === 'string' &&
      acc.id &&
      (acc.role === 'admin' || acc.role === 'teacher')
    ) {
      map.set(acc.id, {
        id: acc.id,
        role: acc.role,
        fullName: acc.fullName,
      });
    }
  }
  return map;
}

function sanitizeQuestionBankFilesList(rawFiles: unknown): ServerQuestionBankFileRecord[] {
  if (!Array.isArray(rawFiles)) return [];
  const hasAccounts = Array.isArray(storeState.data.accounts);
  const validStaff = getValidServerStaffAccounts();

  return rawFiles.filter((item): item is ServerQuestionBankFileRecord => {
    if (!item || typeof item !== 'object') return false;
    const rec = item as Partial<ServerQuestionBankFileRecord>;
    if (
      typeof rec.id !== 'string' ||
      !rec.id ||
      typeof rec.uploaderId !== 'string' ||
      !rec.uploaderId ||
      typeof rec.fileName !== 'string' ||
      !rec.fileName
    ) {
      return false;
    }
    if (rec.uploaderRole === 'student') return false;
    if (hasAccounts && !validStaff.has(rec.uploaderId)) return false;
    return true;
  });
}

function getServerActorById(actorId: string | undefined): ServerAccountRecord | null {
  if (!actorId) return null;
  const rawAccounts = storeState.data.accounts;
  if (!Array.isArray(rawAccounts)) return null;
  const found = rawAccounts.find(
    (a): a is ServerAccountRecord =>
      Boolean(a) &&
      typeof a === 'object' &&
      typeof (a as ServerAccountRecord).id === 'string' &&
      (a as ServerAccountRecord).id === actorId,
  );
  return found ?? null;
}

function filterQuestionBankFilesForActor(
  actorId: string | undefined,
): { allowed: boolean; files: ServerQuestionBankFileRecord[] } {
  const actor = getServerActorById(actorId);
  if (!actor || actor.role === 'student') {
    return { allowed: false, files: [] };
  }
  const cleanFiles = sanitizeQuestionBankFilesList(storeState.data.questionBankFiles);
  const scoped =
    actor.role === 'admin'
      ? cleanFiles
      : cleanFiles.filter((f) => f.uploaderId === actor.id);
  scoped.sort(
    (a, b) =>
      (Date.parse(String(b.uploadedAt ?? '')) || 0) -
      (Date.parse(String(a.uploadedAt ?? '')) || 0),
  );
  return { allowed: true, files: scoped };
}

interface ServerPrivateClassRecord {
  id: string;
  ownerTeacherId?: string;
  name?: string;
  [key: string]: unknown;
}

interface ServerClassJoinRequestRecord {
  id: string;
  classId: string;
  studentUserId: string;
  status?: string;
  [key: string]: unknown;
}

const CLASS_CONTENT_SLICES = new Set([
  'classMaterials',
  'classAssignments',
  'classSchedules',
  'classFeedPosts',
]);

function isSampleOrGuestStudentIdServer(studentUserId: unknown): boolean {
  if (typeof studentUserId !== 'string') return true;
  const id = studentUserId.trim();
  return (
    !id ||
    id === 'guest_student' ||
    id.startsWith('demo_student_') ||
    id.startsWith('sample_')
  );
}

function sanitizePrivateClassesList(rawClasses: unknown): ServerPrivateClassRecord[] {
  if (!Array.isArray(rawClasses)) return [];
  const hasAccounts = Array.isArray(storeState.data.accounts);
  const validStaff = getValidServerStaffAccounts();

  return rawClasses.filter((item): item is ServerPrivateClassRecord => {
    if (!item || typeof item !== 'object') return false;
    const cls = item as Partial<ServerPrivateClassRecord>;
    if (typeof cls.id !== 'string' || !cls.id) return false;
    if (typeof cls.ownerTeacherId !== 'string' || !cls.ownerTeacherId) return false;
    if (hasAccounts && !validStaff.has(cls.ownerTeacherId)) return false;
    return true;
  });
}

function sanitizeClassJoinRequestsList(
  rawRequests: unknown,
  classesOverride?: ServerPrivateClassRecord[],
): ServerClassJoinRequestRecord[] {
  if (!Array.isArray(rawRequests)) return [];
  const rawAccounts = storeState.data.accounts;
  const hasAccounts = Array.isArray(rawAccounts);
  const studentAccountIds = new Set<string>();
  const staffAccountIds = new Set<string>();
  if (hasAccounts) {
    for (const entry of rawAccounts) {
      if (!entry || typeof entry !== 'object') continue;
      const acc = entry as Partial<ServerAccountRecord>;
      if (typeof acc.id !== 'string' || !acc.id) continue;
      if (acc.role === 'student') {
        studentAccountIds.add(acc.id);
      } else if (acc.role === 'admin' || acc.role === 'teacher') {
        staffAccountIds.add(acc.id);
      }
    }
  }

  const validClasses = classesOverride ?? sanitizePrivateClassesList(storeState.data.privateClasses);
  const validClassIds = new Set(validClasses.map((c) => c.id));
  const hasClasses = Array.isArray(classesOverride ?? storeState.data.privateClasses);

  return rawRequests.filter((item): item is ServerClassJoinRequestRecord => {
    if (!item || typeof item !== 'object') return false;
    const req = item as Partial<ServerClassJoinRequestRecord>;
    if (
      typeof req.id !== 'string' ||
      !req.id ||
      typeof req.classId !== 'string' ||
      !req.classId ||
      typeof req.studentUserId !== 'string' ||
      !req.studentUserId
    ) {
      return false;
    }
    if (isSampleOrGuestStudentIdServer(req.studentUserId)) return false;
    if (staffAccountIds.has(req.studentUserId) || /^(AD|GV)\d{4}$/i.test(req.studentUserId)) {
      return false;
    }
    if (hasAccounts && !studentAccountIds.has(req.studentUserId)) return false;
    if (hasClasses && !validClassIds.has(req.classId)) return false;
    return true;
  });
}

function canActorManageClassServer(
  actor: ServerAccountRecord | null,
  targetClass: ServerPrivateClassRecord | undefined | null,
): boolean {
  if (!actor || !targetClass) return false;
  if (actor.role === 'admin') return true;
  if (actor.role === 'teacher') {
    return Boolean(targetClass.ownerTeacherId && targetClass.ownerTeacherId === actor.id);
  }
  return false;
}

function getServerClassById(classId: string | undefined): ServerPrivateClassRecord | null {
  if (!classId || !Array.isArray(storeState.data.privateClasses)) return null;
  const found = (storeState.data.privateClasses as ServerPrivateClassRecord[]).find(
    (c) => c && c.id === classId,
  );
  return found ?? null;
}

function filterClassesForActor(actorId: string | undefined): {
  allowed: boolean;
  classes: ServerPrivateClassRecord[];
  joinRequests: ServerClassJoinRequestRecord[];
} {
  const actor = getServerActorById(actorId);
  if (!actor || actor.role === 'student') {
    return { allowed: false, classes: [], joinRequests: [] };
  }
  const cleanClasses = sanitizePrivateClassesList(storeState.data.privateClasses);
  const scopedClasses =
    actor.role === 'admin'
      ? cleanClasses
      : cleanClasses.filter((c) => c.ownerTeacherId === actor.id);
  const scopedIds = new Set(scopedClasses.map((c) => c.id));
  const cleanRequests = sanitizeClassJoinRequestsList(
    storeState.data.classJoinRequests,
    cleanClasses,
  ).filter((r) => scopedIds.has(r.classId));
  return { allowed: true, classes: scopedClasses, joinRequests: cleanRequests };
}

function mergeServerAccounts(
  existingRaw: unknown,
  incomingRaw: unknown,
  opts?: { respectDeletedIds?: boolean; preferIncomingFields?: boolean },
): {
  merged: ServerAccountRecord[];
  addedCount: number;
  updatedCount: number;
} {
  const existing = Array.isArray(existingRaw)
    ? (existingRaw as ServerAccountRecord[]).filter(
        (a) => Boolean(a) && typeof a === 'object' && typeof a.id === 'string' && Boolean(a.id),
      )
    : [];
  const incoming = Array.isArray(incomingRaw)
    ? (incomingRaw as ServerAccountRecord[]).filter(
        (a) => Boolean(a) && typeof a === 'object' && typeof a.id === 'string' && Boolean(a.id),
      )
    : [];

  const deletedSet = new Set(
    opts?.respectDeletedIds ? storeState.deletedAccountIds ?? [] : [],
  );
  const result = existing.map((a) => ({ ...a }));
  let addedCount = 0;
  let updatedCount = 0;

  for (const inc of incoming) {
    if (deletedSet.has(inc.id)) continue;
    const incEmail = typeof inc.email === 'string' ? inc.email.trim().toLowerCase() : '';
    const idx = result.findIndex(
      (cur) =>
        cur.id === inc.id ||
        (incEmail && typeof cur.email === 'string' && cur.email.trim().toLowerCase() === incEmail),
    );
    if (idx === -1) {
      result.unshift({ ...inc });
      addedCount += 1;
    } else if (opts?.preferIncomingFields) {
      const cur = result[idx];
      const mergedEnrolled = Array.from(
        new Set([
          ...(Array.isArray(cur.enrolledClassIds) ? cur.enrolledClassIds : []),
          ...(Array.isArray(inc.enrolledClassIds) ? inc.enrolledClassIds : []),
        ].filter((id): id is string => typeof id === 'string' && Boolean(id))),
      );
      result[idx] = {
        ...cur,
        ...inc,
        id: cur.id,
        ...(mergedEnrolled.length > 0 ? { enrolledClassIds: mergedEnrolled } : {}),
      };
      updatedCount += 1;
    } else {
      const cur = result[idx];
      const curEnrolled = Array.isArray(cur.enrolledClassIds) ? cur.enrolledClassIds : [];
      const incEnrolled = Array.isArray(inc.enrolledClassIds) ? inc.enrolledClassIds : [];
      const mergedEnrolled = Array.from(new Set([...curEnrolled, ...incEnrolled]));
      if (mergedEnrolled.length > curEnrolled.length) {
        result[idx] = {
          ...cur,
          enrolledClassIds: mergedEnrolled,
        };
        updatedCount += 1;
      }
    }
  }

  return { merged: result, addedCount, updatedCount };
}

function mergeByIdArrays(existingRaw: unknown, incomingRaw: unknown): unknown[] {
  const existing = Array.isArray(existingRaw) ? [...existingRaw] : [];
  const incoming = Array.isArray(incomingRaw) ? incomingRaw : [];
  const seen = new Set<string>();
  for (const item of existing) {
    if (item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string') {
      seen.add((item as { id: string }).id);
    }
  }
  const merged = [...existing];
  for (const item of incoming) {
    if (!item || typeof item !== 'object') continue;
    const id = (item as { id?: unknown }).id;
    if (typeof id === 'string' && id) {
      if (!seen.has(id)) {
        seen.add(id);
        merged.push(item);
      }
    }
  }
  return merged;
}

function applyMutation(msg: IncomingMutation): {
  ok: boolean;
  broadcastPayload?: Record<string, unknown>;
  persistPromise?: Promise<void>;
} {
  const now = Date.now();
  const sourceClientId = typeof msg.clientId === 'string' ? msg.clientId : '';

  switch (msg.type) {
    case 'seed:init': {
      if (storeState.initialized || !msg.data || typeof msg.data !== 'object') {
        return { ok: true };
      }
      for (const [k, v] of Object.entries(msg.data)) {
        if (VALID_SLICES.has(k) && v !== undefined) {
          storeState.data[k] = v;
        }
      }
      storeState.initialized = true;
      storeState.version += 1;
      const persistPromise = scheduleFlush(() =>
        saveFullSnapshotToMysql(
          {
            initialized: storeState.initialized,
            version: storeState.version,
            deletedAccountIds: storeState.deletedAccountIds ?? [],
            data: storeState.data,
          },
          { replace: false },
        ).then(() => undefined),
      );
      return {
        ok: true,
        persistPromise,
        broadcastPayload: {
          type: 'snapshot',
          reason: 'seed',
          initialized: true,
          version: storeState.version,
          serverEpoch: SERVER_EPOCH,
          serverTime: now,
          deletedAccountIds: storeState.deletedAccountIds ?? [],
          data: storeState.data,
          sourceClientId,
        },
      };
    }

    case 'reset:all': {
      if (!msg.data || typeof msg.data !== 'object') {
        return { ok: false };
      }
      const nextData: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(msg.data)) {
        if (VALID_SLICES.has(k) && v !== undefined) {
          nextData[k] = v;
        }
      }
      storeState.data = nextData;
      storeState.deletedAccountIds = [];
      storeState.initialized = true;
      storeState.version += 1;
      const persistPromise = scheduleFlush(() =>
        saveFullSnapshotToMysql(
          {
            initialized: storeState.initialized,
            version: storeState.version,
            deletedAccountIds: storeState.deletedAccountIds ?? [],
            data: storeState.data,
          },
          { replace: true },
        ).then(() => undefined),
      );
      return {
        ok: true,
        persistPromise,
        broadcastPayload: {
          type: 'snapshot',
          reason: 'reset',
          initialized: true,
          version: storeState.version,
          serverEpoch: SERVER_EPOCH,
          serverTime: now,
          deletedAccountIds: [],
          data: storeState.data,
          sourceClientId,
        },
      };
    }

    case 'slice:set': {
      if (!msg.slice || !VALID_SLICES.has(msg.slice)) {
        return { ok: false };
      }
      if (msg.slice === 'privateClasses' && typeof msg.actorId === 'string') {
        const actor = getServerActorById(msg.actorId);
        if (!actor || actor.role === 'student') {
          return { ok: false };
        }
      }
      const nextValue =
        msg.slice === 'questionBankFiles'
          ? sanitizeQuestionBankFilesList(msg.value)
          : msg.slice === 'privateClasses'
            ? sanitizePrivateClassesList(msg.value)
            : msg.slice === 'classJoinRequests'
              ? sanitizeClassJoinRequestsList(msg.value)
              : msg.value;
      storeState.data[msg.slice] = nextValue;
      storeState.initialized = true;
      storeState.version += 1;
      const targetSlice = msg.slice;
      const persistPromise = scheduleFlush(() =>
        saveSliceToMysql(
          targetSlice,
          nextValue,
          storeState.initialized,
          storeState.version,
          storeState.deletedAccountIds ?? [],
        ),
      );
      return {
        ok: true,
        persistPromise,
        broadcastPayload: {
          type: 'slice:updated',
          slice: msg.slice,
          value: nextValue,
          version: storeState.version,
          serverTime: now,
          sourceClientId,
        },
      };
    }

    case 'batch:set': {
      if (!msg.patches || typeof msg.patches !== 'object') {
        return { ok: false };
      }
      const nextClassesOverride = Array.isArray(msg.patches.privateClasses)
        ? sanitizePrivateClassesList(msg.patches.privateClasses)
        : undefined;
      const cleanPatches: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(msg.patches)) {
        if (VALID_SLICES.has(k) && v !== undefined) {
          const sanitizedVal =
            k === 'questionBankFiles'
              ? sanitizeQuestionBankFilesList(v)
              : k === 'privateClasses'
                ? nextClassesOverride ?? sanitizePrivateClassesList(v)
                : k === 'classJoinRequests'
                  ? sanitizeClassJoinRequestsList(v, nextClassesOverride)
                  : v;
          storeState.data[k] = sanitizedVal;
          cleanPatches[k] = sanitizedVal;
        }
      }
      if (Object.keys(cleanPatches).length === 0) {
        return { ok: true };
      }
      storeState.initialized = true;
      storeState.version += 1;
      const persistPromise = scheduleFlush(async () => {
        for (const sliceName of SLICE_SYNC_ORDER) {
          if (sliceName in cleanPatches) {
            await saveSliceToMysql(
              sliceName,
              cleanPatches[sliceName],
              storeState.initialized,
              storeState.version,
              storeState.deletedAccountIds ?? [],
            );
          }
        }
      });
      return {
        ok: true,
        persistPromise,
        broadcastPayload: {
          type: 'batch:updated',
          patches: cleanPatches,
          version: storeState.version,
          serverTime: now,
          sourceClientId,
        },
      };
    }

    case 'item:upsert': {
      if (
        !msg.slice ||
        !VALID_SLICES.has(msg.slice) ||
        !msg.item ||
        typeof msg.item !== 'object' ||
        typeof msg.item.id !== 'string'
      ) {
        return { ok: false };
      }

      if (msg.slice === 'classJoinRequests') {
        const reqItem = msg.item as unknown as Partial<ServerClassJoinRequestRecord>;
        if (
          isSampleOrGuestStudentIdServer(reqItem.studentUserId) ||
          (typeof reqItem.studentUserId === 'string' && /^(AD|GV)\d{4}$/i.test(reqItem.studentUserId))
        ) {
          return { ok: false };
        }
        const stuAcc = getServerActorById(
          typeof reqItem.studentUserId === 'string' ? reqItem.studentUserId : undefined,
        );
        if (stuAcc && stuAcc.role !== 'student') {
          return { ok: false };
        }
        if (typeof msg.actorId === 'string') {
          const actor = getServerActorById(msg.actorId);
          if (!actor) return { ok: false };
          if (actor.role === 'student') {
            if (reqItem.studentUserId !== actor.id) return { ok: false };
          } else {
            const cls = getServerClassById(reqItem.classId);
            if (!canActorManageClassServer(actor, cls)) return { ok: false };
          }
        }
      } else if (msg.slice === 'privateClasses' && typeof msg.actorId === 'string') {
        const actor = getServerActorById(msg.actorId);
        if (!actor || actor.role === 'student') return { ok: false };
        const existingCls = getServerClassById(msg.item.id);
        const incomingCls = msg.item as unknown as ServerPrivateClassRecord;
        if (existingCls) {
          if (!canActorManageClassServer(actor, existingCls)) return { ok: false };
        } else if (actor.role !== 'admin' && incomingCls.ownerTeacherId !== actor.id) {
          return { ok: false };
        }
      } else if (CLASS_CONTENT_SLICES.has(msg.slice) && typeof msg.actorId === 'string') {
        const actor = getServerActorById(msg.actorId);
        const classId =
          typeof (msg.item as { classId?: unknown }).classId === 'string'
            ? ((msg.item as { classId: string }).classId)
            : undefined;
        const targetClass = getServerClassById(classId);
        if (targetClass && !canActorManageClassServer(actor, targetClass)) {
          return { ok: false };
        }
      }

      const current = Array.isArray(storeState.data[msg.slice])
        ? ([...(storeState.data[msg.slice] as Array<{ id?: string; email?: string; enrolledClassIds?: string[] }>)] as Array<{
            id?: string;
            email?: string;
            enrolledClassIds?: string[];
          }>)
        : [];
      const incomingEmail =
        msg.slice === 'accounts' && typeof (msg.item as { email?: unknown }).email === 'string'
          ? (msg.item as { email: string }).email.trim().toLowerCase()
          : '';
      const idx = current.findIndex(
        (entry) =>
          entry &&
          (entry.id === msg.item?.id ||
            (incomingEmail &&
              typeof entry.email === 'string' &&
              entry.email.trim().toLowerCase() === incomingEmail)),
      );
      if (msg.slice === 'accounts' && typeof msg.item.id === 'string') {
        storeState.deletedAccountIds = (storeState.deletedAccountIds ?? []).filter(
          (id) => id !== msg.item?.id,
        );
      }
      let storedItem = msg.item;
      if (idx >= 0) {
        if (msg.slice === 'accounts') {
          const prev = current[idx];
          storedItem = {
            ...prev,
            ...msg.item,
            id: typeof prev.id === 'string' && prev.id ? prev.id : msg.item.id,
          };
        }
        current[idx] = storedItem;
      } else if (msg.prepend !== false) {
        current.unshift(storedItem);
      } else {
        current.push(storedItem);
      }
      storeState.data[msg.slice] =
        msg.slice === 'classJoinRequests'
          ? sanitizeClassJoinRequestsList(current)
          : current;
      storeState.initialized = true;
      storeState.version += 1;
      const upsertSlice = msg.slice;
      const persistPromise = scheduleFlush(() =>
        upsertSliceItemInMysql(
          upsertSlice,
          storedItem,
          storeState.initialized,
          storeState.version,
        ),
      );
      return {
        ok: true,
        persistPromise,
        broadcastPayload: {
          type: 'item:upserted',
          slice: msg.slice,
          item: storedItem,
          prepend: msg.prepend !== false,
          version: storeState.version,
          serverTime: now,
          sourceClientId,
        },
      };
    }

    case 'item:remove': {
      if (!msg.slice || !VALID_SLICES.has(msg.slice) || typeof msg.id !== 'string') {
        return { ok: false };
      }
      const current = Array.isArray(storeState.data[msg.slice])
        ? (storeState.data[msg.slice] as Array<{
            id?: string;
            uploaderId?: string;
            classId?: string;
            ownerTeacherId?: string;
            studentUserId?: string;
          }>)
        : [];
      if (msg.slice === 'questionBankFiles' && typeof msg.actorId === 'string') {
        const actor = getServerActorById(msg.actorId);
        const target = current.find((entry) => entry?.id === msg.id);
        if (!actor || actor.role === 'student') {
          return { ok: false };
        }
        if (target && actor.role !== 'admin' && target.uploaderId !== actor.id) {
          return { ok: false };
        }
      } else if (msg.slice === 'privateClasses' && typeof msg.actorId === 'string') {
        const actor = getServerActorById(msg.actorId);
        const target = current.find((entry) => entry?.id === msg.id);
        if (target && !canActorManageClassServer(actor, target as ServerPrivateClassRecord)) {
          return { ok: false };
        }
      } else if (
        (CLASS_CONTENT_SLICES.has(msg.slice) || msg.slice === 'assignmentSubmissions') &&
        typeof msg.actorId === 'string'
      ) {
        const actor = getServerActorById(msg.actorId);
        const target = current.find((entry) => entry?.id === msg.id);
        const targetClass = target?.classId ? getServerClassById(target.classId) : null;
        if (targetClass && !canActorManageClassServer(actor, targetClass)) {
          return { ok: false };
        }
      } else if (msg.slice === 'classJoinRequests' && typeof msg.actorId === 'string') {
        const actor = getServerActorById(msg.actorId);
        const target = current.find((entry) => entry?.id === msg.id);
        if (target && actor) {
          if (actor.role === 'student') {
            if (target.studentUserId !== actor.id) return { ok: false };
          } else {
            const targetClass = target.classId ? getServerClassById(target.classId) : null;
            if (targetClass && !canActorManageClassServer(actor, targetClass)) {
              return { ok: false };
            }
          }
        }
      }
      if (msg.slice === 'accounts') {
        const deletedSet = new Set(storeState.deletedAccountIds ?? []);
        deletedSet.add(msg.id);
        storeState.deletedAccountIds = Array.from(deletedSet).slice(-500);
      }
      const next = current.filter((entry) => entry?.id !== msg.id);
      storeState.data[msg.slice] = next;
      storeState.initialized = true;
      storeState.version += 1;
      const removeSlice = msg.slice;
      const removeId = msg.id;
      const persistPromise = scheduleFlush(() =>
        removeSliceItemInMysql(
          removeSlice,
          removeId,
          storeState.initialized,
          storeState.version,
        ),
      );
      return {
        ok: true,
        persistPromise,
        broadcastPayload: {
          type: 'item:removed',
          slice: msg.slice,
          id: msg.id,
          version: storeState.version,
          serverTime: now,
          sourceClientId,
        },
      };
    }

    case 'userState:patch': {
      const userId = typeof msg.userId === 'string' ? msg.userId.trim() : '';
      const stateKey = typeof msg.stateKey === 'string' ? msg.stateKey.trim() : '';
      if (!userId || !stateKey || msg.value === undefined) {
        return { ok: false };
      }
      const prevStates =
        storeState.data.userStates && typeof storeState.data.userStates === 'object'
          ? { ...(storeState.data.userStates as Record<string, Record<string, unknown>>) }
          : {};
      const prevUserMap =
        prevStates[userId] && typeof prevStates[userId] === 'object'
          ? { ...prevStates[userId] }
          : {};
      prevUserMap[stateKey] = msg.value;
      prevStates[userId] = prevUserMap;
      storeState.data.userStates = prevStates;
      storeState.initialized = true;
      storeState.version += 1;
      const persistPromise = scheduleFlush(() =>
        patchUserStateInMysql(
          userId,
          stateKey,
          msg.value,
          storeState.initialized,
          storeState.version,
        ),
      );
      return {
        ok: true,
        persistPromise,
        broadcastPayload: {
          type: 'slice:updated',
          slice: 'userStates',
          value: prevStates,
          version: storeState.version,
          serverTime: now,
          sourceClientId,
        },
      };
    }

    case 'alert:push': {
      if (!msg.alert || typeof msg.alert !== 'object' || typeof msg.alert.id !== 'string') {
        return { ok: false };
      }
      const current = Array.isArray(storeState.data.teacherAlerts)
        ? (storeState.data.teacherAlerts as Array<{ id?: string }>)
        : [];
      const alreadyExists = current.some((a) => a?.id === msg.alert?.id);
      const next = alreadyExists
        ? current
        : [msg.alert, ...current].slice(0, 60);
      storeState.data.teacherAlerts = next;
      storeState.initialized = true;
      storeState.version += 1;
      const alertObj = msg.alert;
      const persistPromise = scheduleFlush(() =>
        upsertSliceItemInMysql(
          'teacherAlerts',
          alertObj,
          storeState.initialized,
          storeState.version,
        ),
      );
      return {
        ok: true,
        persistPromise,
        broadcastPayload: {
          type: 'alert:new',
          alert: msg.alert,
          alerts: next,
          version: storeState.version,
          serverTime: now,
          sourceClientId,
        },
      };
    }

    case 'log:append': {
      if (!msg.entry || typeof msg.entry !== 'object' || typeof msg.entry.id !== 'string') {
        return { ok: false };
      }
      const current = Array.isArray(storeState.data.systemLogs)
        ? (storeState.data.systemLogs as Array<{ id?: string }>)
        : [];
      const alreadyExists = current.some((l) => l?.id === msg.entry?.id);
      const next = alreadyExists
        ? current
        : [msg.entry, ...current].slice(0, 500);
      storeState.data.systemLogs = next;
      storeState.initialized = true;
      storeState.version += 1;
      const logEntry = msg.entry;
      const persistPromise = scheduleFlush(() =>
        upsertSliceItemInMysql(
          'systemLogs',
          logEntry,
          storeState.initialized,
          storeState.version,
        ),
      );
      return {
        ok: true,
        persistPromise,
        broadcastPayload: {
          type: 'log:new',
          entry: msg.entry,
          logs: next,
          version: storeState.version,
          serverTime: now,
          sourceClientId,
        },
      };
    }

    case 'support:message': {
      const m = msg.message;
      const threadId = typeof msg.threadId === 'string' ? msg.threadId.trim() : '';
      const rawText = m && typeof m === 'object' && typeof m.text === 'string' ? m.text.trim() : '';
      const rawAttachments =
        m && typeof m === 'object' && Array.isArray(m.attachments)
          ? m.attachments
              .filter(
                (a): a is { name: string; mimeType?: string; size?: number; dataUrl: string } =>
                  Boolean(a) &&
                  typeof a === 'object' &&
                  typeof a.name === 'string' &&
                  typeof a.dataUrl === 'string' &&
                  a.name.trim().length > 0 &&
                  a.dataUrl.length > 0,
              )
              .slice(0, 4)
              .map((a) => ({
                name: a.name.trim().slice(0, 200),
                mimeType:
                  typeof a.mimeType === 'string' && a.mimeType.trim()
                    ? a.mimeType.trim().slice(0, 120)
                    : 'application/octet-stream',
                size: typeof a.size === 'number' && Number.isFinite(a.size) ? Math.max(0, a.size) : 0,
                dataUrl: a.dataUrl,
              }))
          : [];
      if (
        !threadId ||
        !m ||
        typeof m !== 'object' ||
        typeof m.id !== 'string' ||
        (!rawText && rawAttachments.length === 0)
      ) {
        return { ok: false };
      }

      type ServerSupportAttachment = {
        name: string;
        mimeType: string;
        size: number;
        dataUrl: string;
      };
      type ServerSupportMsg = {
        id: string;
        threadId: string;
        senderId: string;
        senderName: string;
        senderRole: string;
        text: string;
        attachments?: ServerSupportAttachment[];
        createdAt: string;
      };
      type ServerSupportThread = {
        id: string;
        userId: string;
        userName: string;
        userEmail?: string;
        userRole: string;
        status: 'open' | 'resolved';
        updatedAt: string;
        unreadForAdmin: number;
        unreadForUser: number;
        messages: ServerSupportMsg[];
      };

      const current = Array.isArray(storeState.data.supportChats)
        ? ([...(storeState.data.supportChats as ServerSupportThread[])])
        : [];
      const existingIdx = current.findIndex((t) => t && t.id === threadId);
      const cleanMsg: ServerSupportMsg = {
        id: m.id,
        threadId,
        senderId: typeof m.senderId === 'string' ? m.senderId : 'guest',
        senderName: typeof m.senderName === 'string' ? m.senderName : 'User',
        senderRole: typeof m.senderRole === 'string' ? m.senderRole : 'guest',
        text: rawText,
        ...(rawAttachments.length > 0 ? { attachments: rawAttachments } : {}),
        createdAt:
          typeof m.createdAt === 'string' ? m.createdAt : new Date(now).toISOString(),
      };
      const isFromAdmin = cleanMsg.senderRole === 'admin';

      if (existingIdx >= 0) {
        const existing = current[existingIdx];
        const msgs = Array.isArray(existing.messages) ? [...existing.messages] : [];
        if (msgs.some((item) => item?.id === cleanMsg.id)) {
          return { ok: true };
        }
        msgs.push(cleanMsg);
        const updated: ServerSupportThread = {
          ...existing,
          userName: !isFromAdmin && typeof msg.userName === 'string' && msg.userName.trim()
            ? msg.userName.trim()
            : existing.userName,
          userEmail: !isFromAdmin && typeof msg.userEmail === 'string'
            ? msg.userEmail
            : existing.userEmail,
          userRole: !isFromAdmin && typeof msg.userRole === 'string'
            ? msg.userRole
            : existing.userRole,
          status: !isFromAdmin ? 'open' : existing.status,
          updatedAt: cleanMsg.createdAt,
          unreadForAdmin: isFromAdmin
            ? existing.unreadForAdmin
            : (existing.unreadForAdmin || 0) + 1,
          unreadForUser: isFromAdmin
            ? (existing.unreadForUser || 0) + 1
            : existing.unreadForUser,
          messages: msgs.slice(-200),
        };
        current.splice(existingIdx, 1);
        current.unshift(updated);
      } else {
        const createdThread: ServerSupportThread = {
          id: threadId,
          userId: typeof msg.userId === 'string' ? msg.userId : cleanMsg.senderId,
          userName:
            typeof msg.userName === 'string' && msg.userName.trim()
              ? msg.userName.trim()
              : cleanMsg.senderName,
          userEmail: typeof msg.userEmail === 'string' ? msg.userEmail : undefined,
          userRole: typeof msg.userRole === 'string' ? msg.userRole : cleanMsg.senderRole,
          status: 'open',
          updatedAt: cleanMsg.createdAt,
          unreadForAdmin: isFromAdmin ? 0 : 1,
          unreadForUser: isFromAdmin ? 1 : 0,
          messages: [cleanMsg],
        };
        current.unshift(createdThread);
      }

      storeState.data.supportChats = current;
      storeState.initialized = true;
      storeState.version += 1;
      const persistPromise = scheduleFlush(() =>
        saveSliceToMysql(
          'supportChats',
          current,
          storeState.initialized,
          storeState.version,
        ),
      );
      return {
        ok: true,
        persistPromise,
        broadcastPayload: {
          type: 'slice:updated',
          slice: 'supportChats',
          value: current,
          version: storeState.version,
          serverTime: now,
          sourceClientId,
        },
      };
    }

    case 'support:mark_read': {
      const threadId = typeof msg.threadId === 'string' ? msg.threadId.trim() : '';
      if (!threadId) return { ok: false };
      const current = Array.isArray(storeState.data.supportChats)
        ? (storeState.data.supportChats as Array<Record<string, unknown>>)
        : [];
      let changed = false;
      const viewerIsAdmin = msg.viewerRole === 'admin';
      const next = current.map((t) => {
        if (!t || t.id !== threadId) return t;
        const field = viewerIsAdmin ? 'unreadForAdmin' : 'unreadForUser';
        if (t[field] === 0) return t;
        changed = true;
        return { ...t, [field]: 0 };
      });
      if (!changed) return { ok: true };
      storeState.data.supportChats = next;
      storeState.initialized = true;
      storeState.version += 1;
      const persistPromise = scheduleFlush(() =>
        saveSliceToMysql(
          'supportChats',
          next,
          storeState.initialized,
          storeState.version,
        ),
      );
      return {
        ok: true,
        persistPromise,
        broadcastPayload: {
          type: 'slice:updated',
          slice: 'supportChats',
          value: next,
          version: storeState.version,
          serverTime: now,
          sourceClientId,
        },
      };
    }

    case 'support:thread_status': {
      const threadId = typeof msg.threadId === 'string' ? msg.threadId.trim() : '';
      const status = msg.status === 'resolved' ? 'resolved' : msg.status === 'open' ? 'open' : null;
      if (!threadId || !status) return { ok: false };
      const current = Array.isArray(storeState.data.supportChats)
        ? (storeState.data.supportChats as Array<Record<string, unknown>>)
        : [];
      let changed = false;
      const next = current.map((t) => {
        if (!t || t.id !== threadId || t.status === status) return t;
        changed = true;
        return { ...t, status };
      });
      if (!changed) return { ok: true };
      storeState.data.supportChats = next;
      storeState.initialized = true;
      storeState.version += 1;
      const persistPromise = scheduleFlush(() =>
        saveSliceToMysql(
          'supportChats',
          next,
          storeState.initialized,
          storeState.version,
        ),
      );
      return {
        ok: true,
        persistPromise,
        broadcastPayload: {
          type: 'slice:updated',
          slice: 'supportChats',
          value: next,
          version: storeState.version,
          serverTime: now,
          sourceClientId,
        },
      };
    }

    default:
      return { ok: false };
  }
}

async function startServer(): Promise<void> {
  const dbInit = await initDatabase();
  if (dbInit.connected) {
    try {
      const mysqlSnap = await loadFullSnapshotFromMysql();
      storeState.initialized = mysqlSnap.initialized;
      storeState.version = mysqlSnap.version;
      storeState.deletedAccountIds = mysqlSnap.deletedAccountIds;
      storeState.data = mysqlSnap.data;
    } catch (err) {
      console.error(
        `[mysql] ${XAMPP_MYSQL_ERROR_MESSAGE}`,
        err instanceof Error ? err.message : err,
      );
      loadStoreFromDisk();
    }
  } else {
    if (dbInit.error) {
      console.warn(`[storage] ${dbInit.error}`);
    }
    loadStoreFromDisk();
  }

  const app = express();
  app.use(express.json({ limit: '15mb' }));
  app.use(
    '/uploads',
    express.static(UPLOADS_ROOT, {
      index: false,
      dotfiles: 'deny',
      setHeaders: (res, filePath) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        const ext = path.extname(filePath).toLowerCase();
        const safeInlineImage =
          ext === '.png' ||
          ext === '.jpg' ||
          ext === '.jpeg' ||
          ext === '.webp' ||
          ext === '.gif';
        if (!safeInlineImage) {
          res.setHeader('Content-Disposition', 'attachment');
        }
      },
    }),
  );

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    try {
      const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (reqUrl.pathname === '/ws') {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  function broadcastJson(payload: Record<string, unknown>, excludeWs?: WebSocket): void {
    const serialized = JSON.stringify(payload);
    for (const client of wss.clients) {
      if (client === excludeWs) continue;
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  }

  wss.on('connection', (ws) => {
    ws.send(
      JSON.stringify({
        type: 'snapshot',
        reason: 'connect',
        initialized: storeState.initialized,
        version: storeState.version,
        serverEpoch: SERVER_EPOCH,
        serverTime: Date.now(),
        deletedAccountIds: storeState.deletedAccountIds ?? [],
        data: storeState.data,
      }),
    );

    ws.on('message', (raw) => {
      try {
        const text = typeof raw === 'string' ? raw : raw.toString('utf8');
        const msg = JSON.parse(text) as IncomingMutation;
        if (msg.type === 'ping') {
          ws.send(
            JSON.stringify({
              type: 'pong',
              serverEpoch: SERVER_EPOCH,
              serverTime: Date.now(),
              version: storeState.version,
            }),
          );
          return;
        }
        if (msg.type === 'snapshot:request') {
          ws.send(
            JSON.stringify({
              type: 'snapshot',
              reason: 'sync',
              initialized: storeState.initialized,
              version: storeState.version,
              serverEpoch: SERVER_EPOCH,
              serverTime: Date.now(),
              deletedAccountIds: storeState.deletedAccountIds ?? [],
              data: storeState.data,
            }),
          );
          return;
        }
        const res = applyMutation(msg);
        if (res.persistPromise) {
          res.persistPromise.catch((err) => {
            console.error(
              `[mysql] ${XAMPP_MYSQL_ERROR_MESSAGE}`,
              err instanceof Error ? err.message : err,
            );
          });
        }
        if (res.broadcastPayload) {
          const isSnapshotAll = res.broadcastPayload.type === 'snapshot';
          broadcastJson(res.broadcastPayload, isSnapshotAll ? undefined : ws);
        }
      } catch (err) {
        console.error('[realtime] WS message error:', err);
      }
    });
  });

  // Periodic server clock sync heartbeat (every 20 seconds)
  const heartbeatInterval = setInterval(() => {
    broadcastJson({
      type: 'heartbeat',
      serverEpoch: SERVER_EPOCH,
      serverTime: Date.now(),
      version: storeState.version,
    });
  }, 20_000);
  heartbeatInterval.unref();

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      storageMode: isMysqlConnected() ? 'mysql' : 'file-fallback',
      serverEpoch: SERVER_EPOCH,
      serverTime: Date.now(),
      version: storeState.version,
      initialized: storeState.initialized,
    });
  });

  app.get('/api/realtime/state', async (_req, res) => {
    if (isMysqlConnected()) {
      try {
        await refreshStoreStateFromMysql();
      } catch (err) {
        console.error('[mysql] Lỗi /api/realtime/state:', err);
        res.status(503).json({
          ok: false,
          error: XAMPP_MYSQL_ERROR_MESSAGE,
        });
        return;
      }
    }
    res.json({
      initialized: storeState.initialized,
      version: storeState.version,
      serverEpoch: SERVER_EPOCH,
      serverTime: Date.now(),
      deletedAccountIds: storeState.deletedAccountIds ?? [],
      data: storeState.data,
    });
  });

  app.post('/api/users/sync', async (req, res) => {
    try {
      if (isMysqlConnected()) {
        await refreshStoreStateFromMysql();
      }
      const body = req.body as
        | {
            accounts?: unknown[];
            mergeMode?: 'merge' | 'pull';
            sourceClientId?: string;
          }
        | undefined;
      const incomingAccounts = Array.isArray(body?.accounts) ? body.accounts : [];
      const mergeMode = body?.mergeMode === 'pull' ? 'pull' : 'merge';
      let addedCount = 0;
      let updatedCount = 0;

      if (mergeMode === 'merge' && incomingAccounts.length > 0) {
        const mergedResult = mergeServerAccounts(
          storeState.data.accounts,
          incomingAccounts,
          { respectDeletedIds: true, preferIncomingFields: false },
        );
        addedCount = mergedResult.addedCount;
        updatedCount = mergedResult.updatedCount;
        if (addedCount > 0 || updatedCount > 0 || !Array.isArray(storeState.data.accounts)) {
          storeState.data.accounts = mergedResult.merged;
          storeState.initialized = true;
          storeState.version += 1;
          if (isMysqlConnected()) {
            await enqueueMysqlWrite(() =>
              saveSliceToMysql(
                'accounts',
                mergedResult.merged,
                storeState.initialized,
                storeState.version,
                storeState.deletedAccountIds ?? [],
              ),
            );
          } else {
            flushStoreSync();
          }
          broadcastJson({
            type: 'slice:updated',
            slice: 'accounts',
            value: mergedResult.merged,
            version: storeState.version,
            serverTime: Date.now(),
            sourceClientId: typeof body?.sourceClientId === 'string' ? body.sourceClientId : '',
          });
        }
      }

      const finalAccounts = Array.isArray(storeState.data.accounts)
        ? storeState.data.accounts
        : [];
      res.json({
        ok: true,
        serverEpoch: SERVER_EPOCH,
        version: storeState.version,
        serverTime: Date.now(),
        deletedAccountIds: storeState.deletedAccountIds ?? [],
        accounts: finalAccounts,
        addedCount,
        updatedCount,
        totalCount: finalAccounts.length,
      });
    } catch (err) {
      console.error('[mysql] Lỗi /api/users/sync:', err);
      res.status(503).json({
        ok: false,
        error: isMysqlConnected() ? XAMPP_MYSQL_ERROR_MESSAGE : 'Lỗi đồng bộ dữ liệu người dùng.',
      });
    }
  });

  app.get('/api/sync/bundle', async (req, res) => {
    if (isMysqlConnected()) {
      try {
        await refreshStoreStateFromMysql();
      } catch (err) {
        console.error('[mysql] Lỗi /api/sync/bundle:', err);
        res.status(503).json({ ok: false, error: XAMPP_MYSQL_ERROR_MESSAGE });
        return;
      }
    }
    const actorIdRaw = req.header('x-actor-id') || req.query.actorId;
    const actorId = typeof actorIdRaw === 'string' ? actorIdRaw.trim() : '';
    const actor = getServerActorById(actorId);
    if (!actor || actor.role !== 'admin') {
      res.status(403).json({
        ok: false,
        error: 'Chỉ Quản trị viên (Admin) mới có quyền xuất gói đồng bộ toàn hệ thống.',
      });
      return;
    }
    res.json({
      ok: true,
      exportedAt: new Date().toISOString(),
      serverEpoch: SERVER_EPOCH,
      version: storeState.version,
      deletedAccountIds: storeState.deletedAccountIds ?? [],
      data: storeState.data,
    });
  });

  app.post('/api/sync/bundle', async (req, res) => {
    if (isMysqlConnected()) {
      try {
        await refreshStoreStateFromMysql();
      } catch (err) {
        console.error('[mysql] Lỗi /api/sync/bundle:', err);
        res.status(503).json({ ok: false, error: XAMPP_MYSQL_ERROR_MESSAGE });
        return;
      }
    }
    const actorIdRaw = req.header('x-actor-id') || (req.body as { actorId?: string } | undefined)?.actorId;
    const actorId = typeof actorIdRaw === 'string' ? actorIdRaw.trim() : '';
    const actor = getServerActorById(actorId);
    if (!actor || actor.role !== 'admin') {
      res.status(403).json({
        ok: false,
        error: 'Chỉ Quản trị viên (Admin) mới có quyền nhập gói đồng bộ toàn hệ thống.',
      });
      return;
    }

    const body = req.body as
      | {
          data?: Record<string, unknown>;
          mode?: 'merge' | 'replace';
          sourceClientId?: string;
        }
      | undefined;
    if (!body?.data || typeof body.data !== 'object') {
      res.status(400).json({ ok: false, error: 'Tệp gói đồng bộ không hợp lệ.' });
      return;
    }

    const mode = body.mode === 'replace' ? 'replace' : 'merge';
    if (mode === 'replace') {
      const nextData: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(body.data)) {
        if (VALID_SLICES.has(k) && v !== undefined) {
          nextData[k] = v;
        }
      }
      storeState.data = nextData;
      storeState.deletedAccountIds = [];
    } else {
      for (const [k, v] of Object.entries(body.data)) {
        if (!VALID_SLICES.has(k) || v === undefined) continue;
        if (k === 'accounts') {
          const mergedAcc = mergeServerAccounts(storeState.data.accounts, v, {
            respectDeletedIds: false,
            preferIncomingFields: true,
          });
          storeState.data.accounts = mergedAcc.merged;
        } else if (k === 'userStates' && v && typeof v === 'object') {
          const curStates =
            storeState.data.userStates && typeof storeState.data.userStates === 'object'
              ? (storeState.data.userStates as Record<string, unknown>)
              : {};
          storeState.data.userStates = {
            ...curStates,
            ...(v as Record<string, unknown>),
          };
        } else if (k === 'systemConfig' && v && typeof v === 'object') {
          const curCfg =
            storeState.data.systemConfig && typeof storeState.data.systemConfig === 'object'
              ? (storeState.data.systemConfig as Record<string, unknown>)
              : {};
          storeState.data.systemConfig = {
            ...curCfg,
            ...(v as Record<string, unknown>),
          };
        } else if (Array.isArray(v)) {
          storeState.data[k] = mergeByIdArrays(storeState.data[k], v);
        }
      }
    }

    storeState.initialized = true;
    storeState.version += 1;
    if (isMysqlConnected()) {
      try {
        await enqueueMysqlWrite(() =>
          saveFullSnapshotToMysql(
            {
              initialized: storeState.initialized,
              version: storeState.version,
              deletedAccountIds: storeState.deletedAccountIds ?? [],
              data: storeState.data,
            },
            { replace: mode === 'replace' },
          ).then(() => undefined),
        );
      } catch (err) {
        console.error('[mysql] Lỗi /api/sync/bundle:', err);
        res.status(503).json({ ok: false, error: XAMPP_MYSQL_ERROR_MESSAGE });
        return;
      }
    } else {
      flushStoreSync();
    }

    broadcastJson({
      type: 'snapshot',
      reason: mode === 'replace' ? 'reset' : 'manual_sync',
      initialized: true,
      version: storeState.version,
      serverEpoch: SERVER_EPOCH,
      serverTime: Date.now(),
      deletedAccountIds: storeState.deletedAccountIds ?? [],
      data: storeState.data,
      sourceClientId: typeof body.sourceClientId === 'string' ? body.sourceClientId : '',
    });

    const accountsCount = Array.isArray(storeState.data.accounts)
      ? storeState.data.accounts.length
      : 0;
    res.json({
      ok: true,
      mode,
      version: storeState.version,
      accountsCount,
      data: storeState.data,
    });
  });

  app.get('/api/question-bank/files', async (req, res) => {
    if (isMysqlConnected()) {
      try {
        await refreshStoreStateFromMysql();
      } catch (err) {
        console.error('[mysql] Lỗi /api/question-bank/files:', err);
        res.status(503).json({ ok: false, error: XAMPP_MYSQL_ERROR_MESSAGE, files: [] });
        return;
      }
    }
    const actorIdRaw = req.header('x-actor-id') || req.query.actorId;
    const actorId = typeof actorIdRaw === 'string' ? actorIdRaw.trim() : '';
    const scoped = filterQuestionBankFilesForActor(actorId);
    if (!scoped.allowed) {
      res.status(403).json({
        ok: false,
        error: 'Không có quyền truy cập Ngân hàng câu hỏi.',
        files: [],
      });
      return;
    }
    res.json({
      ok: true,
      initialized: storeState.initialized,
      files: scoped.files,
    });
  });

  app.get('/api/classes', async (req, res) => {
    if (isMysqlConnected()) {
      try {
        await refreshStoreStateFromMysql();
      } catch (err) {
        console.error('[mysql] Lỗi /api/classes:', err);
        res.status(503).json({
          ok: false,
          error: XAMPP_MYSQL_ERROR_MESSAGE,
          classes: [],
          joinRequests: [],
        });
        return;
      }
    }
    const actorIdRaw = req.header('x-actor-id') || req.query.actorId;
    const actorId = typeof actorIdRaw === 'string' ? actorIdRaw.trim() : '';
    const scoped = filterClassesForActor(actorId);
    if (!scoped.allowed) {
      res.status(403).json({
        ok: false,
        error: 'Không có quyền truy cập danh sách lớp học quản trị.',
        classes: [],
        joinRequests: [],
      });
      return;
    }
    res.json({
      ok: true,
      initialized: storeState.initialized,
      classes: scoped.classes,
      joinRequests: scoped.joinRequests,
    });
  });

  app.delete('/api/question-bank/files/:id', async (req, res) => {
    const actorIdRaw = req.header('x-actor-id') || req.query.actorId;
    const actorId = typeof actorIdRaw === 'string' ? actorIdRaw.trim() : '';
    const fileId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!actorId || !fileId) {
      res.status(400).json({ ok: false, error: 'Thiếu thông tin xác thực hoặc mã tệp.' });
      return;
    }
    const actor = getServerActorById(actorId);
    if (!actor || actor.role === 'student') {
      res.status(403).json({ ok: false, error: 'Tài khoản không có quyền xóa tệp.' });
      return;
    }
    const current = Array.isArray(storeState.data.questionBankFiles)
      ? (storeState.data.questionBankFiles as ServerQuestionBankFileRecord[])
      : [];
    const target = current.find((f) => f && f.id === fileId);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Không tìm thấy tệp.' });
      return;
    }
    if (actor.role !== 'admin' && target.uploaderId !== actor.id) {
      res.status(403).json({ ok: false, error: 'Bạn chỉ có quyền xóa tệp do chính mình tải lên.' });
      return;
    }
    const result = applyMutation({
      type: 'item:remove',
      slice: 'questionBankFiles',
      id: fileId,
      actorId: actor.id,
    });
    if (result.persistPromise) {
      try {
        await result.persistPromise;
      } catch (err) {
        console.error('[mysql] Lỗi xóa tệp ngân hàng:', err);
        res.status(503).json({ ok: false, error: XAMPP_MYSQL_ERROR_MESSAGE });
        return;
      }
    }
    if (result.broadcastPayload) {
      broadcastJson(result.broadcastPayload);
    }
    res.json({ ok: true, id: fileId });
  });

  app.post('/api/realtime/mutate', async (req, res) => {
    const body = req.body as IncomingMutation | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ ok: false, error: 'Invalid mutation payload' });
      return;
    }
    const result = applyMutation(body);
    if (!result.ok) {
      res.status(400).json({ ok: false, error: 'Unsupported mutation' });
      return;
    }
    if (result.persistPromise) {
      try {
        await result.persistPromise;
      } catch (err) {
        console.error('[mysql] Lỗi /api/realtime/mutate:', err);
        res.status(503).json({ ok: false, error: XAMPP_MYSQL_ERROR_MESSAGE });
        return;
      }
    }
    if (result.broadcastPayload) {
      broadcastJson(result.broadcastPayload);
    }
    res.json({
      ok: true,
      version: storeState.version,
      serverTime: Date.now(),
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(APP_ROOT, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (
        req.path.startsWith('/api/') ||
        req.path.startsWith('/ws') ||
        req.path.startsWith('/uploads/')
      ) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    process.env.DISABLE_HMR = 'true';
    const vite = await createViteServer({
      root: APP_ROOT,
      configFile: path.resolve(APP_ROOT, 'vite.config.ts'),
      plugins: [
        {
          name: 'disable-hmr-client-ws',
          enforce: 'post',
          transform(code, id) {
            const cleanId = id.split('?')[0].replace(/\\/g, '/');
            if (!cleanId.endsWith('/vite/dist/client/client.mjs')) return null;
            return {
              code: code.replace(
                'transport.connect(createHMRHandler(handleMessage));',
                '/* HMR WebSocket disabled in AI Studio dev environment */',
              ),
              map: null,
            };
          },
        },
      ],
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[realtime] NTPEXION server listening on http://0.0.0.0:${PORT}`);
  });

  const handleShutdown = () => {
    clearInterval(heartbeatInterval);
    if (!isMysqlConnected()) {
      flushStoreSync();
    }
    void closePool().finally(() => {
      process.exit(0);
    });
  };
  process.on('SIGINT', handleShutdown);
  process.on('SIGTERM', handleShutdown);
}

void startServer();
