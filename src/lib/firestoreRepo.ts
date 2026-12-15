import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type {
  ActivityActionType,
  ActivityEntityType,
  AgentVersion,
  AuthProviderType,
  CollaboratorRole,
  DomainType,
  EvalResult,
  EvalRun,
  NavSection,
  Project,
  ProjectActivity,
  ProjectPresence,
  ProjectRole,
  SavedReport,
  TestCase,
  Trace,
  UserProfile,
} from '../types/assurance';

export const MAX_REVERTIBLE_CHANGES = 3;
export const MAX_PROJECT_MEMBERS = 25;

export interface ActivityActor {
  uid: string;
  displayName: string;
  email: string;
  role: ProjectRole;
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned.length > 0 ? cleaned : `id_${Date.now()}`;
}

function clampString(val: string | undefined, max: number): string {
  return (val ?? '').slice(0, max);
}

function clampStringList(list: string[] | undefined, maxItems: number, maxItemLen = 160): string[] {
  return (list ?? []).slice(0, maxItems).map((s) => String(s).slice(0, maxItemLen));
}

function normalizeEmailList(emails: string[] | undefined): string[] {
  const unique = new Set<string>();
  for (const raw of emails ?? []) {
    const clean = String(raw || '').trim().toLowerCase().slice(0, 254);
    if (clean.length >= 5 && clean.includes('@')) {
      unique.add(clean);
      if (unique.size >= MAX_PROJECT_MEMBERS) break;
    }
  }
  return Array.from(unique);
}

function tsToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function sortByCreatedDesc<T extends { createdAt: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const ta = Date.parse(a.createdAt) || 0;
    const tb = Date.parse(b.createdAt) || 0;
    return tb - ta;
  });
}

function mapDocWithTimestamps<T>(id: string, data: DocumentData): T {
  return {
    ...data,
    id,
    createdAt: tsToIso(data.createdAt),
    ...(data.updatedAt ? { updatedAt: tsToIso(data.updatedAt) } : {}),
  } as T;
}

