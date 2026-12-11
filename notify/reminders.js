// What's due soon, for the daily push. Same rules as the app's bell (app.js: upcoming / notifications),
// written without the app so it can run on GitHub's computers.
'use strict';
const OWED = 'Owed to me';
const INSTALLMENT = 'Monthly installment';
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/[₱,\s]/g, '')); return isFinite(n) ? n : 0; };
const shiftMonth = (ym, k) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + k, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000);
const money = (n) => '₱' + Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const shortDate = (s) => new Date(s + 'T00:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });

function dueItems(S, today, remindDays = 3) {
  const bills = S.bills || [], debts = S.debts || [], payments = S.payments || [], txs = S.transactions || [];
  const isInst = (d) => d.plan === INSTALLMENT && num(d.monthly) > 0 && +d.months > 0;
  function installmentDue(d, k) {
    const [y, m, sd] = (d.date || today).split('-').map(Number);
    const day = +d.dueDay || sd;
    const off = day >= sd ? 0 : 1;
    const first = new Date(y, m - 1 + off + k, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return ymd(new Date(first.getFullYear(), first.getMonth(), Math.min(day, last)));
  }
  function debtCalc(d) {
    const paid = payments.filter((p) => +p.debtId === d.id).reduce((a, p) => a + num(p.amount), 0);
    const balance = num(d.amount) - paid;
    if (isInst(d)) {
      const n = +d.months, mo = num(d.monthly);
      return { inst: true, balance, months: n, monthly: mo, monthsPaid: Math.min(n, Math.floor((paid + 0.005) / mo)) };
    }
    return { inst: false, balance };
  }
  function billDue(b, ym) {
    if (!b.date) return '';
    if (b.repeat === 'Once') return b.date.slice(0, 7) === ym ? b.date : '';
    if (ym < b.date.slice(0, 7)) return '';
    const [y, m] = ym.split('-').map(Number);
    if (b.repeat === 'Yearly' && +b.date.slice(5, 7) !== m) return '';
    const last = new Date(y, m, 0).getDate();
    return `${ym}-${pad(Math.min(+b.date.slice(8, 10), last))}`;
  }
  const paidTx = (b, ym) => { const id = b.paid && b.paid[ym]; return id ? txs.find((t) => t.uid === id) : null; };
  const ym = today.slice(0, 7);
  const out = [];
  for (const m of [shiftMonth(ym, -1), ym, shiftMonth(ym, 1)]) {
    for (const b of bills) {
      const due = billDue(b, m);
      if (!due || paidTx(b, m)) continue;
      if (b.remind === false && daysBetween(today, due) >= 0) continue; // reminders off: only tell when it's late (like the bell)
      out.push({ key: `bill:${b.uid}:${due}`, kind: 'bill', name: b.name, due, amount: num(b.amount), varies: !!b.varies, from: b.account || '' });
    }
    for (const d of debts) {
      if (d.type === OWED) continue;
      const c = debtCalc(d);
      const what = (d.description || '').replace(/\s*\(.*\)\s*$/, '').replace(/\s+installment$/i, '') || d.person;
      if (c.inst) {
        for (let k = 0; k < c.months; k++) {
          const due = installmentDue(d, k);
          if (due.slice(0, 7) > m) break;
          if (due.slice(0, 7) !== m || k < c.monthsPaid) continue;
          out.push({ key: `debt:${d.uid}:${due}`, kind: 'debt', name: what, due, amount: c.monthly, person: d.person, sub: `Installment ${k + 1} of ${c.months}` });
        }
      } else if (d.due && d.due.slice(0, 7) === m && c.balance > 0) {
        out.push({ key: `debt:${d.uid}:${d.due}`, kind: 'debt', name: what, due: d.due, amount: c.balance, person: d.person });
      }
    }
  }
  return out
    .map((x) => ({ ...x, left: daysBetween(today, x.due) }))
    .filter((x) => x.left <= remindDays)
    .sort((a, b) => a.due.localeCompare(b.due) || a.name.localeCompare(b.name));
}

// one short notification for the day
function message(items) {
  if (!items.length) return null;
  const line = (x) => {
    const when = x.left < 0 ? `${-x.left} day${x.left === -1 ? '' : 's'} late` : x.left === 0 ? 'due today' : x.left === 1 ? 'due tomorrow' : `due ${shortDate(x.due)}`;
    return `${x.name} · ${x.varies ? 'amount varies' : money(x.amount)} · ${when}`;
  };
  const late = items.filter((x) => x.left < 0).length;
  const title = items.length === 1
    ? (items[0].left < 0 ? `${items[0].name} is overdue` : items[0].left === 0 ? `${items[0].name} is due today` : items[0].left === 1 ? `${items[0].name} is due tomorrow` : `${items[0].name} is due in ${items[0].left} days`)
    : `${items.length} payments ${late ? `need attention (${late} overdue)` : 'due soon'}`;
  const body = items.slice(0, 4).map(line).join('\n') + (items.length > 4 ? `\n+${items.length - 4} more` : '');
  return { title, body };
}

if (typeof module !== 'undefined') module.exports = { dueItems, message };
