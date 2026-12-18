import { signOut, type User } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { auth, db, handleFirestoreError, OperationType } from "../firebase.ts";
import {
  buildJobTrackerDocId,
  buildJobTrackerKey,
  getTodayDateInputValue,
  isTrackerStatus,
  isValidDateString,
  sanitizeTrackerString,
  sanitizeTrackerUrl,
  TRACKER_LIMITS,
  type TrackedJob,
  type TrackerStatus,
} from "../utils/tracker.ts";

const ensuredUserDocs = new Map<string, Promise<void>>();
const MAX_TRACKED_JOBS_QUERY = 500;
const DELETE_BATCH_SIZE = 400;

export function clearEnsuredUserCache(uid?: string): void {
  if (!uid) {
    ensuredUserDocs.clear();
    return;
  }
  for (const key of ensuredUserDocs.keys()) {
    if (key.startsWith(`${uid}::`)) {
      ensuredUserDocs.delete(key);
    }
  }
}

function timestampToMs(value: unknown, fallback: number): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (
    value &&
    typeof value === "object" &&
    "toMillis" in value &&
    typeof (value as { toMillis: unknown }).toMillis === "function"
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  return fallback;
}

function parseTrackedJobDoc(id: string, data: Record<string, unknown>): TrackedJob | null {
  const userId = typeof data.userId === "string" ? data.userId : "";
  const jobKey = typeof data.jobKey === "string" ? data.jobKey : "";
  const company = typeof data.company === "string" ? data.company : "";
  const title = typeof data.title === "string" ? data.title : "";
  if (!userId || !jobKey || !company || !title || !isTrackerStatus(data.status)) {
    return null;
  }
  const now = Date.now();
  return {
    id,
    userId,
    jobKey,
    company,
    title,
    location: typeof data.location === "string" ? data.location : "",
    applyLink: sanitizeTrackerUrl(typeof data.applyLink === "string" ? data.applyLink : ""),
    sourceUrl: sanitizeTrackerUrl(typeof data.sourceUrl === "string" ? data.sourceUrl : ""),
    source: typeof data.source === "string" ? data.source : "",
    status: data.status,
    date: typeof data.date === "string" && isValidDateString(data.date) ? data.date : "",
    notes: typeof data.notes === "string" ? data.notes : "",
    createdAtMs: timestampToMs(data.createdAt, now),
    updatedAtMs: timestampToMs(data.updatedAt, now),
  };
}

/**
 * Ensures the minimal /users/{uid} account root document exists.
 * Stores strictly uid, verified email, and timestamps — never resumes or profile data.
 */
