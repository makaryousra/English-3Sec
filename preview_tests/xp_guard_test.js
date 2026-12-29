/* Preview test for the XP guard v2 (preview/xp-guard).
   It runs the helper block copied out of index.html itself, not a re-implementation. */
const fs = require('fs');
const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');

const start = html.indexOf('/* S3XP-GUARD v2 (preview/xp-guard): pure helpers');
const end = html.indexOf('/* end S3XP-GUARD v2 */');
if (start < 0 || end < 0) { console.error('FAIL: helper block not found in index.html'); process.exit(1); }
const block = html.slice(start, end + '/* end S3XP-GUARD v2 */'.length);
const G = new Function('window', block + '\nreturn window.__S3XPGUARD;')({});

let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  got=' + JSON.stringify(got) + ' want=' + JSON.stringify(want)));
  ok ? pass++ : fail++;
}
function ok(name, cond, detail) {
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + JSON.stringify(detail)));
  cond ? pass++ : fail++;
}
const ev = (q, t, xp, k) => ({ q: String(q), t, ok: 1, xp, k: k || 'q' });

// --- the incident, as it happened on 28 Dec ---------------------------------
// phone holds 12,620 XP; the computer holds a stale 11,269 copy and answers 99 questions
const phoneLog = []; for (let i = 0; i < 362; i++) phoneLog.push(ev(String(i), 1000 + i * 60000, 5));
const phone = { xp: 12620, log: phoneLog, best: 12, days: { '2026-12-28': 362 }, led: { q: phoneLog.map(e => e.q) } };
const compLog = []; for (let i = 0; i < 99; i++) compLog.push(ev('c' + i, 4000000 + i * 6000, 5));
const comp = { xp: 11269, log: compLog, best: 3, days: { '2026-12-28': 99 }, led: { q: compLog.map(e => e.q) } };
const inc = G.mergeProg(phone, comp).prog;
check('incident: XP is the true sum (12,620 + 99 answers x 5)', inc.xp, 12620 + 495);
check('incident: the phone answers are all still there', inc.log.filter(e => /^\d+$/.test(e.q)).length, 362);
check('incident: the computer answers are added, none lost', inc.log.filter(e => e.q[0] === 'c').length, 99);
ok('incident: the stale copy cannot pull the total down', inc.xp >= 12620, inc.xp);
ok('incident: log stays in time order', inc.log.every((e, i) => i === 0 || e.t >= inc.log[i - 1].t));

// --- two devices answering at the same time --------------------------------
const base = { xp: 1000, log: [ev(1, 1000, 5), ev(2, 2000, 5)], days: { d: 2 }, led: { q: ['1', '2'] } };
const devA = { xp: 1010, log: base.log.concat([ev(3, 3000, 5), ev(4, 4000, 5)]), days: { d: 4 }, led: { q: ['1', '2', '3', '4'] } };
const devB = { xp: 1010, log: base.log.concat([ev(5, 3500, 5), ev(6, 4500, 5)]), days: { d: 4 }, led: { q: ['1', '2', '5', '6'] } };
const mAB = G.mergeProg(devA, devB).prog;
check('both sets of answers survive (6 entries)', mAB.log.length, 6);
check('XP equals the true sum (each device 1,010, plus the other side\'s 10)', mAB.xp, 1020);
check('every answer id is present', mAB.log.map(e => e.q).sort(), ['1', '2', '3', '4', '5', '6']);
const mBA = G.mergeProg(devB, devA).prog;
check('merge is symmetric in XP whichever copy is passed first', mBA.xp, mAB.xp);
check('merge is symmetric in content', mBA.log.map(e => G.logKey(e)).sort(), mAB.log.map(e => G.logKey(e)).sort());

// --- no double pay ---------------------------------------------------------
const same = G.mergeProg(devA, devA).prog;
check('merging a copy with itself changes nothing', [same.xp, same.log.length], [1010, 4]);
const dupQ = G.mergeProg(
  { xp: 1005, log: [ev(7, 5000, 5)], led: { q: ['7'] } },
  { xp: 1005, log: [ev(7, 9000, 5)], led: { q: ['7'] } }
).prog;
check('the same question answered on both devices is paid once', dupQ.xp, 1005);
check('...and both answers stay in the log, only one of them paid', [dupQ.log.length, dupQ.log.map(e => e.xp).sort(), dupQ.log.reduce((a, e) => a + e.xp, 0)], [2, [0, 5], 5]);
const bonusA = { xp: 1005, log: [{ q: 'bonus', t: 100, xp: 5, k: 'bonus', c: 'Quest: First Blood' }] };
const bonusB = { xp: 1005, log: [{ q: 'bonus', t: 200, xp: 5, k: 'bonus', c: 'Quest: First Blood' }] };
check('the same quest bonus earned on both devices is paid once', G.mergeProg(bonusA, bonusB).prog.xp, 1005);

