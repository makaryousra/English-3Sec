/* tests/placement.test.js — v200 placement fixes.
   Loads the shipped pure helpers straight out of index.html (no copies), so the test
   fails if the real code drifts from the expected behaviour.
   Run: node tests/placement.test.js (or node placement.test.js from the repo root) */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const idxPath = fs.existsSync(path.join(__dirname, '..', 'index.html'))
  ? path.join(__dirname, '..', 'index.html')
  : path.join(__dirname, 'index.html');
const html = fs.readFileSync(idxPath, 'utf8');
const start = html.indexOf('/* v200: the A1-C1 level');
const end = html.indexOf('const STEP=');
assert(start > 0 && end > start, 'could not locate the v200 placement helpers in index.html');
const helpers = html.slice(start, end);

const SK = [['g', 'Grammar', 12], ['v', 'Vocabulary', 10], ['r', 'Reading', 8], ['l', 'Listening', 8], ['w', 'Writing skills', 6], ['s', 'Speaking', 6]];
const mod = { exports: {} };
new Function('module', 'SK', helpers + '\nmodule.exports={cefrFromTot,placeResume,placeCount,itemFp,placeItemKey,CEFR_BANDS};')(mod, SK);
const { cefrFromTot, placeResume, placeCount, itemFp, placeItemKey } = mod.exports;

let pass = 0;
function t(name, fn) { fn(); pass++; console.log('ok  ' + name); }

/* ---------- a) level from the score ---------- */
t('bands: A1 below 40', () => {
  for (const v of [0, 1, 25, 39]) assert.strictEqual(cefrFromTot(v), 'A1', 'tot ' + v);
});
t('bands: A2 40-54', () => {
  for (const v of [40, 45, 50, 54]) assert.strictEqual(cefrFromTot(v), 'A2', 'tot ' + v);
});
t('bands: B1 55-69', () => {
  for (const v of [55, 60, 65, 69]) assert.strictEqual(cefrFromTot(v), 'B1', 'tot ' + v);
});
t('bands: B2 70-84', () => {
  for (const v of [70, 77, 84]) assert.strictEqual(cefrFromTot(v), 'B2', 'tot ' + v);
});
t('bands: C1 85-100', () => {
  for (const v of [85, 90, 100]) assert.strictEqual(cefrFromTot(v), 'C1', 'tot ' + v);
});
t('worked examples out of 50 items', () => {
  assert.strictEqual(cefrFromTot(Math.round(20 / 50 * 100)), 'A2'); // 40%
  assert.strictEqual(cefrFromTot(Math.round(30 / 50 * 100)), 'B1'); // 60%
  assert.strictEqual(cefrFromTot(Math.round(43 / 50 * 100)), 'C1'); // 86%
});
t('rubbish input never throws and never returns a fake C1', () => {
  for (const v of [undefined, null, NaN, '', 'x', -20, 1000]) {
    const got = cefrFromTot(v);
    assert.ok(['A1', 'A2', 'B1', 'B2', 'C1'].includes(got), 'got ' + got);
  }
  assert.strictEqual(cefrFromTot(1000), 'C1');
  assert.strictEqual(cefrFromTot(-5), 'A1');
});

/* ---------- b) speaking self-report is unmeasured ---------- */
const fs6 = [];
for (const sk of ['g', 'v', 'r', 'l', 'w', 's']) for (let i = 0; i < 2; i++) fs6.push({ sk, it: { q: { id: sk + i } } });
t('self-checked speaking is not counted correct and not in the denominator', () => {
  const ans = { 0: 1, 1: 0, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1, 9: 1, 10: -1, 11: -1 };
  const c = placeCount(fs6, ans);
  assert.strictEqual(c.un.s, 2, 'speaking should be unmeasured');
  assert.strictEqual(c.n.s, 0, 'speaking must not enter the denominator');
  assert.strictEqual(c.sc.s, 0);
  const total = Object.keys(c.n).reduce((a, k) => a + c.n[k], 0);
  assert.strictEqual(total, 10, 'overall is out of the measured items only');
});
t('measured speaking still counts', () => {
  const c = placeCount(fs6, { 10: 1, 11: 0 });
  assert.strictEqual(c.n.s, 2);
  assert.strictEqual(c.sc.s, 1);
  assert.strictEqual(c.un.s, 0);
});
t('a wrong answer is wrong, not unmeasured', () => {
  const c = placeCount(fs6, { 0: 0 });
  assert.strictEqual(c.n.g, 2, 'both grammar items stay in the denominator (an unanswered item is wrong, as before)');
  assert.strictEqual(c.sc.g, 0);
  assert.strictEqual(c.un.g, 0);
});

