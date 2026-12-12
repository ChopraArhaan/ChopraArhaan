import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { sanitizeName, parseIssueAction, applyInteraction, processIssueBatch } from '../src/interact.js';
import { derivePet } from '../src/pet.js';
import { renderCard } from '../src/templates/card.js';
import { validateSvg } from '../src/svg-check.js';

test('sanitizeName allows [A-Za-z0-9 _-] and caps at 20 chars', () => {
  assert.equal(sanitizeName('  Smaug_the-1st!! <script>  '), 'Smaug_the-1st script');
  assert.equal(sanitizeName('A Very Long Dragon Name Here').length, 20);
  assert.equal(sanitizeName('!!!@@@###'), '');
});

test('parseIssueAction allowlists feed, pet, and name', () => {
  assert.deepEqual(parseIssueAction('[dragon:feed] Feed the dragon'), { action: 'feed' });
  assert.deepEqual(parseIssueAction('[dragon:pet] Pet the dragon'), { action: 'pet' });
  assert.deepEqual(parseIssueAction('[dragon:name] Name the dragon', 'Name: Ember-01!'), {
    action: 'name',
    name: 'Ember-01'
  });
  assert.equal(parseIssueAction('Delete the repo'), null);
});

test('applyInteraction restricts to owner unless PET_ALLOW_VISITORS=true', () => {
  const now = new Date('2026-12-02T12:00:00Z');
  const blocked = applyInteraction({
    actor: 'visitor',
    owner: 'ChopraArhaan',
    allowVisitors: false,
    title: '[dragon:feed]',
    state: null,
    now
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'unauthorized');

  const allowed = applyInteraction({
    actor: 'visitor',
    owner: 'ChopraArhaan',
    allowVisitors: true,
    title: '[dragon:feed]',
    state: null,
    now
  });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.state.interactions.fedAt, now.toISOString());
});

test('applyInteraction rate-limits to one interaction per user per hour', () => {
  const t0 = new Date('2026-12-02T12:00:00Z');
  const first = applyInteraction({
    actor: 'ChopraArhaan',
    owner: 'ChopraArhaan',
    title: '[dragon:pet]',
    state: null,
    now: t0
  });
  assert.equal(first.ok, true);

  const t1 = new Date('2026-12-02T12:30:00Z');
  const second = applyInteraction({
    actor: 'ChopraArhaan',
    owner: 'ChopraArhaan',
    title: '[dragon:feed]',
    state: first.state,
    now: t1
  });
  assert.equal(second.ok, false);
  assert.equal(second.reason, 'rate_limited');

  const t2 = new Date('2026-12-02T13:01:00Z');
  const third = applyInteraction({
    actor: 'ChopraArhaan',
    owner: 'ChopraArhaan',
    title: '[dragon:feed]',
    state: first.state,
    now: t2
  });
  assert.equal(third.ok, true);
});

test('hostile inputs: XML/HTML injection, very long names, unicode tricks, unknown actions', async () => {
  // XML/HTML injection stripped by sanitizeName
  const injected = sanitizeName('</text><script>alert(1)</script>');
  assert.ok(!/[<>\/()]/.test(injected));
  assert.ok(injected.length <= 20);

  // Very long name capped at 20 chars
  assert.equal(sanitizeName('Dragon'.repeat(20)).length, 20);

  // Unicode tricks (zero-width space, RTL override, emoji, accents) stripped
  assert.equal(sanitizeName('Dr\u200Bagon\u202E 🔥 élan'), 'Dragon lan');

  // Unknown actions rejected
  assert.equal(parseIssueAction('[dragon:exec] rm -rf /'), null);
  const badAction = applyInteraction({
    actor: 'ChopraArhaan',
    owner: 'ChopraArhaan',
    title: '[dragon:unknown]',
    state: null
  });
  assert.equal(badAction.ok, false);
  assert.equal(badAction.reason, 'invalid_action');

  // Even if petName in state were tampered with raw XML, renderCard escapes it safely
  const fixture = JSON.parse(await fs.readFile('test/fixtures/github-data.json', 'utf8'));
  const now = new Date('2026-12-02T12:00:00Z');
  const pet = derivePet(fixture, { schemaVersion: 1, petName: '</text><script>' }, now);
  const svg = renderCard({ data: fixture, pet, now, timeZone: 'UTC' });
  const check = validateSvg(svg, { maxBytes: 250 * 1024 });
  assert.ok(check.ok, check.errors.join('; '));
  assert.ok(!svg.includes('<script>'));
  assert.ok(svg.includes('&lt;/TEXT&gt;&lt;SCRIPT&gt;') || svg.includes('&lt;/text&gt;&lt;script&gt;'));
});

test('non-owner issue produces polite reply and zero state/SVG change', () => {
  const initialState = {
    schemaVersion: 1,
    generatedAt: '2026-12-10T00:00:00Z',
    login: 'ChopraArhaan',
    petName: 'Vyrak'
  };
  const batch = processIssueBatch({
    issues: [
      {
        number: 42,
        title: '[dragon:feed] Feed the dragon',
        body: '',
        user: { login: 'random-visitor' },
        labels: []
      }
    ],
    owner: 'ChopraArhaan',
    allowVisitors: false,
    state: initialState,
    now: new Date('2026-12-12T12:00:00Z')
  });

  assert.equal(batch.anyApplied, false);
  assert.deepEqual(batch.state, initialState);
  assert.equal(batch.outcomes.length, 1);
  assert.equal(batch.outcomes[0].applied, false);
  assert.equal(batch.outcomes[0].reason, 'unauthorized');
  assert.match(batch.outcomes[0].reply, /Thanks for visiting! Only @ChopraArhaan/);
});

test('processIssueBatch handles two queued dragon issues (title prefix and dragon label)', () => {
  const now = new Date('2026-12-12T12:00:00Z');
  const batch1 = processIssueBatch({
    issues: [
      { number: 11, title: 'Name the dragon', body: 'Name: Crimson', user: { login: 'ChopraArhaan' }, labels: [{ name: 'dragon' }] },
      { number: 10, title: '[dragon:feed] Feed the dragon', body: '', user: { login: 'visitor' }, labels: [] },
      { number: 9, title: 'Unrelated bug report', body: '', user: { login: 'visitor' }, labels: ['bug'] }
    ],
    owner: 'ChopraArhaan',
    allowVisitors: false,
    state: null,
    now
  });

  assert.equal(batch1.anyApplied, true);
  assert.equal(batch1.state.petName, 'Crimson');
  assert.equal(batch1.outcomes.length, 2);
  assert.deepEqual(batch1.outcomes.map((o) => [o.number, o.applied, o.reason]), [
    [10, false, 'unauthorized'],
    [11, true, null]
  ]);

  // Two owner issues in same hour: first applies, second is rate-limited
  const batch2 = processIssueBatch({
    issues: [
      { number: 12, title: '[dragon:feed]', body: '', user: { login: 'ChopraArhaan' }, labels: [] },
      { number: 13, title: '[dragon:pet]', body: '', user: { login: 'ChopraArhaan' }, labels: [] }
    ],
    owner: 'ChopraArhaan',
    allowVisitors: false,
    state: null,
    now
  });
  assert.equal(batch2.anyApplied, true);
  assert.deepEqual(batch2.outcomes.map((o) => [o.number, o.applied, o.reason]), [
    [12, true, null],
    [13, false, 'rate_limited']
  ]);
});
