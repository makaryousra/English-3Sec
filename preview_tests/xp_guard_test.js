/* Preview test for the XP guard (preview/xp-guard).
   It runs the helper block copied out of index.html itself, not a re-implementation. */
const fs = require('fs');
const html = fs.readFileSync('/workspace/es3repo/index.html', 'utf8');

const start = html.indexOf('/* S3XP-GUARD v1 (preview/xp-guard): pure helpers');
const end = html.indexOf('/* end S3XP-GUARD v1 */');
if (start < 0 || end < 0) { console.error('FAIL: helper block not found in index.html'); process.exit(1); }
const block = html.slice(start, end + '/* end S3XP-GUARD v1 */'.length);
const G = new Function('window', block + '\nreturn window.__S3XPGUARD;')({});

let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  got=' + JSON.stringify(got) + ' want=' + JSON.stringify(want)));
  ok ? pass++ : fail++;
}

// --- the incident, as it happened on 28 Dec ---------------------------------
const phoneLog = [];
for (let i = 0; i < 362; i++) phoneLog.push({ t: 1000 + i * 60000, q: String(i), ok: 1, xp: 5, k: 'srs' });
const computerLog = [];
for (let i = 0; i < 99; i++) computerLog.push({ t: 22000000 + i * 6000, q: 'c' + i, ok: 1, xp: 5, k: 'srs' });

const stored = { xp: 12620, log: phoneLog };            // what the phone wrote at 18:00
const staleLocal = { xp: 11269, log: computerLog };     // what the computer held at 18:27

check('guard refuses the stale computer copy', G.accept(staleLocal, stored), false);
check('guard allows the phone copy over the stale one', G.accept(stored, staleLocal), true);
check('guard allows normal growth', G.accept({ xp: 12625, log: phoneLog }, stored), true);
check('guard refuses equal xp with older answers', G.accept({ xp: 12620, log: phoneLog.slice(0, 300) }, stored), false);
check('guard allows equal xp with newer answers', G.accept({ xp: 12620, log: phoneLog.concat([{ t: 9999999 }]) }, stored), true);

// --- daylog watermark --------------------------------------------------------
const daylog = phoneLog.map(e => ({ q: e.q, ok: e.ok, x: 5, k: 'srs', t: e.t }));  // 362 already credited
const dn = daylog.length;
const tLast = Math.max(0, ...daylog.map(e => e.t || 0));
const uns = G.unsent(computerLog, 0, tLast);

check('daylog watermark finds the 99 answers the old counter lost', uns.length, 99);
check('daylog watermark keeps them in time order', uns[0].t < uns[98].t, true);
// the old formula, for contrast
const oldK = computerLog.length - dn;
const oldTake = Math.max(0, Math.min(oldK, 8, 400 - dn));
check('old count-based formula sent nothing (the freeze)', oldTake, 0);
check('new formula sends up to 8 per write', Math.min(uns.length, 8), 8);

// normal day: daylog has 5, device has 10
const log10 = [1,2,3,4,5,6,7,8,9,10].map(i => ({ t: i * 1000, q: String(i) }));
const dl5 = log10.slice(0, 5).map(e => ({ t: e.t, q: e.q }));
check('normal day sends only the 5 new answers', G.unsent(log10, 0, Math.max(...dl5.map(e => e.t))).length, 5);
check('empty daylog sends everything', G.unsent(log10, 0, 0).length, 10);
check('day window is respected', G.unsent(log10, 5000, 0).length, 6);

// --- server timestamp --------------------------------------------------------
check('docTime reads a Firestore Timestamp', G.docTime({ updSrv: { toMillis: () => 1798479169112 } }), 1798479169112);
check('docTime reads a plain seconds object', G.docTime({ updSrv: { seconds: 99 } }), 99000);
check('docTime falls back to the old number', G.docTime({ updated: 555 }), 555);
check('docTime handles an empty doc', G.docTime({}), 0);

// --- the shipped file actually uses them -------------------------------------
check('flush uses the guarded write', html.includes("const g=await Promise.race([xpGuardWrite("), true);
check('flush no longer writes students directly', html.includes("fb.F.updateDoc(fb.F.doc(fb.db,'students',uid)"), false);
check('pull compares server time', html.includes("if(!has||xpDocTime(d)>ts)"), true);
check('pushBoard uses the watermark', html.includes("uns=xpUnsent(p.log,d0,LG.tLast||0)"), true);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