// --- no inflation from an old window ---------------------------------------
const bigA = { xp: 20000, log: [ev(100, 900000, 5), ev(101, 900100, 5)], led: { q: ['100', '101'] } };
const bigB = { xp: 15000, log: [ev(1, 100, 5), ev(2, 200, 5), ev(100, 900000, 5)], led: { q: ['1', '2', '100'] } };
const bigM = G.mergeProg(bigA, bigB).prog;
check('answers older than the base window are not paid again', bigM.xp, 20000);
check('...but are still kept in the log as records (xp 0)', [bigM.log.length, bigM.log.filter(e => e.q === '1' || e.q === '2').map(e => e.xp)], [4, [0, 0]]);

// --- merged bookkeeping ----------------------------------------------------
const mA = { xp: 10, log: [], best: 7, cur: 3, days: { d1: 5, d2: 1 }, led: { q: ['1'], rw: [], tr: [], g: [] } };
const mB = { xp: 10, log: [], best: 9, cur: 1, days: { d1: 2, d3: 4 }, led: { q: ['2'], rw: ['rw1'], tr: [], g: [] } };
const mm = G.mergeProg(mA, mB).prog;
check('best streak keeps the higher value', mm.best, 9);
check('days keep the larger count per day', mm.days, { d1: 5, d2: 1, d3: 4 });
check('the ledger is the union', mm.led.q.sort(), ['1', '2']);

// --- blob merge ------------------------------------------------------------
const blobA = { userAnswers: { 1: 2 }, bookmarks: ['q1'], streak: 4, srsMap: { 9: { level: 1 }, 10: { level: 2 } }, rewriteChecked: { rw1: true }, translationUserAnswers: { t1: 'x' } };
const blobB = { userAnswers: { 2: 1 }, bookmarks: ['q2'], streak: 6, srsMap: { 9: { level: 2 } }, rewriteChecked: { rw2: true }, translationChecked: { t2: true } };
const mb = G.mergeBlob(blobA, blobB, true);
check('blob: answers from both devices kept', Object.keys(mb.userAnswers).sort(), ['1', '2']);
check('blob: bookmarks from both devices kept', mb.bookmarks.sort(), ['q1', 'q2']);
check('blob: the higher streak wins', mb.streak, 6);
check('blob: SRS keeps the higher level per question', [mb.srsMap[9].level, mb.srsMap[10].level], [2, 2]);
check('blob: checked work from both devices kept', [mb.rewriteChecked.rw1, mb.rewriteChecked.rw2, mb.translationChecked.t2], [true, true, true]);

// --- the shipped code paths -------------------------------------------------
ok('flush calls the guarded (merging) write', /xpGuardWrite\(uid,JSON\.stringify\(p\),JSON\.stringify\(b\),ts\)/.test(html));
ok('flush takes the merged copy back onto this device', /S\(\)\.ls\.set\(pk\(uid\),g\.prog\)/.test(html));
ok('flush no longer throws a refused write away', !/stale-copy/.test(html));
ok('pull merges instead of replacing', /m=xpMergeProg\(stored,local\)/.test(html));
ok('sign-in always pulls (no clock gate)', /pull\(u\.uid,d\)/.test(html));
ok('the progress write touches only prog, blob and updated', /tx\.update\(ref,\{prog:JSON\.stringify\(m\.prog\),blob:JSON\.stringify\(mb\),updated:ts\}\)/.test(html));
ok('no new document field is written (no updSrv in the write)', !/updSrv:F\.serverTimestamp\(\)/.test(html));
ok('the daylog is deduplicated by answer key', /seen=new Set\(\(LG\.a\|\|\[\]\)\.map\(xpDayKey\)\)/.test(html));
ok('a blob-only change is still persisted', /blobChanged=JSON\.stringify\(mb\)!==JSON\.stringify\(storedBlob\|\|\{\}\)/.test(html) && /if\(!m\.added&&localXp<=storedXp&&!blobChanged\)/.test(html));
const inBlob = { srsMap: { 5: { level: 1 } }, userAnswers: { 5: 0 } };
const outBlob = G.mergeBlob(inBlob, { srsMap: { 6: { level: 2 } } }, true);
outBlob.srsMap[5].level = 2;
check('the merged blob does not alias the input copies', inBlob.srsMap[5].level, 1);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