export async function ensureUserAccountDoc(user: User): Promise<void> {
  const email = sanitizeTrackerString(user.email, TRACKER_LIMITS.email);
  if (!email) {
    throw new Error("Your Google account did not provide an email address.");
  }
  const cacheKey = `${user.uid}::${email}`;
  const inFlight = ensuredUserDocs.get(cacheKey);
  if (inFlight) return inFlight;

  const task = (async () => {
    const path = `users/${user.uid}`;
    const userRef = doc(db, "users", user.uid);
    let snap;
    try {
      snap = await getDoc(userRef);
    } catch (error) {
      ensuredUserDocs.delete(cacheKey);
      handleFirestoreError(error, OperationType.GET, path);
    }

    if (!snap.exists()) {
      try {
        await setDoc(userRef, {
          uid: user.uid,
          email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        ensuredUserDocs.delete(cacheKey);
        handleFirestoreError(error, OperationType.CREATE, path);
      }
      return;
    }

    const existingEmail = typeof snap.data().email === "string" ? snap.data().email : "";
    if (existingEmail !== email) {
      try {
        await updateDoc(userRef, {
          email,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        ensuredUserDocs.delete(cacheKey);
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  })();

  ensuredUserDocs.set(cacheKey, task);
  return task;
}

export function subscribeToTrackedJobs(
  uid: string,
  onData: (jobs: TrackedJob[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}/trackedJobs`;
  const jobsQuery = query(
    collection(db, "users", uid, "trackedJobs"),
    where("userId", "==", uid),
    limit(MAX_TRACKED_JOBS_QUERY)
  );

  return onSnapshot(
    jobsQuery,
    (snapshot) => {
      const items: TrackedJob[] = [];
      snapshot.forEach((docSnap) => {
        const parsed = parseTrackedJobDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
        if (parsed) items.push(parsed);
      });
      items.sort((a, b) => b.updatedAtMs - a.updatedAtMs || b.createdAtMs - a.createdAtMs);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export interface UpsertTrackedJobInput {
  company: string;
  title: string;
  location: string;
  applyLink?: string | null;
  sourceUrl?: string | null;
  source?: string | null;
  status: TrackerStatus;
  date?: string;
  notes?: string;
}

export async function upsertTrackedJob(
  user: User,
  input: UpsertTrackedJobInput
): Promise<TrackedJob> {
  await ensureUserAccountDoc(user);

  const company = sanitizeTrackerString(input.company, TRACKER_LIMITS.company) || "Unknown company";
  const title = sanitizeTrackerString(input.title, TRACKER_LIMITS.title) || "Untitled role";
  const location = sanitizeTrackerString(input.location, TRACKER_LIMITS.location);
  const applyLink = sanitizeTrackerUrl(input.applyLink);
  const sourceUrl = sanitizeTrackerUrl(input.sourceUrl);
  const source = sanitizeTrackerString(input.source, TRACKER_LIMITS.source);
  const jobKey = buildJobTrackerKey(company, title, location);
  const docId = buildJobTrackerDocId(jobKey);
  const path = `users/${user.uid}/trackedJobs/${docId}`;
  const jobRef = doc(db, "users", user.uid, "trackedJobs", docId);

  const providedDate =
    typeof input.date === "string" && isValidDateString(input.date.trim())
      ? input.date.trim()
      : "";

  let existingSnap;
  try {
    existingSnap = await getDoc(jobRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  const nowMs = Date.now();

  if (!existingSnap.exists()) {
    const resolvedDate =
      input.status === "Applied" ? providedDate || getTodayDateInputValue() : providedDate;
    const notes = sanitizeTrackerString(input.notes, TRACKER_LIMITS.notes);
    try {
      await setDoc(jobRef, {
        userId: user.uid,
        jobKey,
        company,
        title,
        location,
        applyLink,
        sourceUrl,
        source,
        status: input.status,
        date: resolvedDate,
        notes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    return {
      id: docId,
      userId: user.uid,
      jobKey,
      company,
      title,
      location,
      applyLink,
      sourceUrl,
      source,
      status: input.status,
      date: resolvedDate,
      notes,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };
  }

  const existingData = existingSnap.data() as Record<string, unknown>;
  const existingDate =
    typeof existingData.date === "string" && isValidDateString(existingData.date)
      ? existingData.date
      : "";
  const existingNotes = typeof existingData.notes === "string" ? existingData.notes : "";
  const resolvedDate =
    input.status === "Applied"
      ? providedDate || existingDate || getTodayDateInputValue()
      : input.date !== undefined
        ? providedDate
        : existingDate;

  const updatePayload: Record<string, unknown> = {
    status: input.status,
    updatedAt: serverTimestamp(),
  };
  if (resolvedDate !== existingDate) {
    updatePayload.date = resolvedDate;
  }
  const nextNotes =
    input.notes !== undefined
      ? sanitizeTrackerString(input.notes, TRACKER_LIMITS.notes)
      : existingNotes;
  if (input.notes !== undefined && nextNotes !== existingNotes) {
    updatePayload.notes = nextNotes;
  }

  try {
    await updateDoc(jobRef, updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  return {
    id: docId,
    userId: user.uid,
    jobKey,
    company: typeof existingData.company === "string" ? existingData.company : company,
    title: typeof existingData.title === "string" ? existingData.title : title,
    location: typeof existingData.location === "string" ? existingData.location : location,
    applyLink: sanitizeTrackerUrl(
      typeof existingData.applyLink === "string" ? existingData.applyLink : applyLink
    ),
    sourceUrl: sanitizeTrackerUrl(
      typeof existingData.sourceUrl === "string" ? existingData.sourceUrl : sourceUrl
    ),
    source: typeof existingData.source === "string" ? existingData.source : source,
    status: input.status,
    date: resolvedDate,
    notes: nextNotes,
    createdAtMs: timestampToMs(existingData.createdAt, nowMs),
    updatedAtMs: nowMs,
  };
}

export async function updateTrackedJobStatusAndDate(
  user: User,
  id: string,
  status: TrackerStatus,
  date: string
): Promise<void> {
  const path = `users/${user.uid}/trackedJobs/${id}`;
  const cleanDate = isValidDateString(date.trim()) ? date.trim() : "";
  const resolvedDate = status === "Applied" ? cleanDate || getTodayDateInputValue() : cleanDate;
  try {
    await updateDoc(doc(db, "users", user.uid, "trackedJobs", id), {
      status,
      date: resolvedDate,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTrackedJobNotes(
  user: User,
  id: string,
  notes: string
): Promise<void> {
  const path = `users/${user.uid}/trackedJobs/${id}`;
  const cleanNotes = sanitizeTrackerString(notes, TRACKER_LIMITS.notes);
  try {
    await updateDoc(doc(db, "users", user.uid, "trackedJobs", id), {
      notes: cleanNotes,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTrackedJob(user: User, id: string): Promise<void> {
  const path = `users/${user.uid}/trackedJobs/${id}`;
  try {
    await deleteDoc(doc(db, "users", user.uid, "trackedJobs", id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Deletes every tracked job document for the user, then deletes /users/{uid},
 * then signs the user out.
 */
export async function deleteAllUserData(user: User): Promise<void> {
  const uid = user.uid;
  const collectionPath = `users/${uid}/trackedJobs`;

  while (true) {
    let snap;
    try {
      snap = await getDocs(
        query(
          collection(db, "users", uid, "trackedJobs"),
          where("userId", "==", uid),
          limit(DELETE_BATCH_SIZE)
        )
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, collectionPath);
    }

    if (snap.empty) break;

    const batch = writeBatch(db);
    snap.forEach((docSnap) => {
      batch.delete(docSnap.ref);
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, collectionPath);
    }

    if (snap.size < DELETE_BATCH_SIZE) break;
  }

  const userPath = `users/${uid}`;
  try {
    await deleteDoc(doc(db, "users", uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, userPath);
  }

  clearEnsuredUserCache(uid);
  await signOut(auth);
}