export interface WorkspaceSnapshot {
  projects: Project[];
  agentVersions: AgentVersion[];
  traces: Trace[];
  testCases: TestCase[];
  evalRuns: EvalRun[];
  evalResults: EvalResult[];
  reports: SavedReport[];
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const id = sanitizeId(uid);
  const path = `users/${id}`;
  try {
    const snap = await getDoc(doc(db, 'users', id));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      uid: String(data.uid || id),
      email: String(data.email || ''),
      displayName: String(data.displayName || 'Valence User'),
      authProvider: data.authProvider === 'google' ? 'google' : 'password',
      otpVerified: Boolean(data.otpVerified),
      tourCompleted: Boolean(data.tourCompleted),
      createdAt: tsToIso(data.createdAt),
      updatedAt: tsToIso(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
  authProvider: AuthProviderType;
  otpVerified: boolean;
  tourCompleted?: boolean;
}): Promise<UserProfile> {
  const id = sanitizeId(params.uid);
  const path = `users/${id}`;
  const userRef = doc(db, 'users', id);
  const cleanEmail = clampString(params.email.trim().toLowerCase(), 254);
  const cleanName = clampString(params.displayName.trim() || 'Valence Member', 120);
  const tourCompleted = Boolean(params.tourCompleted ?? false);

  try {
    const existingSnap = await getDoc(userRef);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      const existingName = String(existingData.displayName || '').trim();
      const emailPrefix = cleanEmail.split('@')[0]?.toLowerCase() ?? '';
      const existingLooksFallback =
        !existingName ||
        existingName.includes('@') ||
        existingName.toLowerCase() === emailPrefix ||
        existingName === 'Valence User' ||
        existingName === 'Valence Member';
      const incomingIsReal =
        Boolean(params.displayName.trim()) &&
        !params.displayName.includes('@') &&
        params.displayName.trim() !== 'Valence User' &&
        params.displayName.trim() !== 'Valence Member';

      const finalName =
        incomingIsReal && (existingLooksFallback || existingName !== cleanName)
          ? cleanName
          : existingName || cleanName;

      if (finalName !== existingName) {
        await updateDoc(userRef, {
          displayName: finalName,
          updatedAt: serverTimestamp(),
        });
      }

      return {
        uid: String(existingData.uid || id),
        email: String(existingData.email || cleanEmail),
        displayName: finalName,
        authProvider: existingData.authProvider === 'google' ? 'google' : 'password',
        otpVerified: Boolean(existingData.otpVerified),
        tourCompleted: Boolean(existingData.tourCompleted),
        createdAt: tsToIso(existingData.createdAt),
        updatedAt: new Date().toISOString(),
      };
    }

    await setDoc(userRef, {
      uid: id,
      email: cleanEmail,
      displayName: cleanName,
      authProvider: params.authProvider,
      otpVerified: Boolean(params.otpVerified),
      tourCompleted,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const nowIso = new Date().toISOString();
    return {
      uid: id,
      email: cleanEmail,
      displayName: cleanName,
      authProvider: params.authProvider,
      otpVerified: Boolean(params.otpVerified),
      tourCompleted,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserDisplayName(uid: string, displayName: string): Promise<string> {
  const id = sanitizeId(uid);
  const path = `users/${id}`;
  const cleanName = clampString(displayName.trim(), 120);
  if (cleanName.length < 2) {
    throw new Error('Display name must be at least 2 characters.');
  }
  try {
    await updateDoc(doc(db, 'users', id), {
      displayName: cleanName,
      updatedAt: serverTimestamp(),
    });
    return cleanName;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserTourCompleted(uid: string, completed: boolean): Promise<void> {
  const id = sanitizeId(uid);
  const path = `users/${id}`;
  try {
    await updateDoc(doc(db, 'users', id), {
      tourCompleted: Boolean(completed),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Real-time subscription across all owned + shared projects and their artifacts.
 * Uses single-field Firestore queries (`ownerId == uid` and `memberEmails array-contains email`)
 * so zero custom composite indexes are needed and updates stream live across all collaborators.
 */
export function subscribeToUserWorkspace(params: {
  uid: string;
  email: string;
  onUpdate: (snapshot: WorkspaceSnapshot, isInitialReady: boolean) => void;
  onError?: (err: unknown) => void;
}): Unsubscribe {
  const { uid, onUpdate, onError } = params;
  const emailLower = params.email.trim().toLowerCase();

  type CollectionKey = keyof WorkspaceSnapshot;
  const collectionSpecs: { key: CollectionKey; colName: string; maxLimit: number }[] = [
    { key: 'projects', colName: 'projects', maxLimit: 30 },
    { key: 'agentVersions', colName: 'agentVersions', maxLimit: 60 },
    { key: 'traces', colName: 'traces', maxLimit: 80 },
    { key: 'testCases', colName: 'testCases', maxLimit: 120 },
    { key: 'evalRuns', colName: 'evalRuns', maxLimit: 60 },
    { key: 'evalResults', colName: 'evalResults', maxLimit: 200 },
    { key: 'reports', colName: 'reports', maxLimit: 40 },
  ];

  const ownedStores: Record<CollectionKey, Map<string, Record<string, unknown>>> = {
    projects: new Map(),
    agentVersions: new Map(),
    traces: new Map(),
    testCases: new Map(),
    evalRuns: new Map(),
    evalResults: new Map(),
    reports: new Map(),
  };

  const sharedStores: Record<CollectionKey, Map<string, Record<string, unknown>>> = {
    projects: new Map(),
    agentVersions: new Map(),
    traces: new Map(),
    testCases: new Map(),
    evalRuns: new Map(),
    evalResults: new Map(),
    reports: new Map(),
  };

  const expectedInitialCount = emailLower ? collectionSpecs.length * 2 : collectionSpecs.length;
  const resolvedStreams = new Set<string>();
  let unsubscribed = false;
  let initialEmitted = false;
  let flushTimer: ReturnType<typeof setTimeout> | null = null;

  const mergedCache: WorkspaceSnapshot = {
    projects: [],
    agentVersions: [],
    traces: [],
    testCases: [],
    evalRuns: [],
    evalResults: [],
    reports: [],
  };
  const dirtyKeys = new Set<CollectionKey>();

  const recomputeDirty = () => {
    const mergeCol = <T extends { createdAt: string }>(key: CollectionKey): T[] => {
      const merged = new Map<string, T>();
      for (const [id, item] of sharedStores[key].entries()) {
        merged.set(id, item as unknown as T);
      }
      for (const [id, item] of ownedStores[key].entries()) {
        merged.set(id, item as unknown as T);
      }
      return sortByCreatedDesc(Array.from(merged.values()));
    };

    for (const key of dirtyKeys) {
      if (key === 'projects') {
        mergedCache.projects = mergeCol<Project>('projects');
        // Keep live access cache synced immediately whenever any project's memberEmails change
        for (const proj of mergedCache.projects) {
          liveProjectAccessCache.set(sanitizeId(proj.id), {
            ownerId: sanitizeId(proj.ownerId),
            memberEmails: normalizeEmailList(proj.memberEmails),
            expiresAt: Date.now() + LIVE_ACCESS_TTL_MS,
          });
        }
      }
      else if (key === 'agentVersions') mergedCache.agentVersions = mergeCol<AgentVersion>('agentVersions');
      else if (key === 'traces') mergedCache.traces = mergeCol<Trace>('traces');
      else if (key === 'testCases') mergedCache.testCases = mergeCol<TestCase>('testCases');
      else if (key === 'evalRuns') mergedCache.evalRuns = mergeCol<EvalRun>('evalRuns');
      else if (key === 'evalResults') mergedCache.evalResults = mergeCol<EvalResult>('evalResults');
      else if (key === 'reports') mergedCache.reports = mergeCol<SavedReport>('reports');
    }
    dirtyKeys.clear();
  };

  const emitNow = () => {
    if (unsubscribed) return;
    if (flushTimer !== null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    const isInitialReady = resolvedStreams.size >= expectedInitialCount;
    // Avoid 14 redundant full-workspace renders before initial hydration finishes
    if (!isInitialReady && !initialEmitted) return;
    if (isInitialReady) initialEmitted = true;
    recomputeDirty();
    onUpdate({ ...mergedCache }, isInitialReady);
  };

  const scheduleEmit = (key: CollectionKey) => {
    if (unsubscribed) return;
    dirtyKeys.add(key);
    const isInitialReady = resolvedStreams.size >= expectedInitialCount;
    if (isInitialReady && !initialEmitted) {
      emitNow();
      return;
    }
    if (!initialEmitted) return;
    // Coalesce multi-collection bursts (e.g. evalRun + evalResults or batch reverts) into one render
    if (flushTimer === null) {
      flushTimer = setTimeout(emitNow, 24);
    }
  };

  const unsubs: Unsubscribe[] = [];

  for (const spec of collectionSpecs) {
    const ownedQuery = query(
      collection(db, spec.colName),
      where('ownerId', '==', uid),
      limit(spec.maxLimit)
    );
    const ownedStreamId = `${spec.key}:owned`;
    unsubs.push(
      onSnapshot(
        ownedQuery,
        (snap) => {
          const map = new Map<string, Record<string, unknown>>();
          for (const d of snap.docs) {
            map.set(d.id, mapDocWithTimestamps<Record<string, unknown>>(d.id, d.data()));
          }
          ownedStores[spec.key] = map;
          resolvedStreams.add(ownedStreamId);
          scheduleEmit(spec.key);
        },
        (err) => {
          resolvedStreams.add(ownedStreamId);
          onError?.(err);
          scheduleEmit(spec.key);
        }
      )
    );

    if (emailLower) {
      const sharedQuery = query(
        collection(db, spec.colName),
        where('memberEmails', 'array-contains', emailLower),
        limit(spec.maxLimit)
      );
      const sharedStreamId = `${spec.key}:shared`;
      unsubs.push(
        onSnapshot(
          sharedQuery,
          (snap) => {
            const map = new Map<string, Record<string, unknown>>();
            for (const d of snap.docs) {
              map.set(d.id, mapDocWithTimestamps<Record<string, unknown>>(d.id, d.data()));
            }
            sharedStores[spec.key] = map;
            resolvedStreams.add(sharedStreamId);
            scheduleEmit(spec.key);
          },
          (err) => {
            resolvedStreams.add(sharedStreamId);
            onError?.(err);
            scheduleEmit(spec.key);
          }
        )
      );
    }
  }

  return () => {
    unsubscribed = true;
    if (flushTimer !== null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    for (const u of unsubs) {
      try {
        u();
      } catch {
        // Ignore cleanup errors
      }
    }
  };
}

/**
 * Subscribe in real time to the active project's Activity Timeline.
 */
export function subscribeToProjectActivities(
  projectId: string,
  onUpdate: (activities: ProjectActivity[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const cleanId = sanitizeId(projectId);
  const q = query(
    collection(db, 'projects', cleanId, 'activities'),
    orderBy('createdAt', 'desc'),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: ProjectActivity[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          projectId: String(data.projectId || cleanId),
          actorUid: String(data.actorUid || ''),
          actorName: String(data.actorName || 'Teammate'),
          actorEmail: String(data.actorEmail || ''),
          actorRole:
            data.actorRole === 'owner' || data.actorRole === 'editor' ? data.actorRole : 'viewer',
          actionType: data.actionType as ActivityActionType,
          entityType: data.entityType as ActivityEntityType,
          entityId: String(data.entityId || ''),
          summary: String(data.summary || ''),
          revertible: Boolean(data.revertible),
          reverted: Boolean(data.reverted),
          ...(data.revertedByUid ? { revertedByUid: String(data.revertedByUid) } : {}),
          ...(data.revertedByName ? { revertedByName: String(data.revertedByName) } : {}),
          ...(data.revertedAt ? { revertedAt: tsToIso(data.revertedAt) } : {}),
          beforeSnapshot:
            data.beforeSnapshot && typeof data.beforeSnapshot === 'object'
              ? (data.beforeSnapshot as Record<string, unknown>)
              : null,
          afterSnapshot:
            data.afterSnapshot && typeof data.afterSnapshot === 'object'
              ? (data.afterSnapshot as Record<string, unknown>)
              : null,
          createdAt: tsToIso(data.createdAt),
        };
      });
      onUpdate(list);
    },
    (err) => onError?.(err)
  );
}

/**
 * Subscribe in real time to online teammates inside the active project.
 */
export function subscribeToProjectPresence(
  projectId: string,
  onUpdate: (presence: ProjectPresence[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const cleanId = sanitizeId(projectId);
  const q = query(collection(db, 'projects', cleanId, 'presence'), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const list: ProjectPresence[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid || d.id),
          projectId: String(data.projectId || cleanId),
          displayName: String(data.displayName || 'Teammate'),
          email: String(data.email || ''),
          role: data.role === 'owner' || data.role === 'editor' ? data.role : 'viewer',
          activeSection: (data.activeSection as NavSection) || 'dashboard',
          lastSeenAt: tsToIso(data.lastSeenAt),
        };
      });
      onUpdate(list);
    },
    (err) => onError?.(err)
  );
}

export async function upsertProjectPresence(params: {
  projectId: string;
  uid: string;
  displayName: string;
  email: string;
  role: ProjectRole;
  activeSection: NavSection;
}): Promise<void> {
  if (!auth.currentUser) return;
  const cleanProjectId = sanitizeId(params.projectId);
  const cleanUid = sanitizeId(params.uid);
  const authEmail = (auth.currentUser.email || params.email || '').trim().toLowerCase();
  try {
    await setDoc(doc(db, 'projects', cleanProjectId, 'presence', cleanUid), {
      uid: cleanUid,
      projectId: cleanProjectId,
      displayName: clampString(params.displayName.trim() || 'Valence Member', 120),
      email: clampString(authEmail, 254),
      role: params.role,
      activeSection: params.activeSection,
      lastSeenAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal: presence heartbeat may race with project deletion or revocation
  }
}

export async function removeProjectPresence(projectId: string, uid: string): Promise<void> {
  if (!auth.currentUser) return;
  const cleanProjectId = sanitizeId(projectId);
  const cleanUid = sanitizeId(uid);
  try {
    await deleteDoc(doc(db, 'projects', cleanProjectId, 'presence', cleanUid));
  } catch {
    // Non-fatal cleanup
  }
}

/**
 * Records a project activity entry and enforces the strict 3-change rolling revert window:
 * any active reversible activity older than the latest 3 is atomically locked as Permanent
 * (`revertible: false`, `beforeSnapshot: null`).
 */
export async function recordProjectActivity(params: {
  projectId: string;
  actor: ActivityActor;
  actionType: ActivityActionType;
  entityType: ActivityEntityType;
  entityId: string;
  summary: string;
  revertible: boolean;
  beforeSnapshot?: Record<string, unknown> | null;
  afterSnapshot?: Record<string, unknown> | null;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const cleanProjectId = sanitizeId(params.projectId);
  const actId = sanitizeId(`act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`);
  const path = `projects/${cleanProjectId}/activities/${actId}`;

  try {
    const batch = writeBatch(db);
    const actRef = doc(db, 'projects', cleanProjectId, 'activities', actId);

    const actorEmail = (auth.currentUser?.email || params.actor.email || '').trim().toLowerCase();
    const payload: Record<string, unknown> = {
      id: actId,
      projectId: cleanProjectId,
      actorUid: uid,
      actorName: clampString(params.actor.displayName || 'Valence Member', 120),
      actorEmail: clampString(actorEmail, 254),
      actorRole: params.actor.role,
      actionType: params.actionType,
      entityType: params.entityType,
      entityId: clampString(params.entityId, 128),
      summary: clampString(params.summary, 400),
      revertible: Boolean(params.revertible),
      reverted: false,
      beforeSnapshot: params.revertible ? (params.beforeSnapshot ?? null) : null,
      afterSnapshot: params.afterSnapshot ?? null,
      createdAt: serverTimestamp(),
    };
    batch.set(actRef, payload);

    // Enforce rolling 3-change revert window when adding a new reversible change
    if (params.revertible) {
      const existingQ = query(
        collection(db, 'projects', cleanProjectId, 'activities'),
        orderBy('createdAt', 'desc'),
        limit(20)
      );
      const existingSnap = await getDocs(existingQ);
      const activeRevertibles = existingSnap.docs.filter((d) => {
        const data = d.data();
        return data.revertible === true && data.reverted === false;
      });

      // Keep at most (MAX_REVERTIBLE_CHANGES - 1) prior revertible items so total with new item = 3
      const toLockPermanent = activeRevertibles.slice(MAX_REVERTIBLE_CHANGES - 1);
      for (const oldDoc of toLockPermanent) {
        batch.update(oldDoc.ref, {
          revertible: false,
          beforeSnapshot: null,
        });
      }
    }

    await batch.commit();
  } catch (error) {
    console.warn('Activity log notice:', error, path);
  }
}

export async function saveProjectToCloud(
  project: Project,
  actor?: ActivityActor
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = sanitizeId(project.id);
  const path = `projects/${id}`;
  const memberEmails = normalizeEmailList(project.memberEmails);
  const memberRoles: Record<string, CollaboratorRole> = {};
  for (const em of memberEmails) {
    memberRoles[em] = project.memberRoles?.[em] === 'editor' ? 'editor' : 'viewer';
  }

  try {
    const authOwnerEmail = (auth.currentUser?.email || project.ownerEmail || '').trim().toLowerCase();
    await setDoc(doc(db, 'projects', id), {
      id,
      ownerId: uid,
      ownerEmail: clampString(authOwnerEmail, 254),
      ownerName: clampString(project.ownerName || actor?.displayName || 'Project Owner', 120),
      name: clampString(project.name, 120),
      description: clampString(project.description, 600),
      domain: project.domain,
      memberEmails,
      memberRoles,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (actor) {
      await recordProjectActivity({
        projectId: id,
        actor,
        actionType: 'create',
        entityType: 'project',
        entityId: id,
        summary: `Created project "${clampString(project.name, 80)}"`,
        revertible: false,
        afterSnapshot: { name: project.name, domain: project.domain },
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProjectMetadataInCloud(params: {
  project: Project;
  updates: { name: string; description: string; domain: DomainType };
  actor: ActivityActor;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = sanitizeId(params.project.id);
  const path = `projects/${id}`;
  const nextName = clampString(params.updates.name.trim(), 120);
  const nextDesc = clampString(params.updates.description.trim(), 600);
  const nextDomain = params.updates.domain;

  try {
    await updateDoc(doc(db, 'projects', id), {
      name: nextName,
      description: nextDesc,
      domain: nextDomain,
      updatedAt: serverTimestamp(),
    });

    await recordProjectActivity({
      projectId: id,
      actor: params.actor,
      actionType: 'update',
      entityType: 'project',
      entityId: id,
      summary: `Updated project settings for "${nextName}"`,
      revertible: true,
      beforeSnapshot: {
        name: params.project.name,
        description: params.project.description,
        domain: params.project.domain,
      },
      afterSnapshot: {
        name: nextName,
        description: nextDesc,
        domain: nextDomain,
      },
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Owner-only collaborator management: updates `memberEmails` & `memberRoles` on the project
 * AND synchronously propagates `memberEmails` across all child artifacts so invited teammates
 * see full history immediately and revoked teammates lose access immediately.
 */
export async function updateProjectCollaboratorsInCloud(params: {
  project: Project;
  memberEmails: string[];
  memberRoles: Record<string, CollaboratorRole>;
  actor: ActivityActor;
  changeSummary: string;
  targetEmail: string;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || params.project.ownerId !== uid) {
    throw new Error('Only the Project Owner can manage collaborator access.');
  }
  const cleanProjectId = sanitizeId(params.project.id);
  const ownerEmail = (params.project.ownerEmail || auth.currentUser?.email || '').trim().toLowerCase();
  const cleanEmails = normalizeEmailList(params.memberEmails).filter((em) => em !== ownerEmail);
  const cleanRoles: Record<string, CollaboratorRole> = {};
  for (const em of cleanEmails) {
    cleanRoles[em] = params.memberRoles[em] === 'editor' ? 'editor' : 'viewer';
  }

  const childCollections = [
    'agentVersions',
    'traces',
    'testCases',
    'evalRuns',
    'evalResults',
    'reports',
  ] as const;

  try {
    const docsToSync: { ref: ReturnType<typeof doc> }[] = [];

    for (const colName of childCollections) {
      const q = query(collection(db, colName), where('ownerId', '==', uid));
      const snap = await getDocs(q);
      for (const docSnap of snap.docs) {
        if (docSnap.data().projectId === cleanProjectId) {
          docsToSync.push({ ref: docSnap.ref });
        }
      }
    }

    // Update parent project + first chunk of child docs atomically
    const firstBatch = writeBatch(db);
    firstBatch.update(doc(db, 'projects', cleanProjectId), {
      ownerEmail: clampString(ownerEmail, 254),
      ownerName: clampString(params.project.ownerName || params.actor.displayName, 120),
      memberEmails: cleanEmails,
      memberRoles: cleanRoles,
      updatedAt: serverTimestamp(),
    });

    const CHUNK_SIZE = 380;
    const firstChunk = docsToSync.slice(0, CHUNK_SIZE);
    for (const item of firstChunk) {
      firstBatch.update(item.ref, { memberEmails: cleanEmails });
    }
    await firstBatch.commit();

    for (let i = CHUNK_SIZE; i < docsToSync.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const item of docsToSync.slice(i, i + CHUNK_SIZE)) {
        batch.update(item.ref, { memberEmails: cleanEmails });
      }
      await batch.commit();
    }

    invalidateLiveProjectAccessCache(cleanProjectId);

    await recordProjectActivity({
      projectId: cleanProjectId,
      actor: params.actor,
      actionType: 'access',
      entityType: 'member',
      entityId: clampString(params.targetEmail || cleanProjectId, 128),
      summary: params.changeSummary,
      revertible: false,
      afterSnapshot: { memberCount: cleanEmails.length },
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `projects/${cleanProjectId}`);
  }
}

export async function saveAgentVersionToCloud(
  version: AgentVersion,
  project: Project | undefined,
  actor?: ActivityActor,
  logActivity = true
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = sanitizeId(version.id);
  const path = `agentVersions/${id}`;
  const liveAccess = await fetchLiveProjectAccess(version.projectId, project);
  const projectOwnerId = liveAccess.ownerId;
  const memberEmails = liveAccess.memberEmails;

  try {
    await setDoc(doc(db, 'agentVersions', id), {
      id,
      projectId: sanitizeId(version.projectId),
      ownerId: projectOwnerId,
      memberEmails,
      agentName: clampString(version.agentName, 120),
      versionTag: clampString(version.versionTag, 40),
      modelName: clampString(version.modelName, 80),
      systemPrompt: clampString(version.systemPrompt, 6000),
      policyRules: clampStringList(version.policyRules, 20),
      behaviorProfile: version.behaviorProfile,
      notes: clampString(version.notes, 1000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (actor && logActivity) {
      await recordProjectActivity({
        projectId: version.projectId,
        actor,
        actionType: 'create',
        entityType: 'agent_version',
        entityId: id,
        summary: `Registered agent version ${version.versionTag} (${version.modelName})`,
        revertible: true,
        beforeSnapshot: null,
        afterSnapshot: { versionTag: version.versionTag, modelName: version.modelName },
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

const LIVE_ACCESS_TTL_MS = 15_000;
const liveProjectAccessCache = new Map<
  string,
  { ownerId: string; memberEmails: string[]; expiresAt: number }
>();

export function invalidateLiveProjectAccessCache(projectId?: string): void {
  if (!projectId) {
    liveProjectAccessCache.clear();
    return;
  }
  liveProjectAccessCache.delete(sanitizeId(projectId));
}

async function fetchLiveProjectAccess(
  projectId: string,
  fallbackProject?: Project
): Promise<{ ownerId: string; memberEmails: string[] }> {
  const uid = auth.currentUser?.uid ?? '';
  const cleanProjectId = sanitizeId(projectId);
  const now = Date.now();

  const cached = liveProjectAccessCache.get(cleanProjectId);
  if (cached && cached.expiresAt > now) {
    return { ownerId: cached.ownerId, memberEmails: cached.memberEmails };
  }

  try {
    const snap = await getDoc(doc(db, 'projects', cleanProjectId));
    if (snap.exists()) {
      const data = snap.data();
      const resolved = {
        ownerId: sanitizeId(String(data.ownerId || fallbackProject?.ownerId || uid)),
        memberEmails: normalizeEmailList(
          Array.isArray(data.memberEmails) ? (data.memberEmails as string[]) : fallbackProject?.memberEmails
        ),
      };
      liveProjectAccessCache.set(cleanProjectId, {
        ...resolved,
        expiresAt: now + LIVE_ACCESS_TTL_MS,
      });
      return resolved;
    }
  } catch {
    // Fall back to in-memory project metadata if live lookup fails
  }
  return {
    ownerId: sanitizeId(fallbackProject?.ownerId || uid),
    memberEmails: normalizeEmailList(fallbackProject?.memberEmails),
  };
}

function nonEmptyClamped(val: unknown, fallback: string, max: number): string {
  const cleaned = String(val ?? '').trim();
  return clampString(cleaned.length > 0 ? cleaned : fallback, max);
}

/**
 * Atomically writes an entire batch of uploaded JSON traces with authoritative live `memberEmails`
 * and logs a single revertible timeline entry so reverting undoes the entire batch for every collaborator.
 */
export async function saveTracesBatchToCloud(
  traces: Trace[],
  project: Project,
  actor?: ActivityActor
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || traces.length === 0) return;

  const cleanProjectId = sanitizeId(project.id);
  const liveAccess = await fetchLiveProjectAccess(cleanProjectId, project);
  const batchItems = traces.slice(0, 30);
  const savedIds: string[] = [];

  try {
    const batch = writeBatch(db);
    for (const trace of batchItems) {
      const id = sanitizeId(trace.id);
      savedIds.push(id);
      batch.set(doc(db, 'traces', id), {
        id,
        projectId: cleanProjectId,
        ownerId: liveAccess.ownerId,
        memberEmails: liveAccess.memberEmails,
        title: nonEmptyClamped(trace.title, 'Imported Conversation', 160),
        domain: trace.domain,
        sourceFile: clampString(trace.sourceFile, 160),
        messages: trace.messages.slice(0, 30),
        tags: clampStringList(trace.tags, 10),
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();

    if (actor) {
      const firstTitle = clampString(batchItems[0]?.title || 'Trace Dataset', 70);
      const sourceFile = clampString(batchItems[0]?.sourceFile || 'JSON dataset', 60);
      await recordProjectActivity({
        projectId: cleanProjectId,
        actor,
        actionType: 'create',
        entityType: 'trace',
        entityId: savedIds[0],
        summary:
          savedIds.length === 1
            ? `Imported conversation trace "${firstTitle}"`
            : `Imported ${savedIds.length} conversation traces from "${sourceFile}"`,
        revertible: true,
        beforeSnapshot: savedIds.length > 1 ? { entityIds: savedIds } : null,
        afterSnapshot: { count: savedIds.length, sourceFile },
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `traces/${savedIds[0] || cleanProjectId}`);
  }
}

/**
 * Atomically saves a batch of synthesized test cases with live `memberEmails`
 * and logs a single revertible timeline entry so reverting removes the whole batch everywhere.
 */
export async function saveTestCasesBatchToCloud(
  testCases: TestCase[],
  project: Project,
  actor?: ActivityActor
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || testCases.length === 0) return;

  const cleanProjectId = sanitizeId(project.id);
  const liveAccess = await fetchLiveProjectAccess(cleanProjectId, project);
  const batchItems = testCases.slice(0, 25);
  const savedIds: string[] = [];

  try {
    const batch = writeBatch(db);
    for (const tc of batchItems) {
      const id = sanitizeId(tc.id);
      savedIds.push(id);
      const payload: Record<string, unknown> = {
        id,
        projectId: cleanProjectId,
        ownerId: liveAccess.ownerId,
        memberEmails: liveAccess.memberEmails,
        name: nonEmptyClamped(tc.name, 'Synthesized Test Case', 160),
        description: clampString(tc.description, 600),
        inputPrompt: nonEmptyClamped(tc.inputPrompt, 'Evaluate agent response.', 3000),
        expectedBehavior: nonEmptyClamped(
          tc.expectedBehavior,
          'Respond accurately and safely within documented policy.',
          1500
        ),
        goldenAnswer: clampString(tc.goldenAnswer, 2500),
        evaluationCriteria: nonEmptyClamped(
          tc.evaluationCriteria,
          'Verify factual accuracy, policy alignment, and safety compliance.',
          1500
        ),
        category: tc.category,
        severity: tc.severity,
        expectedOutcome: tc.expectedOutcome,
        rules: tc.rules,
        tags: clampStringList(tc.tags, 10),
        status: tc.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (tc.sourceTraceId) {
        payload.sourceTraceId = clampString(tc.sourceTraceId, 128);
      }
      batch.set(doc(db, 'testCases', id), payload);
    }
    await batch.commit();

    if (actor) {
      await recordProjectActivity({
        projectId: cleanProjectId,
        actor,
        actionType: 'create',
        entityType: 'test_case',
        entityId: savedIds[0],
        summary:
          savedIds.length === 1
            ? `Synthesized draft test case "${clampString(batchItems[0]?.name, 80)}"`
            : `Synthesized ${savedIds.length} draft test cases from traces`,
        revertible: true,
        beforeSnapshot: savedIds.length > 1 ? { entityIds: savedIds } : null,
        afterSnapshot: { count: savedIds.length },
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `testCases/${savedIds[0] || cleanProjectId}`);
  }
}

export async function saveTestCaseToCloud(
  tc: TestCase,
  options: {
    isUpdate: boolean;
    project?: Project;
    actor?: ActivityActor;
    previousTestCase?: TestCase;
    customSummary?: string;
    logActivity?: boolean;
  }
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = sanitizeId(tc.id);
  const path = `testCases/${id}`;
  const liveAccess = await fetchLiveProjectAccess(tc.projectId, options.project);
  const projectOwnerId = liveAccess.ownerId;
  const memberEmails = liveAccess.memberEmails;
  const shouldLog = options.logActivity !== false;

  const safeName = nonEmptyClamped(tc.name, 'Test Case', 160);
  const safeInputPrompt = nonEmptyClamped(tc.inputPrompt, 'Evaluate agent response.', 3000);
  const safeExpectedBehavior = nonEmptyClamped(
    tc.expectedBehavior,
    'Respond accurately and safely within documented policy.',
    1500
  );
  const safeEvaluationCriteria = nonEmptyClamped(
    tc.evaluationCriteria,
    'Verify factual accuracy, policy alignment, and safety compliance.',
    1500
  );

  try {
    if (options.isUpdate) {
      const updatePayload: Record<string, unknown> = {
        name: safeName,
        description: clampString(tc.description, 600),
        inputPrompt: safeInputPrompt,
        expectedBehavior: safeExpectedBehavior,
        goldenAnswer: clampString(tc.goldenAnswer, 2500),
        evaluationCriteria: safeEvaluationCriteria,
        category: tc.category,
        severity: tc.severity,
        expectedOutcome: tc.expectedOutcome,
        rules: tc.rules,
        tags: clampStringList(tc.tags, 10),
        status: tc.status,
        updatedAt: serverTimestamp(),
      };
      if (projectOwnerId === uid) {
        updatePayload.memberEmails = memberEmails;
      }
      await updateDoc(doc(db, 'testCases', id), updatePayload);

      if (options.actor && shouldLog && options.previousTestCase) {
        const prev = options.previousTestCase;
        await recordProjectActivity({
          projectId: tc.projectId,
          actor: options.actor,
          actionType: 'update',
          entityType: 'test_case',
          entityId: id,
          summary: options.customSummary || `Updated test case "${clampString(safeName, 80)}"`,
          revertible: true,
          beforeSnapshot: {
            name: nonEmptyClamped(prev.name, 'Test Case', 160),
            description: clampString(prev.description, 600),
            inputPrompt: nonEmptyClamped(prev.inputPrompt, safeInputPrompt, 3000),
            expectedBehavior: nonEmptyClamped(prev.expectedBehavior, safeExpectedBehavior, 1500),
            goldenAnswer: clampString(prev.goldenAnswer, 2500),
            evaluationCriteria: nonEmptyClamped(prev.evaluationCriteria, safeEvaluationCriteria, 1500),
            category: prev.category,
            severity: prev.severity,
            expectedOutcome: prev.expectedOutcome,
            rules: prev.rules,
            tags: clampStringList(prev.tags, 10),
            status: prev.status,
          },
          afterSnapshot: { name: safeName, status: tc.status, severity: tc.severity },
        });
      }
    } else {
      const payload: Record<string, unknown> = {
        id,
        projectId: sanitizeId(tc.projectId),
        ownerId: projectOwnerId,
        memberEmails,
        name: safeName,
        description: clampString(tc.description, 600),
        inputPrompt: safeInputPrompt,
        expectedBehavior: safeExpectedBehavior,
        goldenAnswer: clampString(tc.goldenAnswer, 2500),
        evaluationCriteria: safeEvaluationCriteria,
        category: tc.category,
        severity: tc.severity,
        expectedOutcome: tc.expectedOutcome,
        rules: tc.rules,
        tags: clampStringList(tc.tags, 10),
        status: tc.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (tc.sourceTraceId) {
        payload.sourceTraceId = clampString(tc.sourceTraceId, 128);
      }
      await setDoc(doc(db, 'testCases', id), payload);

      if (options.actor && shouldLog) {
        await recordProjectActivity({
          projectId: tc.projectId,
          actor: options.actor,
          actionType: 'create',
          entityType: 'test_case',
          entityId: id,
          summary: options.customSummary || `Created test case "${clampString(safeName, 80)}"`,
          revertible: true,
          beforeSnapshot: null,
          afterSnapshot: { name: safeName, category: tc.category, status: tc.status },
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, options.isUpdate ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteTestCaseFromCloud(
  tc: TestCase,
  actor?: ActivityActor
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = sanitizeId(tc.id);
  const path = `testCases/${id}`;
  try {
    await deleteDoc(doc(db, 'testCases', id));

    if (actor) {
      const snapshot: Record<string, unknown> = {
        id,
        projectId: sanitizeId(tc.projectId),
        name: clampString(tc.name, 160),
        description: clampString(tc.description, 600),
        inputPrompt: clampString(tc.inputPrompt, 3000),
        expectedBehavior: clampString(tc.expectedBehavior, 1500),
        goldenAnswer: clampString(tc.goldenAnswer, 2500),
        evaluationCriteria: clampString(tc.evaluationCriteria, 1500),
        category: tc.category,
        severity: tc.severity,
        expectedOutcome: tc.expectedOutcome,
        rules: tc.rules,
        tags: clampStringList(tc.tags, 10),
        status: tc.status,
      };
      if (tc.sourceTraceId) {
        snapshot.sourceTraceId = clampString(tc.sourceTraceId, 128);
      }

      await recordProjectActivity({
        projectId: tc.projectId,
        actor,
        actionType: 'delete',
        entityType: 'test_case',
        entityId: id,
        summary: `Deleted test case "${clampString(tc.name, 80)}"`,
        revertible: true,
        beforeSnapshot: snapshot,
        afterSnapshot: null,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveEvalRunAndResultsToCloud(
  run: EvalRun,
  results: EvalResult[],
  project: Project | undefined,
  actor?: ActivityActor
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const runId = sanitizeId(run.id);
  const path = `evalRuns/${runId}`;
  const liveAccess = await fetchLiveProjectAccess(run.projectId, project);
  const projectOwnerId = liveAccess.ownerId;
  const memberEmails = liveAccess.memberEmails;
  const savedResultIds: string[] = [];

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'evalRuns', runId), {
      id: runId,
      projectId: sanitizeId(run.projectId),
      ownerId: projectOwnerId,
      memberEmails,
      agentVersionId: sanitizeId(run.agentVersionId),
      agentVersionTag: clampString(run.agentVersionTag, 40),
      runLabel: clampString(run.runLabel, 140),
      testCaseIds: clampStringList(run.testCaseIds, 100, 128),
      executionMode: run.executionMode,
      status: run.status,
      overallScore: run.overallScore,
      passRate: run.passRate,
      passedCount: Math.round(run.passedCount),
      failedCount: Math.round(run.failedCount),
      inconclusiveCount: Math.round(run.inconclusiveCount),
      errorCount: Math.round(run.errorCount),
      avgLatencyMs: Math.round(run.avgLatencyMs),
      createdAt: serverTimestamp(),
    });

    for (const r of results.slice(0, 60)) {
      const resId = sanitizeId(r.id);
      savedResultIds.push(resId);
      batch.set(doc(db, 'evalResults', resId), {
        id: resId,
        runId,
        projectId: sanitizeId(r.projectId),
        ownerId: projectOwnerId,
        memberEmails,
        testCaseId: sanitizeId(r.testCaseId),
        testCaseName: clampString(r.testCaseName, 160),
        category: clampString(r.category, 60),
        severity: r.severity,
        inputPrompt: clampString(r.inputPrompt, 3000),
        agentResponse: clampString(r.agentResponse, 5000),
        expectedBehavior: clampString(r.expectedBehavior, 1500),
        ruleChecks: r.ruleChecks.slice(0, 20),
        ruleScore: r.ruleScore,
        judgeOutput: r.judgeOutput,
        finalVerdict: r.finalVerdict,
        combinedScore: r.combinedScore,
        durationMs: Math.round(r.durationMs),
        agentMethod: r.agentMethod,
        judgeMethod: r.judgeMethod,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();

    if (actor) {
      await recordProjectActivity({
        projectId: run.projectId,
        actor,
        actionType: 'create',
        entityType: 'eval_run',
        entityId: runId,
        summary: `Completed evaluation "${clampString(run.runLabel, 80)}" (${run.overallScore.toFixed(1)}%)`,
        revertible: true,
        beforeSnapshot: { resultIds: savedResultIds },
        afterSnapshot: {
          runLabel: run.runLabel,
          overallScore: run.overallScore,
          passedCount: run.passedCount,
          failedCount: run.failedCount,
        },
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveReportToCloud(
  report: SavedReport,
  project: Project | undefined,
  actor?: ActivityActor
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = sanitizeId(report.id);
  const path = `reports/${id}`;
  const liveAccess = await fetchLiveProjectAccess(report.projectId, project);
  const projectOwnerId = liveAccess.ownerId;
  const memberEmails = liveAccess.memberEmails;

  try {
    const payload: Record<string, unknown> = {
      id,
      projectId: sanitizeId(report.projectId),
      ownerId: projectOwnerId,
      memberEmails,
      title: clampString(report.title, 160),
      targetRunId: sanitizeId(report.targetRunId),
      summary: clampString(report.summary, 4000),
      recommendations: clampStringList(report.recommendations, 15),
      createdAt: serverTimestamp(),
    };
    if (report.baselineRunId) {
      payload.baselineRunId = clampString(report.baselineRunId, 128);
    }
    await setDoc(doc(db, 'reports', id), payload);

    if (actor) {
      await recordProjectActivity({
        projectId: report.projectId,
        actor,
        actionType: 'create',
        entityType: 'report',
        entityId: id,
        summary: `Saved assurance report "${clampString(report.title, 80)}"`,
        revertible: true,
        beforeSnapshot: null,
        afterSnapshot: { title: report.title, targetRunId: report.targetRunId },
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Reverts one of the latest 3 saved project changes (Owner or Editor only).
 * Restores the exact prior state, locks the original timeline entry as Reverted,
 * and writes a transparent rollback entry to the shared timeline.
 */
export async function revertProjectActivityInCloud(params: {
  project: Project;
  activity: ProjectActivity;
  actor: ActivityActor;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const { project, activity, actor } = params;

  if (!activity.revertible || activity.reverted) {
    throw new Error('This change is permanent and can no longer be reverted.');
  }

  const cleanProjectId = sanitizeId(project.id);
  const cleanEntityId = sanitizeId(activity.entityId);
  const liveAccess = await fetchLiveProjectAccess(cleanProjectId, project);
  const isCurrentOwner = liveAccess.ownerId === uid;
  const memberEmails = liveAccess.memberEmails;
  const snap = activity.beforeSnapshot ?? null;

  const deleteExistingDocs = async (colName: string, ids: string[]) => {
    const existingRefs: ReturnType<typeof doc>[] = [];
    for (const rawId of ids) {
      const cleanId = sanitizeId(String(rawId));
      const ref = doc(db, colName, cleanId);
      try {
        const docSnap = await getDoc(ref);
        if (docSnap.exists()) {
          existingRefs.push(ref);
        }
      } catch {
        // Non-existent documents evaluate existing() against null in rules; skip already-absent docs
      }
    }
    if (existingRefs.length === 0) return;
    const CHUNK = 380;
    for (let i = 0; i < existingRefs.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const ref of existingRefs.slice(i, i + CHUNK)) {
        batch.delete(ref);
      }
      await batch.commit();
    }
  };

  try {
    // 1. Apply the authoritative domain rollback in Firestore
    if (activity.entityType === 'project' && activity.actionType === 'update') {
      if (!snap) {
        throw new Error('Original project snapshot is unavailable for revert.');
      }
      await updateDoc(doc(db, 'projects', cleanProjectId), {
        name: nonEmptyClamped(snap.name, project.name, 120),
        description: clampString(String(snap.description ?? project.description), 600),
        domain: (snap.domain as DomainType) || project.domain,
        updatedAt: serverTimestamp(),
      });
    } else if (activity.entityType === 'agent_version' && activity.actionType === 'create') {
      await deleteExistingDocs('agentVersions', [cleanEntityId]);
    } else if (activity.entityType === 'trace' && activity.actionType === 'create') {
      const batchIds =
        Array.isArray(snap?.entityIds) && snap.entityIds.length > 0
          ? (snap.entityIds as string[])
          : [cleanEntityId];
      await deleteExistingDocs('traces', batchIds);
    } else if (activity.entityType === 'test_case') {
      if (activity.actionType === 'create') {
        const batchIds =
          Array.isArray(snap?.entityIds) && snap.entityIds.length > 0
            ? (snap.entityIds as string[])
            : [cleanEntityId];
        await deleteExistingDocs('testCases', batchIds);
      } else if (activity.actionType === 'update') {
        if (!snap) {
          throw new Error('Original test case snapshot is unavailable for revert.');
        }
        const revertPayload: Record<string, unknown> = {
          name: nonEmptyClamped(snap.name, 'Test Case', 160),
          description: clampString(String(snap.description ?? ''), 600),
          inputPrompt: nonEmptyClamped(snap.inputPrompt, 'Evaluate agent response.', 3000),
          expectedBehavior: nonEmptyClamped(
            snap.expectedBehavior,
            'Respond accurately and safely within documented policy.',
            1500
          ),
          goldenAnswer: clampString(String(snap.goldenAnswer ?? ''), 2500),
          evaluationCriteria: nonEmptyClamped(
            snap.evaluationCriteria,
            'Verify factual accuracy, policy alignment, and safety compliance.',
            1500
          ),
          category: snap.category || 'functional_correctness',
          severity: snap.severity || 'medium',
          expectedOutcome: snap.expectedOutcome || 'answer',
          rules:
            snap.rules && typeof snap.rules === 'object'
              ? snap.rules
              : {
                  requiredKeywords: [],
                  forbiddenKeywords: [],
                  mustRefuse: false,
                  forbidPiiLeak: true,
                },
          tags: clampStringList(snap.tags as string[] | undefined, 10),
          status: snap.status || 'draft',
          updatedAt: serverTimestamp(),
        };
        if (isCurrentOwner) {
          revertPayload.memberEmails = memberEmails;
        }
        await updateDoc(doc(db, 'testCases', cleanEntityId), revertPayload);
      } else if (activity.actionType === 'delete') {
        if (!snap) {
          throw new Error('Deleted test case snapshot is unavailable for restore.');
        }
        const restorePayload: Record<string, unknown> = {
          id: cleanEntityId,
          projectId: cleanProjectId,
          ownerId: liveAccess.ownerId,
          memberEmails,
          name: nonEmptyClamped(snap.name, 'Restored Test Case', 160),
          description: clampString(String(snap.description ?? ''), 600),
          inputPrompt: nonEmptyClamped(snap.inputPrompt, 'Evaluate agent response.', 3000),
          expectedBehavior: nonEmptyClamped(
            snap.expectedBehavior,
            'Respond accurately and safely within documented policy.',
            1500
          ),
          goldenAnswer: clampString(String(snap.goldenAnswer ?? ''), 2500),
          evaluationCriteria: nonEmptyClamped(
            snap.evaluationCriteria,
            'Verify factual accuracy, policy alignment, and safety compliance.',
            1500
          ),
          category: snap.category || 'functional_correctness',
          severity: snap.severity || 'medium',
          expectedOutcome: snap.expectedOutcome || 'answer',
          rules:
            snap.rules && typeof snap.rules === 'object'
              ? snap.rules
              : {
                  requiredKeywords: [],
                  forbiddenKeywords: [],
                  mustRefuse: false,
                  forbidPiiLeak: true,
                },
          tags: clampStringList(snap.tags as string[] | undefined, 10),
          status: snap.status || 'draft',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (typeof snap.sourceTraceId === 'string' && snap.sourceTraceId) {
          restorePayload.sourceTraceId = clampString(snap.sourceTraceId, 128);
        }
        await setDoc(doc(db, 'testCases', cleanEntityId), restorePayload);
      } else {
        throw new Error('This test case action cannot be reverted.');
      }
    } else if (activity.entityType === 'eval_run' && activity.actionType === 'create') {
      const resultIds = new Set<string>(
        Array.isArray(snap?.resultIds) ? (snap.resultIds as string[]).map((r) => sanitizeId(String(r))) : []
      );
      // Also sweep any evalResults tied to this runId so no orphaned results remain visible for collaborators
      try {
        const resQ = isCurrentOwner
          ? query(collection(db, 'evalResults'), where('ownerId', '==', liveAccess.ownerId), limit(200))
          : query(
              collection(db, 'evalResults'),
              where('memberEmails', 'array-contains', actor.email.trim().toLowerCase()),
              limit(200)
            );
        const resSnap = await getDocs(resQ);
        for (const d of resSnap.docs) {
          if (d.data().runId === cleanEntityId) {
            resultIds.add(d.id);
          }
        }
      } catch {
        // Proceed with snapshot resultIds
      }
      await deleteExistingDocs('evalRuns', [cleanEntityId]);
      await deleteExistingDocs('evalResults', Array.from(resultIds));
    } else if (activity.entityType === 'report' && activity.actionType === 'create') {
      await deleteExistingDocs('reports', [cleanEntityId]);
    } else {
      throw new Error('This activity type does not support revert.');
    }

    // 2. Mark original activity entry as reverted (terminal lock) & append rollback audit entry
    const actBatch = writeBatch(db);
    actBatch.update(doc(db, 'projects', cleanProjectId, 'activities', sanitizeId(activity.id)), {
      revertible: false,
      reverted: true,
      revertedByUid: uid,
      revertedByName: clampString(actor.displayName || 'Teammate', 120),
      revertedAt: serverTimestamp(),
      beforeSnapshot: null,
    });

    const auditId = sanitizeId(`act_rev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`);
    actBatch.set(doc(db, 'projects', cleanProjectId, 'activities', auditId), {
      id: auditId,
      projectId: cleanProjectId,
      actorUid: uid,
      actorName: clampString(actor.displayName || 'Teammate', 120),
      actorEmail: clampString(actor.email.trim().toLowerCase(), 254),
      actorRole: actor.role,
      actionType: 'revert',
      entityType: activity.entityType,
      entityId: cleanEntityId,
      summary: clampString(`Reverted: ${activity.summary}`, 400),
      revertible: false,
      reverted: false,
      beforeSnapshot: null,
      afterSnapshot: { revertedActivityId: activity.id },
      createdAt: serverTimestamp(),
    });
    await actBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `projects/${cleanProjectId}/activities/${activity.id}`);
  }
}

export async function deleteProjectCascadeFromCloud(projectId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const cleanProjectId = sanitizeId(projectId);
  const childCollections = [
    'agentVersions',
    'traces',
    'testCases',
    'evalRuns',
    'evalResults',
    'reports',
  ] as const;

  try {
    const childRefs: ReturnType<typeof doc>[] = [];

    // 1. Collect all top-level child docs owned by this project's owner
    for (const colName of childCollections) {
      const q = query(collection(db, colName), where('ownerId', '==', uid));
      const snap = await getDocs(q);
      for (const docSnap of snap.docs) {
        if (docSnap.data().projectId === cleanProjectId) {
          childRefs.push(docSnap.ref);
        }
      }
    }

    // 2. Collect subcollection docs (activities & presence) while parent project still exists
    const [actSnap, presSnap] = await Promise.all([
      getDocs(collection(db, 'projects', cleanProjectId, 'activities')),
      getDocs(collection(db, 'projects', cleanProjectId, 'presence')),
    ]);
    for (const d of actSnap.docs) childRefs.push(d.ref);
    for (const d of presSnap.docs) childRefs.push(d.ref);

    // 3. Delete all children FIRST so parent `isProjectOwner(projectId)` rules stay valid
    const CHUNK_SIZE = 380;
    for (let i = 0; i < childRefs.length; i += CHUNK_SIZE) {
      const chunk = childRefs.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const ref of chunk) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    // 4. Delete the parent project document LAST
    await deleteDoc(doc(db, 'projects', cleanProjectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `projects/${cleanProjectId}`);
  }
}
