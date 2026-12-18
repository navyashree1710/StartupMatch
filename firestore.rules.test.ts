import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildJobTrackerDocId,
  buildJobTrackerKey,
  TRACKER_LIMITS,
  TRACKER_STATUSES,
  isValidDateString,
  sanitizeTrackerUrl,
  sanitizeTrackerString,
} from "./src/utils/tracker.ts";

/**
 * Verifies Phase 0 "Dirty Dozen" payload invariants, validation synchronicity
 * between firebase-blueprint.json, firestore.rules, and src/utils/tracker.ts,
 * and ensures no privacy-disallowed fields can enter stored payloads.
 */
const ROOT = process.cwd();
const blueprint = JSON.parse(fs.readFileSync(path.join(ROOT, "firebase-blueprint.json"), "utf8"));
const rules = fs.readFileSync(path.join(ROOT, "firestore.rules"), "utf8");

const VALID_JOB_ID = buildJobTrackerDocId(
  buildJobTrackerKey("Acme Labs", "Software Engineer", "Bengaluru, India")
);

const ALLOWED_USER_KEYS = new Set(["uid", "email", "createdAt", "updatedAt"]);
const ALLOWED_TRACKED_KEYS = new Set([
  "userId",
  "jobKey",
  "company",
  "title",
  "location",
  "applyLink",
  "sourceUrl",
  "source",
  "status",
  "date",
  "notes",
  "createdAt",
  "updatedAt",
]);

