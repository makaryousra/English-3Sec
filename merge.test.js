/* merge.test.js — v200a progress-merge fix.
   Loads the real xpMergeProg / xpSig / xpNormProg straight out of index.html (no copies), so the
   test fails if the shipped code drifts.
   The bug it guards: the merge used to rebuild the progress object from the eight normalised keys
   only, so every account write silently erased achievements (ach), speaking totals (spk), exam and
   mock history (exams, mocks), assignment results (asg), daily-challenge state (dc, quick, daily,
   dl, dstreak, dbest), SRS bookkeeping (tmisApplied), the placement result (place, placeFirst), the
   running placement test (plr) and the avatar.
   Run: node merge.test.js (repo root) or node tests/merge.test.js */

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const candidates = [path.join(__dirname, 'index.html'), path.join(__dirname, '..', 'index.html'), path.join(__dirname, '..', '..', 'index.html')];
const idxPath = candidates.find(p => fs.existsSync(p));
assert(idxPath, 'could not find index.html next to the test');
const html = fs.readFileSync(idxPath, 'utf8');

const start = html.indexOf('function xpDocTime');
const end = html.indexOf('function xpMergeBlob');
assert(start > 0 && end > start, 'could not locate the xp-guard merge helpers in index.html');
const src = html.slice(start, end);

const g = {};
new Function('g', src + '\ng.xpMergeProg=xpMergeProg;g.xpSig=xpSig;g.xpNormProg=xpNormProg;')(g);
const { xpMergeProg, xpSig } = g;
assert.strictEqual(typeof xpMergeProg, 'function', 'xpMergeProg not found');
assert.strictEqual(typeof xpSig, 'function', 'xpSig not found');

let pass = 0;
function t(name, fn) { fn(); pass++; console.log('ok  ' + name); }

/* A progress object with every field the app writes today (24 keys). */
function fixture() {
  return {
    log: [
      { t: 1797000000000, q: 101, u: 1, c: 'Grammar', ok: 1, xp: 5, k: 'q' },
      { t: 1797000001000, q: 102, u: 1, c: 'Grammar', ok: 0, xp: 0, k: 'q' }
    ],
    xp: 100, best: 4, cur: 2,
    days: { '2027-1-1': 3 },
    last: 1797000001000,
    note: 'teacher note',
    led: { q: ['101', '102'], rw: [], tr: [], g: [] },
    place: { t: 1796000000000, tot: 62, cefr: 'B1', sk: { g: [8, 10] }, wu: [3, 5], est: 3.4 },
    placeFirst: { t: 1795000000000, tot: 48, cefr: 'A2', sk: { g: [5, 10] } },
    plr: { seed: 7, i: 3, t: 1796000001000, fp: '12-abc', last: 'r:1:3' },
    avatar: 'P21',
    ach: { t: 2, title: 'Second Wind', at: 1796000000000, list: [{ n: 1, title: 'Full Sweep', at: 1795000000000 }, { n: 2, title: 'Second Wind', at: 1796000000000 }], round: 3, ar: 3 },
    spk: { n: 12, sum: 340, sets: 4, self: 2, best: 88, cf: { v: 3, f: 2, s: 1, last: 1796000000000 } },
    dc: { d: '2027-1-1', f: { w: 1, s: 1 }, x: 1 },
    quick: { date: '2027-1-1', score: 4, n: 5 },
    daily: { date: '2027-1-1', score: 8, n: 10 },
    dl: { '2027-1-1': { s: 8, n: 10 } },
    dstreak: 5, dbest: 9,
    mocks: [{ t: 1796000000000, score: 40, n: 50, pct: 80, secs: 1200 }],
    asg: { a1: { score: 10, n: 12, t: 1796000000000, late: 0 } },
    exams: [{ t: 1796000000000, score: 30, max: 40, pct: 75, secs: 900 }],
    tmisApplied: ['q1', 'q2']
  };
}
const KEYS = Object.keys(fixture());
assert.strictEqual(KEYS.length, 24, 'fixture must have 24 keys');

function clone(o) { return JSON.parse(JSON.stringify(o)); }

