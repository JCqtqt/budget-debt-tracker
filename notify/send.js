// Daily reminder push. Runs on GitHub Actions (see .github/workflows/daily-reminders.yml).
// For every signed-in person who turned on notifications, it reads their tracker from Firestore,
// finds bills and installments due within 3 days (or overdue) and sends one push to each of their devices.
// The logs are public in a public repo, so they show only counts — never names or amounts.
'use strict';
const admin = require('firebase-admin');
const { dueItems, message } = require('./reminders.js');

const REMIND_DAYS = 3;
const SITE = 'https://jcqtqt.github.io/budget-debt-tracker/';
const TEST = process.env.TEST_PUSH === 'true';

function todayInManila() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return p; // YYYY-MM-DD
}

async function main() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) throw new Error('Missing the FIREBASE_SERVICE_ACCOUNT secret (see the setup steps).');
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(raw)) });
  const db = admin.firestore();
  const today = todayInManila();

  const devs = await db.collectionGroup('devices').get();
  const byUser = new Map();
  for (const d of devs.docs) {
    const uid = d.ref.parent.parent && d.ref.parent.parent.id;
    const v = d.data();
    if (!uid || !v.token || v.enabled === false) continue;
    if (!byUser.has(uid)) byUser.set(uid, []);
    byUser.get(uid).push({ ref: d.ref, token: v.token });
  }

  let people = 0, sent = 0, removed = 0, nothingDue = 0;
  for (const [uid, devices] of byUser) {
    people++;
    let msg;
    if (TEST) msg = { title: 'SAWADA reminders are on', body: 'This is a test. You will get a notice 3 days before each bill or installment is due.' };
    else {
      const snap = await db.doc(`trackers/${uid}`).get();
      if (!snap.exists || !snap.data().data) continue;
      let state;
      try { state = JSON.parse(snap.data().data); } catch (e) { continue; }
      msg = message(dueItems(state, today, REMIND_DAYS));
      if (!msg) { nothingDue++; continue; }
    }
    for (const dv of devices) {
      try {
        await admin.messaging().send({
          token: dv.token,
          data: { title: msg.title, body: msg.body, url: SITE + '?tab=budget', tag: TEST ? 'sawada-test' : 'sawada-due-' + today },
          webpush: { headers: { Urgency: 'high', TTL: String(20 * 3600) } },
        });
        sent++;
      } catch (e) {
        const code = (e && e.code) || '';
        if (/registration-token-not-registered|invalid-registration-token|invalid-argument/.test(code)) { await dv.ref.delete(); removed++; }
        else console.warn('send failed:', code || (e && e.message));
      }
    }
  }
  console.log(`${today}: ${people} people with notifications on, ${sent} sent, ${nothingDue} had nothing due, ${removed} old devices removed${TEST ? ' (test)' : ''}`);
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
