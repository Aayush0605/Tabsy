// One validator for every place Tabsy accepts data: server requests, stored rows,
// invites, imported backups and localStorage. Anything not listed here is dropped.
(() => {
  'use strict';
  const obj = v => v && typeof v === 'object' && !Array.isArray(v);
  const list = (v, max) => (Array.isArray(v) ? v.filter(obj).slice(-max) : []);
  const id = v => (typeof v === 'string' ? v.replace(/[^\w-]/g, '').slice(0, 100) : '');
  const text = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, max) : '');
  const num = v => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 1e12 ? n : 0; };
  const date = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
  const receipt = v => (typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : '');
  const ids = v => (Array.isArray(v) ? [...new Set(v.map(id).filter(Boolean))].slice(0, 500) : []);
  const amounts = (v, key) => Object.fromEntries(Object.entries(obj(v) ? v : {}).slice(0, 500)
    .map(([k, n]) => [key(k), num(n)]).filter(([k]) => k && !['__proto__', 'constructor', 'prototype'].includes(k)));

  // Keep only listed fields that are present, each forced to its type.
  const pick = (source, fields) => Object.fromEntries(Object.entries(fields)
    .filter(([k]) => source[k] !== undefined && source[k] !== null)
    .map(([k, f]) => [k, f(source[k])]));
  const defaults = { name: '', title: '', date: '', amount: 0 };
  const records = (v, max, fields) => {
    const seen = new Set();
    return list(v, max).map(x => pick(x, { id, ...fields }))
      .filter(x => x.id && !seen.has(x.id) && seen.add(x.id))
      // Screens sort and add these, so they must always exist.
      .map(x => ({ ...Object.fromEntries(Object.keys(fields).filter(k => k in defaults).map(k => [k, defaults[k]])), ...x }));
  };

  const s = max => v => text(v, max);
  const bool = v => !!v;
  const money = {
    payment: { fromId: id, toId: id, amount: num, date, note: s(300), byMember: bool },
    contribution: { memberId: id, amount: num, date, note: s(300) },
    expense: {
      title: s(200), amount: num, category: s(60), payerId: id, date, splitIds: ids,
      splitMode: s(10), shares: v => amounts(v, id), splitCents: v => amounts(v, id), receipt,
      recurringId: id, editAllowed: bool, editRequested: bool, mine: bool, _owner: s(64)
    }
  };

  function group(g) {
    if (!obj(g)) return null;
    const out = pick(g, {
      id, name: s(100), monthlyBudget: num,
      currency: v => (/^[A-Z]{3}$/.test(v) ? v : 'INR'),
      budgets: v => amounts(v, k => k.slice(0, 60)),
      shareCode: v => (/^[A-HJ-NP-Z2-9]{10}$/.test(v) ? v : ''),
      _sharedUpdatedAt: s(30), _dirty: bool,
      role: v => (['admin', 'member', 'open'].includes(v) ? v : 'open'),
      _admin: s(64)
    });
    out.name = out.name || 'Group';
    out.members = records(g.members, 500, { name: s(100) });
    out.expenses = records(g.expenses, 10000, money.expense);
    out.payments = records(g.payments, 10000, money.payment);
    out.contributions = records(g.contributions, 10000, money.contribution);
    out.recurring = records(g.recurring, 200, {
      title: s(200), amount: num, category: s(60), payerId: id, frequency: v => (v === 'weekly' ? 'weekly' : 'monthly'),
      nextDate: date, splitIds: ids, active: bool, day: num
    });
    out.activity = records(g.activity, 300, { at: s(30), text: s(200) });
    return out;
  }

  globalThis.tabsySchema = { group };
})();