/* ---------- 1. every key survives, both ways round ---------- */
t('stored-wins merge keeps all 24 keys', () => {
  const stored = fixture(); stored.xp = 500;
  const local = fixture(); local.xp = 100;
  const out = xpMergeProg(stored, local).prog;
  const missing = KEYS.filter(k => !(k in out));
  assert.deepStrictEqual(missing, [], 'lost keys: ' + missing.join(','));
  assert.strictEqual(Object.keys(out).length >= 24, true);
});
t('local-wins merge keeps all 24 keys', () => {
  const stored = fixture(); stored.xp = 100;
  const local = fixture(); local.xp = 500;
  const out = xpMergeProg(stored, local).prog;
  const missing = KEYS.filter(k => !(k in out));
  assert.deepStrictEqual(missing, [], 'lost keys: ' + missing.join(','));
});
t('a merge with an empty side keeps the other side whole', () => {
  const full = fixture();
  for (const out of [xpMergeProg(full, {}).prog, xpMergeProg({}, full).prog]) {
    const missing = KEYS.filter(k => !(k in out));
    assert.deepStrictEqual(missing, [], 'lost keys: ' + missing.join(','));
  }
});
t('a merge of two junk values still returns an object', () => {
  for (const out of [xpMergeProg(null, undefined).prog, xpMergeProg('x', 5).prog, xpMergeProg([], []).prog]) {
    assert.ok(out && typeof out === 'object' && !Array.isArray(out));
    assert.ok('xp' in out && 'log' in out);
  }
});

/* ---------- 2. the managed fields still behave ---------- */
t('xp is the sum of the two logs, no answer paid twice', () => {
  const stored = fixture();
  stored.log = [{ t: 1797000000000, q: 101, u: 1, c: 'Grammar', ok: 1, xp: 5, k: 'q' }, { t: 1797000002000, q: 102, u: 1, c: 'Grammar', ok: 1, xp: 5, k: 'q' }];
  stored.xp = 10; stored.last = 1797000002000;
  const local = clone(stored);
  local.log = [{ t: 1797000000000, q: 101, u: 1, c: 'Grammar', ok: 1, xp: 5, k: 'q' }, { t: 1797000001500, q: 103, u: 1, c: 'Grammar', ok: 1, xp: 5, k: 'q' }];
  local.last = 1797000001500;
  const m = xpMergeProg(stored, local);
  assert.strictEqual(m.added, 1, 'the second device\'s answer is added once');
  assert.strictEqual(m.addedXp, 5, 'and paid once');
  assert.strictEqual(m.prog.xp, 15);
  assert.strictEqual(m.prog.log.length, 3);
  const again = xpMergeProg(m.prog, m.prog);
  assert.strictEqual(again.addedXp, 0, 'merging the same data again pays nothing');
  assert.strictEqual(again.prog.xp, 15);
});
t('best is the max, days and led are unioned, note comes from the base', () => {
  const stored = fixture(); stored.best = 9; stored.note = 'stored note';
  const local = fixture(); local.best = 4; local.note = 'local note';
  local.days['2027-1-2'] = 2;
  local.led.q.push('103');
  const out = xpMergeProg(stored, local).prog;
  assert.strictEqual(out.best, 9);
  assert.strictEqual(out.note, 'stored note');
  assert.strictEqual(out.days['2027-1-1'], 3);
  assert.strictEqual(out.days['2027-1-2'], 2);
  assert.deepStrictEqual(out.led.q.slice().sort(), ['101', '102', '103']);
});