function checkSync() {
  // 1. Blueprint entity limits match TypeScript constants verbatim.
  const trackedProps = blueprint.entities.TrackedJob.properties;
  assert.equal(trackedProps.company.maxLength, TRACKER_LIMITS.company);
  assert.equal(trackedProps.title.maxLength, TRACKER_LIMITS.title);
  assert.equal(trackedProps.location.maxLength, TRACKER_LIMITS.location);
  assert.equal(trackedProps.applyLink.maxLength, TRACKER_LIMITS.applyLink);
  assert.equal(trackedProps.sourceUrl.maxLength, TRACKER_LIMITS.sourceUrl);
  assert.equal(trackedProps.source.maxLength, TRACKER_LIMITS.source);
  assert.equal(trackedProps.jobKey.maxLength, TRACKER_LIMITS.jobKey);
  assert.equal(trackedProps.notes.maxLength, TRACKER_LIMITS.notes);
  assert.equal(trackedProps.date.maxLength, TRACKER_LIMITS.date);
  assert.equal(trackedProps.userId.maxLength, TRACKER_LIMITS.userId);
  assert.deepEqual(trackedProps.status.enum, [...TRACKER_STATUSES]);

  // 2. Rules contain the exact maxLength integers and required security gates.
  assert.match(rules, /rules_version\s*=\s*'2';/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  assert.match(rules, /allow list:\s*if false;/);
  assert.match(rules, /email_verified == true/);
  assert.match(rules, /isValidUserAccount\(/);
  assert.match(rules, /isValidTrackedJob\(/);
  assert.match(rules, /request\.time/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly/);
  assert.match(rules, /resource\.data\.userId == request\.auth\.uid|existing\(\)\.userId == request\.auth\.uid/);
  for (const limit of [160, 200, 400, 2048, 100, 2000, 128, 254]) {
    assert.ok(rules.includes(`<= ${limit}`), `Expected firestore.rules to enforce <= ${limit}`);
  }
}

interface SimAuth {
  uid: string;
  email: string;
  email_verified: boolean;
}

const SERVER_TIME = "SERVER_TIMESTAMP";
const ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const JOB_DOC_ID_RE = /^job_[0-9a-f]{48}$/;
const DATE_RE = /^(|\d{4}-\d{2}-\d{2})$/;
const URL_RE = /^(|https?:\/\/.+)$/;

function isValidUserPayload(
  auth: SimAuth | null,
  pathUid: string,
  data: Record<string, unknown>
): boolean {
  if (!auth || !auth.email_verified) return false;
  if (!ID_RE.test(pathUid) || auth.uid !== pathUid) return false;
  const keys = Object.keys(data);
  if (keys.length !== ALLOWED_USER_KEYS.size || !keys.every((k) => ALLOWED_USER_KEYS.has(k))) {
    return false;
  }
  if (data.uid !== auth.uid || data.email !== auth.email) return false;
  if (typeof data.email !== "string" || data.email.length < 3 || data.email.length > 254) return false;
  if (data.createdAt !== SERVER_TIME || data.updatedAt !== SERVER_TIME) return false;
  return true;
}

function isValidTrackedCreate(
  auth: SimAuth | null,
  pathUid: string,
  jobId: string,
  data: Record<string, unknown>,
  parentExists = true
): boolean {
  if (!auth || !auth.email_verified || !parentExists) return false;
  if (!ID_RE.test(pathUid) || !JOB_DOC_ID_RE.test(jobId) || auth.uid !== pathUid) return false;
  const keys = Object.keys(data);
  if (keys.length !== ALLOWED_TRACKED_KEYS.size || !keys.every((k) => ALLOWED_TRACKED_KEYS.has(k))) {
    return false;
  }
  if (data.userId !== auth.uid) return false;
  if (typeof data.jobKey !== "string" || data.jobKey.length < 1 || data.jobKey.length > 400) return false;
  if (typeof data.company !== "string" || data.company.length < 1 || data.company.length > 160) return false;
  if (typeof data.title !== "string" || data.title.length < 1 || data.title.length > 200) return false;
  if (typeof data.location !== "string" || data.location.length > 160) return false;
  if (typeof data.applyLink !== "string" || data.applyLink.length > 2048 || !URL_RE.test(data.applyLink)) return false;
  if (typeof data.sourceUrl !== "string" || data.sourceUrl.length > 2048 || !URL_RE.test(data.sourceUrl)) return false;
  if (typeof data.source !== "string" || data.source.length > 100) return false;
  if (typeof data.status !== "string" || !(TRACKER_STATUSES as readonly string[]).includes(data.status)) return false;
  if (typeof data.date !== "string" || data.date.length > 10 || !DATE_RE.test(data.date)) return false;
  if (data.status === "Applied" && data.date === "") return false;
  if (typeof data.notes !== "string" || data.notes.length > 2000) return false;
  if (data.createdAt !== SERVER_TIME || data.updatedAt !== SERVER_TIME) return false;
  return true;
}

function checkDirtyDozen() {
  const alice: SimAuth = { uid: "alice_123", email: "alice@example.com", email_verified: true };
  const unverified: SimAuth = { uid: "alice_123", email: "alice@example.com", email_verified: false };
  const baseTracked = {
    userId: alice.uid,
    jobKey: buildJobTrackerKey("Acme Labs", "Software Engineer", "Bengaluru, India"),
    company: "Acme Labs",
    title: "Software Engineer",
    location: "Bengaluru, India",
    applyLink: "https://acme.example.com/apply",
    sourceUrl: "https://acme.example.com/jobs/1",
    source: "Greenhouse",
    status: "Applied",
    date: "2026-12-18",
    notes: "Sent application.",
    createdAt: SERVER_TIME,
    updatedAt: SERVER_TIME,
  };

  assert.equal(isValidTrackedCreate(alice, alice.uid, VALID_JOB_ID, baseTracked), true);

  // 1. Unauthenticated
  assert.equal(isValidTrackedCreate(null, alice.uid, VALID_JOB_ID, baseTracked), false);
  // 2. Cross-user path
  assert.equal(isValidTrackedCreate(alice, "bob_456", VALID_JOB_ID, baseTracked), false);
  // 3. Unverified email
  assert.equal(
    isValidUserPayload(unverified, alice.uid, {
      uid: alice.uid,
      email: alice.email,
      createdAt: SERVER_TIME,
      updatedAt: SERVER_TIME,
    }),
    false
  );
  // 4. Email spoofing
  assert.equal(
    isValidUserPayload(alice, alice.uid, {
      uid: alice.uid,
      email: "victim@example.com",
      createdAt: SERVER_TIME,
      updatedAt: SERVER_TIME,
    }),
    false
  );
  // 5. Shadow field on UserAccount (resumeText)
  assert.equal(
    isValidUserPayload(alice, alice.uid, {
      uid: alice.uid,
      email: alice.email,
      createdAt: SERVER_TIME,
      updatedAt: SERVER_TIME,
      resumeText: "secret resume",
    }),
    false
  );
  // 6. Shadow field on TrackedJob (githubUrl)
  assert.equal(
    isValidTrackedCreate(alice, alice.uid, VALID_JOB_ID, {
      ...baseTracked,
      githubUrl: "https://github.com/alice",
    }),
    false
  );
  // 7. Identity spoofing (userId != auth.uid)
  assert.equal(
    isValidTrackedCreate(alice, alice.uid, VALID_JOB_ID, { ...baseTracked, userId: "bob_456" }),
    false
  );
  // 8. Orphaned subcollection (parent user missing)
  assert.equal(isValidTrackedCreate(alice, alice.uid, VALID_JOB_ID, baseTracked, false), false);
  // 9. Forged client timestamp
  assert.equal(
    isValidTrackedCreate(alice, alice.uid, VALID_JOB_ID, {
      ...baseTracked,
      createdAt: "2020-01-01T00:00:00Z",
    }),
    false
  );
  // 10. Invalid status
  assert.equal(
    isValidTrackedCreate(alice, alice.uid, VALID_JOB_ID, { ...baseTracked, status: "Hired" }),
    false
  );
  // 11. XSS URL + Applied without date
  assert.equal(
    isValidTrackedCreate(alice, alice.uid, VALID_JOB_ID, {
      ...baseTracked,
      applyLink: "javascript:alert(1)",
    }),
    false
  );
  assert.equal(
    isValidTrackedCreate(alice, alice.uid, VALID_JOB_ID, { ...baseTracked, date: "" }),
    false
  );
  // 12. Oversized notes & bad doc ID
  assert.equal(
    isValidTrackedCreate(alice, alice.uid, VALID_JOB_ID, {
      ...baseTracked,
      notes: "x".repeat(2001),
    }),
    false
  );
  assert.equal(
    isValidTrackedCreate(alice, alice.uid, "a".repeat(200), baseTracked),
    false
  );

  // Sanitizer guarantees outgoing payloads obey blueprint
  assert.equal(sanitizeTrackerUrl("javascript:alert(1)"), "");
  assert.equal(sanitizeTrackerUrl("https://example.com/job"), "https://example.com/job");
  assert.equal(sanitizeTrackerString("a".repeat(3000), 2000).length, 2000);
  assert.equal(isValidDateString("2026-12-18"), true);
  assert.equal(isValidDateString("2026-02-31"), false);
  assert.equal(isValidDateString("not-a-date"), false);

  // Normalized key matches across whitespace/case differences
  assert.equal(
    buildJobTrackerKey("  Acme Labs ", "Software  Engineer", "Bengaluru, INDIA "),
    buildJobTrackerKey("acme labs", "software engineer", "bengaluru, india")
  );
  assert.match(VALID_JOB_ID, JOB_DOC_ID_RE);
}

checkSync();
checkDirtyDozen();
console.log("firestore.rules.test.ts PASSED");
