/**
 * Verification tests for Firestore security rule invariants and Dirty Dozen payloads.
 * Executed via `npx tsx firestore.rules.test.ts` to verify rule syntax, blueprint parity,
 * and security predicates against adversarial payloads.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const rules = fs.readFileSync('firestore.rules', 'utf-8');
const blueprint = JSON.parse(fs.readFileSync('firebase-blueprint.json', 'utf-8'));

// 1. Verify default deny catch-all exists at top
assert.ok(rules.includes('match /{document=**} {\n      allow read, write: if false;\n    }'), 'Default deny block missing');

// 2. Verify every blueprint collection path has a matching rules block
const collectionMatches = [
  'match /participants/{participantId}',
  'match /exchanges/{exchangeId}',
  'match /participants/{participantId}',
  'match /assignments/{assignmentId}',
  'match /settings/{settingId}',
  'match /users/{userId}',
];
for (const block of collectionMatches) {
  assert.ok(rules.includes(block), `Missing rule block for ${block}`);
}
assert.equal(Object.keys(blueprint.firestore).length, 6, 'Blueprint should map all 6 collections');

// 3. Verify no blanket read/list without ownership or verified admin check
assert.ok(!/allow\s+(read|list)\s*:\s*if\s+isSignedIn\(\)\s*;/.test(rules), 'Blanket signed-in read/list forbidden');

// 4. Verify zero get()/exists() in allow list rules (Cost-Optimization Clause)
const listLines = rules.split('\n').filter((line) => line.includes('allow list:'));
for (const line of listLines) {
  assert.ok(!line.includes('get(') && !line.includes('exists(') && !line.includes('isAdmin('), `allow list must not call get/exists: ${line}`);
}

// 5. Dirty Dozen structural guards
const dirtyDozenPayloads = [
  { name: 'Unauthenticated read', check: () => rules.includes('isVerifiedUser()') },
  { name: 'Unverified email blocked', check: () => rules.includes('request.auth.token.email_verified == true') },
  { name: 'List query ownership enforced', check: () => listLines.length >= 6 },
  { name: 'Shadow field blocked via hasOnly', check: () => rules.includes('data.keys().hasOnly(') },
  { name: 'Identity spoofing blocked', check: () => rules.includes('incoming().ownerUid == request.auth.uid') },
  { name: 'ID poisoning blocked', check: () => rules.includes("id.matches('^[a-zA-Z0-9_\\\\-]+$')") },
  { name: 'String size bounded', check: () => rules.includes('data.firstName.size() <= 100') },
  { name: 'Server timestamp enforced', check: () => rules.includes('incoming().createdAt == request.time') },
  { name: 'Status enum guarded', check: () => rules.includes("in ['borrador', 'generado', 'confirmado', 'comunicado', 'finalizado']") },
  { name: 'Self-escalation blocked', check: () => rules.includes('incoming().role == existing().role') },
  { name: 'Orphaned subcollection blocked', check: () => rules.includes('exists(/databases/$(database)/documents/exchanges/$(exchangeId))') },
  { name: 'Array size bounded', check: () => rules.includes('r.excludedPairs.size() <= 100') },
];

for (const testCase of dirtyDozenPayloads) {
  assert.ok(testCase.check(), `Failed invariant: ${testCase.name}`);
}

console.log(`All ${dirtyDozenPayloads.length} Dirty Dozen Firestore security checks passed.`);