/* ---------- 3. the four per-key rules ---------- */
t('place: the newer result wins, placeFirst keeps the older', () => {
  const stored = fixture();
  const local = fixture();
  local.place = { t: 1799000000000, tot: 71, cefr: 'B2', sk: {} };
  local.placeFirst = { t: 1799000000000, tot: 71, cefr: 'B2' };
  const out = xpMergeProg(stored, local).prog;
  assert.strictEqual(out.place.tot, 71, 'newer place wins');
  assert.strictEqual(out.placeFirst.tot, 48, 'first placement result is kept');
});
t('plr: the newer running test wins, and a finished marker is not lost', () => {
  const stored = fixture();
  const local = fixture();
  local.plr = { seed: 7, i: 9, t: 1799000000000, fp: '20-xyz', last: 'r:2:1' };
  assert.strictEqual(xpMergeProg(stored, local).prog.plr.i, 9);
  const done = fixture(); done.plr = { done: 1, t: 1799000000000 };
  assert.strictEqual(xpMergeProg(fixture(), done).prog.plr.done, 1);
});
t('avatar: this device wins when both have one', () => {
  const a = fixture(); a.avatar = 'P21';
  const b = fixture(); b.avatar = 'P07';
  assert.strictEqual(xpMergeProg(a, b).prog.avatar, 'P07', 'the second argument is this device');
  assert.strictEqual(xpMergeProg(b, a).prog.avatar, 'P21', 'and it wins the other way round too');
  const none = fixture(); delete none.avatar;
  assert.strictEqual(xpMergeProg(a, none).prog.avatar, 'P21', 'the only avatar is kept');
});

/* ---------- 4. the signature notices preserved fields ---------- */
t('a field only one side holds is kept, whichever side that is', () => {
  const withSpk = fixture();
  const noSpk = fixture(); delete noSpk.spk;
  assert.ok(xpMergeProg(withSpk, noSpk).prog.spk, 'kept when only the stored copy has it');
  assert.ok(xpMergeProg(noSpk, withSpk).prog.spk, 'kept when only this device has it');
  const noExams = fixture(); delete noExams.exams;
  assert.ok(Array.isArray(xpMergeProg(noExams, withSpk).prog.exams), 'exam history survives the same way');
});
t('an achievement earned without any XP change survives the sync', () => {
  // the real case: checkAward adds an achievement and no XP, so both copies tie on xp and last t
  const stored = fixture();
  const local = clone(stored);
  local.ach = { t: 3, title: 'Grand Sweep', at: 1798000000000, list: [{ n: 1, title: 'Full Sweep', at: 1795000000000 }, { n: 2, title: 'Second Wind', at: 1796000000000 }, { n: 3, title: 'Grand Sweep', at: 1798000000000 }], round: 4, ar: 4 };
  const m = xpMergeProg(stored, local);
  assert.strictEqual(m.prog.ach.list.length, 3, 'the new trophy is kept');
  assert.strictEqual(m.prog.ach.title, 'Grand Sweep');
  assert.notStrictEqual(xpSig(m.prog), xpSig(stored), 'and it triggers the write');
});
t('xpSig changes when a preserved field changes', () => {
  const a = fixture();
  const b = clone(a); b.ach.list.push({ n: 3, title: 'Grand Sweep', at: 1798000000000 });
  assert.notStrictEqual(xpSig(a), xpSig(b), 'a new achievement must trigger a write');
  const c = clone(a); c.spk.sets = 9;
  assert.notStrictEqual(xpSig(a), xpSig(c), 'speaking totals must trigger a write');
  const d = clone(a); d.exams.push({ t: 1798000000000, score: 10, max: 10, pct: 100 });
  assert.notStrictEqual(xpSig(a), xpSig(d), 'a new exam must trigger a write');
  const e = clone(a); e.asg.a2 = { score: 1, n: 2, t: 1798000000000 };
  assert.notStrictEqual(xpSig(a), xpSig(e), 'an assignment result must trigger a write');
});
t('xpSig is stable for the same data in a different key order', () => {
  const a = fixture();
  const b = {};
  Object.keys(a).reverse().forEach(k => { b[k] = clone(a[k]); });
  assert.strictEqual(xpSig(a), xpSig(b), 'key order alone must not cause a write');
});
t('a merge that only added an achievement changes the signature of what would be written', () => {
  const stored = fixture();
  const local = clone(stored);
  local.ach.list.push({ n: 3, title: 'Grand Sweep', at: 1798000000000 });
  const m = xpMergeProg(stored, local);
  assert.notStrictEqual(xpSig(m.prog), xpSig(stored), 'the write must happen');
  assert.strictEqual(m.prog.ach.list.length, 3);
});
t('an unchanged copy keeps the same signature (no pointless write)', () => {
  const a = fixture();
  const m = xpMergeProg(a, clone(a));
  assert.strictEqual(xpSig(m.prog), xpSig(a));
});

console.log('\n' + pass + ' tests passed');