/* ---------- c) resume ---------- */
const items = [
  { sk: 'g', it: { q: { id: 101 } } },
  { sk: 'g', it: { q: { id: 102 } } },
  { sk: 'r', it: { p: { id: 'p1' }, qs: [{ q: 'a' }] }, qi: 0 },
  { sk: 'r', it: { p: { id: 'p1' }, qs: [{ q: 'a' }] }, qi: 1 }
];
const T = { f: items };
const fp = itemFp(T);
t('fingerprint is stable for the same item list', () => {
  assert.strictEqual(itemFp({ f: items.slice() }), fp);
  assert.ok(fp.length > 2);
});
t('fingerprint changes when the rebuilt test changes', () => {
  const other = { f: items.slice(0, 3).concat([{ sk: 'r', it: { p: { id: 'p2' }, qs: [{ q: 'b' }] }, qi: 1 }]) };
  assert.notStrictEqual(itemFp(other), fp);
  const shorter = { f: items.slice(0, 3) };
  assert.notStrictEqual(itemFp(shorter), fp);
});
t('resume: nothing saved starts at 0', () => {
  assert.deepStrictEqual(placeResume(null, 7, fp, 4), { i: 0, restart: false });
});
t('resume: same seed and fingerprint continues', () => {
  assert.deepStrictEqual(placeResume({ seed: 7, fp: fp, a: { 0: 1 }, i: 2 }, 7, fp, 4), { i: 2, restart: false });
});
t('resume: different fingerprint restarts cleanly and says so', () => {
  assert.deepStrictEqual(placeResume({ seed: 7, fp: 'other', a: { 0: 1 }, i: 2 }, 7, fp, 4), { i: 0, restart: true });
});
t('resume: a different seed restarts', () => {
  assert.deepStrictEqual(placeResume({ seed: 8, fp: fp, a: {}, i: 3 }, 7, fp, 4), { i: 0, restart: true });
});
t('resume: an index past the end is clamped, never wrapped', () => {
  assert.deepStrictEqual(placeResume({ seed: 7, fp: fp, a: { 0: 1 }, i: 99 }, 7, fp, 4), { i: 0, restart: true });
});
t('resume: an index exactly at the end restarts instead of finishing on load', () => {
  assert.deepStrictEqual(placeResume({ seed: 7, fp: fp, a: { 0: 1 }, i: 4 }, 7, fp, 4), { i: 0, restart: true });
});
t('resume: saved state without answers restarts', () => {
  assert.deepStrictEqual(placeResume({ seed: 7, fp: fp, i: 2 }, 7, fp, 4), { i: 0, restart: true });
});
t('item key distinguishes a reading question from a bank question', () => {
  assert.strictEqual(placeItemKey(items[0]), 'g:101');
  assert.strictEqual(placeItemKey(items[2]), 'r:p1:0');
});

/* ---------- c2) the account merge keeps what it does not understand ---------- */
const ms = html.indexOf('function xpLastT');
const me = html.indexOf('/* xpSig(p)');
assert(ms > 0 && me > ms, 'could not locate the XP merge helpers');
const mergeMod = { exports: {} };
new Function('module', html.slice(ms, me) + '\nmodule.exports={xpMergeProg};')(mergeMod);
const { xpMergeProg } = mergeMod.exports;
t('the merge keeps the finished placement result, the running test and the avatar', () => {
  const stored = { xp: 10, log: [{ k: 'q', q: 1, ok: 1, xp: 5, t: 1000 }], place: { tot: 40, cefr: 'A2', t: 5000 }, plr: { seed: 9, a: {}, i: 3, fp: 'x-1', t: 5000 }, avatar: 'p21' };
  const local = { xp: 15, log: [{ k: 'q', q: 2, ok: 1, xp: 5, t: 2000 }], place: { tot: 86, cefr: 'C1', t: 9000 }, plr: { seed: 11, a: { 0: 1 }, i: 7, fp: 'y-2', t: 9000 }, avatar: '' };
  const out = xpMergeProg(stored, local).prog;
  assert.ok(out.place, 'place must survive the merge');
  assert.strictEqual(out.place.t, 9000, 'the newer result wins');
  assert.strictEqual(out.place.cefr, 'C1');
  assert.ok(out.plr, 'the saved running test must survive the merge');
  assert.strictEqual(out.plr.i, 7);
  assert.strictEqual(out.avatar, 'p21', 'an empty local avatar must not erase the stored one');
});
t('the merge still adds XP exactly as before', () => {
  const out = xpMergeProg({ xp: 10, log: [{ k: 'q', q: 1, ok: 1, xp: 5, t: 1000 }] }, { xp: 15, log: [{ k: 'q', q: 2, ok: 1, xp: 5, t: 2000 }] });
  assert.strictEqual(out.prog.xp, 15);
  assert.strictEqual(out.added, 1);
});
t('a finished test leaves a tombstone that beats a stale running test', () => {
  const out = xpMergeProg({ plr: { seed: 3, a: { 0: 1 }, i: 9, fp: 'a-1', t: 1000 } }, { plr: { done: 1, t: 2000 } }).prog;
  assert.strictEqual(out.plr.done, 1, 'the newer tombstone wins, so the old run is not resurrected');
});
t('a new run started after a tombstone still wins', () => {
  const out = xpMergeProg({ plr: { done: 1, t: 1000 } }, { plr: { seed: 4, a: {}, i: 2, fp: 'b-2', t: 3000 } }).prog;
  assert.strictEqual(out.plr.seed, 4);
});
t('placeFirst keeps the earliest result, not the newest', () => {
  const out = xpMergeProg({ placeFirst: { tot: 40, cefr: 'A2', t: 1000 } }, { placeFirst: { tot: 86, cefr: 'C1', t: 5000 } }).prog;
  assert.strictEqual(out.placeFirst.cefr, 'A2');
  assert.strictEqual(out.placeFirst.t, 1000);
});

t('the progress signature sees a placement-only change', () => {
  const msig = html.indexOf('function xpSig(p)');
  const msige = html.indexOf('/* xpMergeBlob(');
  assert(msig > 0 && msige > msig, 'could not locate xpSig');
  const sigMod = { exports: {} };
  new Function('module', html.slice(ms, msige) + '\nmodule.exports={xpSig};')(sigMod);
  const { xpSig } = sigMod.exports;
  const a = { xp: 5, log: [] };
  const b = { xp: 5, log: [], plr: { seed: 1, a: {}, i: 3, fp: 'x-1', t: 5000 } };
  const c = { xp: 5, log: [], plr: { seed: 1, a: {}, i: 3, fp: 'x-1', t: 6000 } };
  assert.notStrictEqual(xpSig(a), xpSig(b), 'a new saved run must look like a change');
  assert.notStrictEqual(xpSig(b), xpSig(c), 'a newer save must look like a change');
});

console.log('\n' + pass + ' tests passed');
