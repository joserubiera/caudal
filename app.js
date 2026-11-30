/* =========================================================
   Caudal · Finanzas personales  ·  núcleo de datos y cálculo
   ========================================================= */
'use strict';
const KEY = 'caudal.v1';
const PALETTE = ['#1F3A68','#B08D57','#3F7A78','#7A8BA6','#8E3B46','#6B7A3A','#C2A878','#4E5D78','#7D5A7A','#2F5D50','#A06A3A','#5B6F8F','#9AA3AF','#3B4A63','#B5654A'];
const FREQS = {1:'Mensual',2:'Bimestral',3:'Trimestral',6:'Semestral',12:'Anual'};
const GROUPS = {necesidad:'Necesidad', deseo:'Deseo', ahorro:'Ahorro / inversión'};

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sum = (arr, f = x => x) => arr.reduce((a, x) => a + (+f(x) || 0), 0);
const round2 = n => Math.round((+n + Number.EPSILON) * 100) / 100;

/* ---------- Fechas ---------- */
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayISO = () => iso(new Date());
const ymOf = s => s.slice(0, 7);
const curYM = () => ymOf(todayISO());
const ymParts = ym => ym.split('-').map(Number);
const daysIn = ym => { const [y, m] = ymParts(ym); return new Date(y, m, 0).getDate(); };
const addMonths = (ym, n) => { const [y, m] = ymParts(ym); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const monthDiff = (a, b) => { const [y1, m1] = ymParts(a), [y2, m2] = ymParts(b); return (y2 - y1) * 12 + (m2 - m1); };
const monthEnd = ym => `${ym}-${pad(daysIn(ym))}`;
const MONTHS = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const MONTHS_S = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const WD = ['L','M','X','J','V','S','D'];
const WDL = ['lunes','martes','miércoles','jueves','viernes','sábado','domingo'];
const monthName = ym => { const [y, m] = ymParts(ym); return `${MONTHS[m - 1]} ${y}`; };
const monthShort = ym => { const [y, m] = ymParts(ym); return `${MONTHS_S[m - 1]} ${String(y).slice(2)}`; };
const fmtDate = s => { const [y, m, d] = s.split('-').map(Number); return `${d} ${MONTHS_S[m - 1]}`; };
const fmtDateLong = s => { const dt = new Date(s + 'T12:00'); const w = WDL[(dt.getDay() + 6) % 7]; return `${w[0].toUpperCase() + w.slice(1)}, ${dt.getDate()} de ${MONTHS[dt.getMonth()]}`; };
const weekday = s => (new Date(s + 'T12:00').getDay() + 6) % 7; // 0 = lunes

/* ---------- Moneda ---------- */
let _nf, _nf0;
function nf() { const c = S.settings.currency || 'EUR'; if (!_nf || _nf.c !== c) { _nf = new Intl.NumberFormat('es-ES', {style:'currency', currency:c}); _nf.c = c; _nf0 = new Intl.NumberFormat('es-ES', {style:'currency', currency:c, maximumFractionDigits:0}); } return _nf; }
const PRIV = () => !!(S && S.settings && S.settings.privacy && !window._privOff);
const money = n => PRIV() ? '••••• €' : nf().format(round2(n || 0));
const money0 = n => { if (PRIV()) return '••• €'; nf(); return _nf0.format(Math.round(n || 0)); };
const signed = (n, type) => (type === 'gasto' ? '−' : '+') + money(Math.abs(n));
const pct = (n, d = 0) => isFinite(n) ? `${(n * 100).toFixed(d).replace('.', ',')} %` : '—';
const parseAmount = v => { if (typeof v === 'number') return v; v = String(v || '').trim().replace(/\s|€/g, ''); if (v.includes(',')) v = v.replace(/\./g, '').replace(',', '.'); return round2(parseFloat(v) || 0); };

/* ---------- Estado y almacenamiento ---------- */
function defaultCategories() {
  const g = [
    ['Vivienda','necesidad'],['Suministros','necesidad'],['Supermercado','necesidad'],['Transporte','necesidad'],
    ['Salud','necesidad'],['Seguros','necesidad'],['Restauración','deseo'],['Ocio','deseo'],['Compras','deseo'],
    ['Suscripciones','deseo'],['Viajes','deseo'],['Formación','necesidad'],['Regalos','deseo'],['Otros gastos','deseo']
  ].map(([name, group], i) => ({id: uid() + i, name, type:'gasto', color: PALETTE[i % PALETTE.length], group, budget: null}));
  const inc = [['Nómina'],['Extras'],['Inversiones'],['Otros ingresos']].map(([name], i) => ({id: uid() + 'i' + i, name, type:'ingreso', color: ['#2F7A5B','#3F7A78','#6B7A3A','#7A8BA6'][i], group: null, budget: null}));
  return [...g, ...inc];
}
function blankState() {
  return {version:1, settings:{name:'', currency:'EUR', initialBalance:0, initialDate: curYM() + '-01', lastBackup:null, theme:'auto', onboarded:false, created: todayISO()},
    categories: defaultCategories(), tx: [], recurring: [], savings: [], goals: [], rules: {},
    accounts: [{id: 'acc_main', name: 'Cuenta principal', bank: '', purpose: 'Día a día', color: '#1F3A68', initialBalance: 0, initialDate: curYM() + '-01', isDefault: true}]};
}
function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) return migrate(JSON.parse(raw)); } catch (e) { console.warn(e); }
  return blankState();
}
function migrate(s) {
  const b = blankState();
  s.settings = Object.assign(b.settings, s.settings || {});
  for (const k of ['categories','tx','recurring','savings','goals']) if (!Array.isArray(s[k])) s[k] = b[k];
  if (!s.rules || typeof s.rules !== 'object') s.rules = {};
  s.recurring.forEach(r => { r.skips = r.skips || []; if (r.active === undefined) r.active = true; });
  if (!Array.isArray(s.accounts) || !s.accounts.length) s.accounts = [{id: 'acc_main', name: 'Cuenta principal', bank: '', purpose: 'Día a día', color: '#1F3A68', initialBalance: +s.settings.initialBalance || 0, initialDate: s.settings.initialDate || b.settings.initialDate, isDefault: true}];
  if (!s.accounts.some(a => a.isDefault)) s.accounts[0].isDefault = true;
  s.version = 2; return s;
}
let S = load();
let _saveT;
function save() {
  if (S.accounts?.length) { const da = defAcc().id; for (const x of S.tx) if (!x.acc) x.acc = da; for (const r of S.recurring) if (!r.acc) r.acc = da; }
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('No se pudo guardar: almacenamiento lleno'); }
  clearTimeout(_saveT);
  _saveT = setTimeout(() => { try { const t = todayISO(); if (localStorage.getItem(KEY + '.snapDate') !== t) { localStorage.setItem(KEY + '.snap', JSON.stringify(S)); localStorage.setItem(KEY + '.snapDate', t); } } catch (e) {} }, 800);
}

const PEND = '_pend';
const catById = id => id === PEND ? {id: PEND, name: 'Por categorizar', color: '#B9BEC7', type: 'gasto'} : S.categories.find(c => c.id === id) || {id, name:'Sin categoría', color:'#9AA3AF', type:'gasto'};
const pendingTx = () => S.tx.filter(x => x.cat === PEND);
const catsOf = type => S.categories.filter(c => c.type === type);

/* ---------- Recibos domiciliados ---------- */
function recDateIn(r, ym) {
  if (!r.active) return null;
  const off = monthDiff(r.start, ym);
  if (off < 0 || off % (+r.freq || 1) !== 0) return null;
  if (r.end && ym > r.end) return null;
  return `${ym}-${pad(Math.min(+r.day || 1, daysIn(ym)))}`;
}
/** Contabiliza automáticamente los recibos cuya fecha de cargo ya ha llegado */
function postDueRecurring() {
  const t = todayISO(), cym = curYM(); let n = 0;
  for (const r of S.recurring) {
    if (!r.active) continue;
    for (let ym = r.start; ym <= cym; ym = addMonths(ym, 1)) {
      const d = recDateIn(r, ym); if (!d || d > t) continue;
      const key = `${r.id}:${ym}`;
      if (r.skips.includes(ym) || S.tx.some(x => x.recKey === key)) continue;
      S.tx.push({id: uid(), type: r.type, cat: r.cat, amount: r.amount, concept: r.concept, date: d, note: 'Cargo automático', rec: r.id, recKey: key, acc: r.acc || undefined, accTo: r.accTo || undefined});
      n++;
    }
  }
  if (n) save();
  return n;
}
/** Recibos aún no cargados en un mes (comprometidos) */
function pendingRecurring(ym, after = todayISO()) {
  const out = [];
  for (const r of S.recurring) {
    const d = recDateIn(r, ym); if (!d || d <= after) continue;
    if (r.skips.includes(ym) || S.tx.some(x => x.recKey === `${r.id}:${ym}`)) continue;
    out.push({r, date: d, amount: r.amount, type: r.type});
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
const monthlyEquiv = r => r.amount / (+r.freq || 1);
function nextCharge(r) {
  const t = todayISO();
  for (let i = 0, ym = curYM(); i < 26; i++, ym = addMonths(ym, 1)) {
    const d = recDateIn(r, ym);
    if (d && d >= t && !S.tx.some(x => x.recKey === `${r.id}:${ym}`) && !r.skips.includes(ym)) return d;
  }
  return null;
}

/* ---------- Saldos ---------- */
/** Efecto de un movimiento en el saldo total (los traspasos entre tus cuentas suman cero) */
const flow = x => x.type === 'ingreso' ? x.amount : x.type === 'gasto' ? -x.amount : 0;
const defAcc = () => S.accounts.find(a => a.isDefault) || S.accounts[0];
const accOf = x => (x.acc && S.accounts.some(a => a.id === x.acc)) ? x.acc : defAcc().id;
const accById = id => S.accounts.find(a => a.id === id) || defAcc();
const activeAccounts = () => S.accounts.filter(a => !a.archived);
function accBalanceAt(a, d) {
  let b = +a.initialBalance || 0;
  for (const x of S.tx) {
    if (x.date < a.initialDate || x.date > d) continue;
    if (x.type === 'transfer') { if (accOf(x) === a.id) b -= x.amount; if (x.accTo === a.id) b += x.amount; }
    else if (accOf(x) === a.id) b += flow(x);
  }
  return round2(b);
}
function balanceAt(d) { return round2(sum(S.accounts, a => accBalanceAt(a, d))); }
const savingsAt = d => round2(sum(S.savings.filter(s => s.date <= d), s => s.amount));
const goalSaved = (gid, d = '9999') => round2(sum(S.savings.filter(s => s.goal === gid && s.date <= d), s => s.amount));
/** Foto financiera a una fecha de referencia (hoy, o fin de un mes pasado) */
function snapshot(ym) {
  const isCur = ym === curYM();
  const ref = isCur ? todayISO() : monthEnd(ym);
  const bank = balanceAt(ref), saved = savingsAt(ref);
  const pend = isCur ? pendingRecurring(ym) : [];
  const futureManual = isCur ? S.tx.filter(x => ymOf(x.date) === ym && x.date > ref) : [];
  const committed = round2(sum(pend.filter(p => p.type === 'gasto'), p => p.amount) + sum(futureManual.filter(x => x.type === 'gasto'), x => x.amount));
  const expectedIn = round2(sum(pend.filter(p => p.type === 'ingreso'), p => p.amount));
  return {ref, isCur, bank, saved, committed, expectedIn, pend, liquid: round2(bank - saved - committed)};
}

/* ---------- Estadísticas mensuales ---------- */
const txIn = ym => S.tx.filter(x => periodOf(x) === ym);
function monthStats(ym, uptoRef = true) {
  let list = txIn(ym);
  if (uptoRef && ym === curYM()) list = list.filter(x => x.date <= todayISO());
  const inc = list.filter(x => x.type === 'ingreso'), exp = list.filter(x => x.type === 'gasto');
  const byCat = {};
  for (const x of exp) { (byCat[x.cat] ||= {cat: x.cat, total: 0, items: []}); byCat[x.cat].total += x.amount; byCat[x.cat].items.push(x); }
  Object.values(byCat).forEach(c => { c.total = round2(c.total); c.items.sort((a, b) => b.date.localeCompare(a.date)); });
  const income = round2(sum(inc, x => x.amount)), expense = round2(sum(exp, x => x.amount));
  const fixed = round2(sum(exp.filter(x => x.rec), x => x.amount));
  const saveMoves = round2(sum(S.savings.filter(s => ymOf(s.date) === ym), s => s.amount));
  const groups = {necesidad: 0, deseo: 0, ahorro: 0};
  for (const x of exp) { const g = catById(x.cat).group; if (groups[g] !== undefined) groups[g] += x.amount; }
  return {ym, income, expense, net: round2(income - expense), rate: income > 0 ? (income - expense) / income : NaN,
    byCat, cats: Object.values(byCat).sort((a, b) => b.total - a.total), fixed, variable: round2(expense - fixed), count: list.length, saveMoves, groups, list};
}
function firstDataYM() {
  let m = ymOf(S.accounts.reduce((a, c) => c.initialDate < a ? c.initialDate : a, todayISO()));
  for (const x of S.tx) if (ymOf(x.date) < m) m = ymOf(x.date);
  return m;
}
/** Meses completos anteriores con datos (más reciente primero) */
function historyMonths(ym, n = 6) {
  const first = firstDataYM(), out = [];
  for (let i = 1; i <= n; i++) { const m = addMonths(ym, -i); if (m < first) break; if (txIn(m).length) out.push(m); }
  return out;
}

/* ---------- Previsión de cierre de mes ---------- */
function forecast(ym = curYM()) {
  const D = daysIn(ym), t = todayISO(), d = ym === curYM() ? +t.slice(8) : D;
  const hist = historyMonths(ym, 6);
  const W = hist.map((_, i) => Math.pow(0.65, i)); const Ws = sum(W) || 1;
  const isVar = x => x.type === 'gasto' && !x.rec, isIncNR = x => x.type === 'ingreso' && !x.rec;
  const H = {varTot: 0, varFrac: 0, incTot: 0, incFrac: 0, vars: []};
  hist.forEach((m, i) => {
    const L = txIn(m), Dm = daysIn(m), cut = Math.round(d / D * Dm);
    const vt = sum(L.filter(isVar), x => x.amount), vc = sum(L.filter(x => isVar(x) && +x.date.slice(8) <= cut), x => x.amount);
    const it = sum(L.filter(isIncNR), x => x.amount), ic = sum(L.filter(x => isIncNR(x) && +x.date.slice(8) <= cut), x => x.amount);
    const w = W[i] / Ws;
    H.varTot += w * vt; H.varFrac += w * (vt ? vc / vt : d / D); H.incTot += w * it; H.incFrac += w * (it ? ic / it : 1);
    H.vars.push(vt);
  });
  const cur = txIn(ym).filter(x => x.date <= t);
  const curVar = sum(cur.filter(isVar), x => x.amount), curIncNR = sum(cur.filter(isIncNR), x => x.amount);
  const runRate = d ? curVar / d * D : 0;
  let projVar, method;
  if (!hist.length) { projVar = runRate; method = 'ritmo del mes'; }
  else {
    const pace = H.varFrac > 0.08 ? curVar / H.varFrac : runRate;
    const alpha = clamp(d / D, 0.15, 1);
    projVar = alpha * (0.5 * pace + 0.5 * runRate) + (1 - alpha) * H.varTot;
    method = `ponderación de ${hist.length} mes${hist.length > 1 ? 'es' : ''} + tendencia actual`;
  }
  projVar = Math.max(projVar, curVar);
  const remVar = d >= D ? 0 : projVar - curVar;
  const remInc = hist.length && d < D ? Math.max(0, Math.min(H.incTot * (1 - H.incFrac), H.incTot - curIncNR)) : 0;
  const snap = snapshot(ym);
  const pendExp = sum(snap.pend.filter(p => p.type === 'gasto'), p => p.amount) + sum(S.tx.filter(x => ymOf(x.date) === ym && x.date > t && x.type === 'gasto'), x => x.amount);
  const pendInc = snap.expectedIn + sum(S.tx.filter(x => ymOf(x.date) === ym && x.date > t && x.type === 'ingreso'), x => x.amount);
  const end = snap.bank + remInc + pendInc - remVar - pendExp;
  const mean = H.vars.length ? sum(H.vars) / H.vars.length : projVar;
  const sd = H.vars.length > 1 ? Math.sqrt(sum(H.vars, v => (v - mean) ** 2) / (H.vars.length - 1)) : projVar * 0.25;
  const band = d >= D ? 0 : Math.max(sd * (1 - d / D) * 0.9, projVar * 0.06);
  const conf = hist.length >= 3 && d >= 8 ? 'alta' : hist.length >= 1 ? 'media' : 'baja';
  const ms = monthStats(ym);
  const projExpense = ms.expense + remVar + pendExp;
  const projIncome = ms.income + remInc + pendInc;
  // Serie diaria para el gráfico
  const series = [];
  let b = balanceAt(monthEnd(addMonths(ym, -1)));
  const start = b;
  for (let i = 1; i <= d; i++) {
    const ds = `${ym}-${pad(i)}`;
    b = balanceAt(ds);
    series.push({day: i, v: round2(b), real: true});
  }
  let pb = b;
  for (let i = d + 1; i <= D; i++) {
    const ds = `${ym}-${pad(i)}`;
    pb -= remVar / (D - d);
    pb += remInc / (D - d);
    pb += sum(snap.pend.filter(p => p.date === ds), p => p.type === 'ingreso' ? p.amount : -p.amount);
    pb += sum(S.tx.filter(x => x.date === ds), flow);
    series.push({day: i, v: round2(pb), real: false, band: band * (i - d) / (D - d)});
  }
  return {D, d, hist, end: round2(end), endLiquid: round2(end - snap.saved), band: round2(band), conf, method, projVar: round2(projVar), curVar: round2(curVar),
    remVar: round2(remVar), remInc: round2(remInc), pendExp: round2(pendExp), pendInc: round2(pendInc), histVar: round2(H.varTot), histFrac: H.varFrac,
    projExpense: round2(projExpense), projIncome: round2(projIncome), series, start: round2(start), runRate: round2(runRate)};
}
/** Proyección de gasto de una categoría al cierre del mes en curso */
function catProjection(catId, ym) {
  const spent = monthStats(ym).byCat[catId]?.total || 0;
  if (ym !== curYM()) return spent;
  const D = daysIn(ym), d = +todayISO().slice(8);
  const hist = historyMonths(ym, 4);
  const pendRec = sum(pendingRecurring(ym).filter(p => p.r.cat === catId && p.type === 'gasto'), p => p.amount);
  const varSpent = sum(txIn(ym).filter(x => x.cat === catId && x.type === 'gasto' && !x.rec && x.date <= todayISO()), x => x.amount);
  const fixedSpent = spent - varSpent;
  const histAvg = hist.length ? sum(hist, m => sum(txIn(m).filter(x => x.cat === catId && x.type === 'gasto' && !x.rec), x => x.amount)) / hist.length : 0;
  const a = hist.length ? Math.pow(d / D, 1.5) : clamp(d / D, 0.3, 1);
  const projVarCat = Math.max(varSpent, a * (varSpent / Math.max(d, 1) * D) + (1 - a) * Math.max(histAvg, varSpent));
  return round2(fixedSpent + pendRec + projVarCat);
}

/* ---------- Suscripciones ---------- */
const SUB_WORDS = ['netflix','hbo','max','disney','prime','amazon prime','spotify','apple','icloud','youtube','dazn','movistar','filmin','skyshowtime','audible','kindle','xbox','playstation','nintendo','gym','gimnasio','basic fit','adobe','microsoft','office','google one','chatgpt','claude','dropbox','tidal','deezer','crunchyroll','atresplayer','rakuten','linkedin','patreon','twitch','onlyfans','tinder','bumble','duolingo','headspace','strava','revista','periódico','newspaper'];
const STREAM = ['netflix','hbo','max','disney','prime','dazn','movistar','filmin','skyshowtime','atresplayer','rakuten','crunchyroll','youtube'];
const normConcept = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[0-9*#/\\.,:;_-]+/g, ' ').replace(/\s+/g, ' ').trim();
function subscriptionsAnalysis() {
  const subCat = S.categories.find(c => /suscrip/i.test(c.name))?.id;
  const income = avgMonthly('income', 3) || 0;
  const items = [];
  // 1) Declaradas como recibo
  for (const r of S.recurring.filter(r => r.active && r.type === 'gasto')) {
    const n = normConcept(r.concept);
    const isSub = r.sub || r.cat === subCat || SUB_WORDS.some(w => n.includes(w));
    if (!isSub) continue;
    const past = S.tx.filter(x => x.rec === r.id).sort((a, b) => a.date.localeCompare(b.date));
    const first = past[0]?.amount, increase = first && r.amount > first * 1.04 ? (r.amount - first) / first : 0;
    items.push({src: 'recibo', id: r.id, concept: r.concept, cat: r.cat, monthly: monthlyEquiv(r), annual: monthlyEquiv(r) * 12, freq: r.freq, increase, n});
  }
  // 2) Detectadas en tus movimientos (cargos repetidos no registrados como recibo)
  const cym = curYM(), from = addMonths(cym, -6), groups = {};
  for (const x of S.tx) {
    if (x.type !== 'gasto' || x.rec || ymOf(x.date) < from) continue;
    const n = normConcept(x.concept); if (!n) continue;
    (groups[n] ||= []).push(x);
  }
  for (const [n, L] of Object.entries(groups)) {
    const months = new Set(L.map(x => ymOf(x.date)));
    if (months.size < 3) continue;
    const am = L.map(x => x.amount), mean = sum(am) / am.length;
    const cv = Math.sqrt(sum(am, a => (a - mean) ** 2) / am.length) / (mean || 1);
    const looksSub = SUB_WORDS.some(w => n.includes(w)) || L[0].cat === subCat;
    if (cv > 0.2 && !looksSub) continue;
    if (L.length > months.size * 1.6 && !looksSub) continue; // compras frecuentes, no suscripción
    const sorted = L.slice().sort((a, b) => a.date.localeCompare(b.date));
    const increase = sorted.at(-1).amount > sorted[0].amount * 1.04 ? (sorted.at(-1).amount - sorted[0].amount) / sorted[0].amount : 0;
    items.push({src: 'detectada', concept: sorted.at(-1).concept, cat: sorted.at(-1).cat, monthly: mean * L.length / months.size, annual: mean * L.length / months.size * 12, increase, n, count: L.length});
  }
  const total = sum(items, i => i.monthly);
  const streaming = items.filter(i => STREAM.some(w => i.n.includes(w)));
  for (const it of items) {
    let score = 0; const why = [];
    if (it.annual >= 300) { score += 2; why.push(`${money0(it.annual)} al año`); }
    else if (it.annual >= 120) { score += 1; why.push(`${money0(it.annual)} al año`); }
    if (it.increase > 0) { score += 2; why.push(`subida del ${pct(it.increase)}`); }
    if (it.src === 'detectada') { score += 1; why.push('no registrada como recibo'); }
    if (streaming.length >= 3 && streaming.includes(it)) { score += 1; why.push(`solapada con ${streaming.length - 1} plataformas más`); }
    if (income && it.monthly / income > 0.03) { score += 1; why.push(`${pct(it.monthly / income, 1)} de tus ingresos`); }
    it.score = score; it.level = score >= 3 ? 'alto' : score >= 2 ? 'medio' : 'bajo'; it.why = why;
  }
  items.sort((a, b) => b.score - a.score || b.annual - a.annual);
  return {items, total, annual: total * 12, share: income ? total / income : NaN, streaming: streaming.length, income};
}

/* ---------- Agregados ---------- */
function avgMonthly(field, n = 3, ym = curYM()) {
  const ms = historyMonths(ym, n); if (!ms.length) return 0;
  return sum(ms, m => monthStats(m)[field]) / ms.length;
}
function rangeMonths(n, endYM = curYM()) { const out = []; for (let i = n - 1; i >= 0; i--) out.push(addMonths(endYM, -i)); return out.filter(m => m >= firstDataYM()); }
/* =========================================================
   Consejos dinámicos: reglas sobre tu comportamiento real
   ========================================================= */
function insights(ym, opts = {}) {
  const out = [];
  const add = (level, title, text, w = 0) => out.push({level, title, text, w});
  const ms = monthStats(ym), isCur = ym === curYM();
  const hist = historyMonths(ym, 6);
  const avgExp = hist.length ? sum(hist, m => monthStats(m).expense) / hist.length : 0;
  const avgInc = hist.length ? sum(hist, m => monthStats(m).income) / hist.length : 0;
  const snap = snapshot(ym);

  if (!S.tx.length) { add('info', 'Empieza registrando tus movimientos', 'Añade tu nómina y los recibos fijos en Planificar → Recibos. Con 2-3 semanas de datos los consejos y la previsión empezarán a ser precisos.'); return out; }

  // 1. Previsión de cierre
  if (isCur) {
    const f = forecast(ym);
    if (f.endLiquid < 0) add('alert', 'Riesgo de cerrar el mes en negativo', `Al ritmo actual tu liquidez disponible a fin de mes sería de ${money(f.endLiquid)}. Necesitas recortar unos ${money0(-f.endLiquid / Math.max(1, f.D - f.d))} al día en gasto variable lo que queda de mes, o retirar parte del ahorro apartado.`, 100);
    else if (f.hist.length && f.curVar > f.histVar * f.histFrac * 1.15 && f.d >= 5) {
      const exceso = f.curVar - f.histVar * f.histFrac;
      add('warn', 'Vas más rápido que de costumbre', `Llevas ${money0(exceso)} más de gasto variable que a estas alturas en tus meses anteriores (+${pct(exceso / (f.histVar * f.histFrac))}). Si mantienes el ritmo, cerrarás con ${money0(f.projVar - f.histVar)} más de gasto que tu media.`, 70);
    } else if (f.hist.length && f.d >= 7 && f.curVar < f.histVar * f.histFrac * 0.85) {
      add('good', 'Gasto por debajo de tu media', `Llevas un ${pct(1 - f.curVar / (f.histVar * f.histFrac))} menos de gasto variable que en meses anteriores a estas alturas. Si lo mantienes, podrías apartar ${money0(f.histVar - f.projVar)} extra al ahorro este mes.`, 40);
    }
  }

  // 2. Topes de gasto
  for (const c of catsOf('gasto').filter(c => c.budget > 0)) {
    const spent = ms.byCat[c.id]?.total || 0, proj = catProjection(c.id, ym), r = spent / c.budget;
    if (r >= 1) add('alert', `Tope superado en ${c.name}`, `Has gastado ${money(spent)} de ${money(c.budget)} (${pct(r)}). Cada euro adicional aquí sale directamente de tu capacidad de ahorro.`, 90);
    else if (isCur && +todayISO().slice(8) >= 7 && proj > c.budget * 1.02) add('warn', `${c.name} va camino de pasarse`, `Llevas ${money(spent)} (${pct(r)} del tope). La proyección al cierre es ${money(proj)}, ${money0(proj - c.budget)} por encima. Margen diario recomendado: ${money(Math.max(0, (c.budget - spent) / Math.max(1, daysIn(ym) - +todayISO().slice(8))))}.`, 75);
    else if (r >= 0.8) add('warn', `${c.name} al ${pct(r)} del tope`, `Te quedan ${money(c.budget - spent)} para el resto del mes.`, 60);
  }

  // 3. Tasa de ahorro
  if (ms.income > 0 && (!isCur || +todayISO().slice(8) >= 20)) {
    if (ms.rate < 0) add('alert', 'Gastas más de lo que ingresas', `Este mes el gasto supera a los ingresos en ${money(-ms.net)}. Si se repite, en 12 meses habrás consumido ${money0(-ms.net * 12)} de tus reservas.`, 85);
    else if (ms.rate < 0.10) add('warn', `Tasa de ahorro del ${pct(ms.rate)}`, `Lo recomendable es al menos un 10-20 %. Subir solo 5 puntos supondría ${money0(ms.income * 0.05 * 12)} más al año.`, 55);
    else if (ms.rate >= 0.2) add('good', `Excelente tasa de ahorro: ${pct(ms.rate)}`, `A este ritmo acumularías ${money0(ms.net * 12)} en un año. Considera automatizar parte en un objetivo de ahorro o inversión.`, 30);
  }

  // 4. Fondo de emergencia
  const fixedAvg = avgExp || ms.expense;
  if (fixedAvg > 0) {
    const cushion = (snap.bank) / fixedAvg;
    if (cushion < 3) add('warn', `Colchón de ${cushion.toFixed(1).replace('.', ',')} meses`, `Tu saldo cubre ${cushion.toFixed(1).replace('.', ',')} meses de gastos. El objetivo prudente son 3-6 meses (${money0(fixedAvg * 3)}–${money0(fixedAvg * 6)}). Crea un objetivo "Fondo de emergencia".`, 50);
    else if (cushion >= 6 && !opts.short) add('info', `Colchón sólido: ${cushion.toFixed(1).replace('.', ',')} meses`, `Tienes más de 6 meses de gastos cubiertos. El exceso sobre ${money0(fixedAvg * 6)} podría rendir más en un depósito o inversión.`, 20);
  }

  // 5. Categorías disparadas
  if (hist.length >= 2) {
    for (const c of ms.cats.slice(0, 6)) {
      const avg = sum(hist, m => monthStats(m).byCat[c.cat]?.total || 0) / hist.length;
      const val = isCur ? catProjection(c.cat, ym) : c.total;
      if ((!isCur || +todayISO().slice(8) >= 10) && avg > 30 && val > avg * 1.3 && val - avg > 40) add('warn', `${catById(c.cat).name}: +${pct(val / avg - 1)} vs. tu media`, `${isCur ? 'Proyectas' : 'Gastaste'} ${money0(val)} frente a ${money0(avg)} habituales. Mantenido 12 meses serían ${money0((val - avg) * 12)} extra.`, 58);
    }
  }

  // 6. Gastos hormiga
  const small = ms.list.filter(x => x.type === 'gasto' && x.amount < 10 && !x.rec);
  if (small.length >= 8) add('info', `${small.length} gastos pequeños este mes`, `Suman ${money(sum(small, x => x.amount))}. Proyectado a un año son ${money0(sum(small, x => x.amount) * 12)}: los "gastos hormiga" suelen ser el ajuste más fácil.`, 35);

  // 7. Fin de semana
  const exp = ms.list.filter(x => x.type === 'gasto' && !x.rec);
  if (exp.length >= 12) {
    const we = sum(exp.filter(x => weekday(x.date) >= 5), x => x.amount), all = sum(exp, x => x.amount);
    if (all && we / all > 0.45) add('info', `El ${pct(we / all)} del gasto variable es en fin de semana`, 'Planificar el ocio del fin de semana con un importe cerrado suele recortar entre un 15 y un 25 % de esta partida.', 25);
  }

  // 8. Suscripciones
  const sa = subscriptionsAnalysis();
  if (sa.items.length) {
    const hi = sa.items.filter(i => i.level === 'alto');
    if (hi.length) add('warn', `${hi.length} suscripción${hi.length > 1 ? 'es' : ''} de riesgo`, `${hi.slice(0, 3).map(i => i.concept).join(', ')}. En total pagas ${money(sa.total)}/mes en suscripciones (${money0(sa.annual)} al año). Revísalas en Planificar → Suscripciones.`, 65);
    else if (sa.share > 0.05) add('info', 'Suscripciones por encima del 5 % de tus ingresos', `${money(sa.total)}/mes (${pct(sa.share, 1)}). Cancelar la menos usada es dinero recurrente recuperado.`, 40);
  }

  // 9. Objetivos
  const avgSave = Math.max(0, avgInc - avgExp);
  for (const g of S.goals) {
    const saved = goalSaved(g.id), left = g.target - saved; if (left <= 0) continue;
    const months = Math.max(1, monthDiff(curYM(), ymOf(g.deadline)) + 1), need = left / months;
    if (avgSave && need > avgSave * 0.9) add('warn', `Objetivo "${g.name}" en riesgo`, `Necesitas ${money0(need)}/mes hasta ${fmtDate(g.deadline)} y tu capacidad media de ahorro es ${money0(avgSave)}/mes. Amplía el plazo o reduce gasto variable.`, 62);
    else if (avgSave && !opts.short) add('good', `"${g.name}" va en plazo`, `Aportando ${money0(need)}/mes lo alcanzarás antes de ${fmtDate(g.deadline)}.`, 15);
  }

  // 10. Recibos y comprometido
  if (isCur && snap.committed > 0 && snap.liquid < snap.committed) add('warn', 'Los recibos pendientes tensan tu liquidez', `Quedan ${money(snap.committed)} en cargos este mes y tu liquidez libre tras ellos es ${money(snap.liquid)}.`, 72);
  const fixedShare = ms.income ? sum(S.recurring.filter(r => r.active && r.type === 'gasto'), monthlyEquiv) / (avgInc || ms.income) : 0;
  if (fixedShare > 0.6) add('warn', `Tus gastos fijos son el ${pct(fixedShare)} de tus ingresos`, 'Por encima del 50-60 % queda poco margen ante imprevistos. Renegociar seguros, tarifas o suministros tiene efecto todos los meses.', 45);

  // 11. 50/30/20
  if (ms.income > 0 && ms.expense > 0 && !opts.short && (!isCur || +todayISO().slice(8) >= 25)) {
    const n = ms.groups.necesidad / ms.income, w = ms.groups.deseo / ms.income;
    if (w > 0.35) add('info', `Deseos: ${pct(w)} de tus ingresos`, `La regla 50/30/20 sugiere ≈30 %. Bajar al 30 % liberaría ${money0((w - 0.3) * ms.income)} al mes.`, 30);
    if (n > 0.6) add('info', `Necesidades: ${pct(n)} de tus ingresos`, 'Por encima del 50-60 %: revisa vivienda, suministros y seguros, que son los costes con más impacto a largo plazo.', 28);
  }

  if (pendingTx().length) add('gold', `${pendingTx().length} movimientos por categorizar`, 'Mientras no tengan categoría, el quesito, los topes y los consejos no son exactos. Asígnala desde el aviso del Resumen: se hace por grupos de concepto.', 80);
  if (isCur && typeof savingsAccs === 'function' && savingsAccs().length) { const sf = savingsFlow(ym); if (sf.out + sf.spent > 0 && sf.net < sf.inn * 0.5) add('warn', `Estás tirando del ahorro: ${money0(sf.out + sf.spent)} este mes`, `Has metido ${money0(sf.inn)} y sacado o gastado ${money0(sf.out + sf.spent)} desde tu cuenta de ahorro. Lo que de verdad ahorras este mes son ${money0(sf.net)}. Mira la tarjeta "Hasta la nómina" para ajustar el gasto diario.`, 74); }
  // 12. Copia de seguridad
  const lb = S.settings.lastBackup;
  if (S.tx.length > 15 && (!lb || (Date.now() - new Date(lb).getTime()) / 864e5 > 14)) add('gold', 'Haz una copia de seguridad', lb ? `La última fue el ${fmtDate(lb.slice(0, 10))}. Guarda una en Archivos o iCloud desde Ajustes.` : 'Aún no tienes ninguna. Tus datos viven solo en este iPhone: exporta una copia desde Ajustes → Copia de seguridad.', 66);

  return out.sort((a, b) => b.w - a.w);
}

/* =========================================================
   Gráficos SVG
   ========================================================= */
function donutSVG(parts, total, label) {
  const R = 60, C = 2 * Math.PI * R; let acc = 0;
  const gap = parts.length > 1 ? 2 : 0;
  const arcs = parts.map(p => {
    const len = total ? p.value / total * C : 0, seg = Math.max(0, len - gap);
    const s = `<circle data-cat="${p.id}" r="${R}" cx="75" cy="75" fill="none" stroke="${p.color}" stroke-width="18" stroke-dasharray="${seg} ${C - seg}" stroke-dashoffset="${-acc}"/>`;
    acc += len; return s;
  }).join('');
  return `<div class="donut"><svg viewBox="0 0 150 150"><circle r="${R}" cx="75" cy="75" fill="none" stroke="var(--card2)" stroke-width="18"/>${arcs}</svg>
    <div class="center"><span>${esc(label)}</span><b class="num">${money0(total)}</b></div></div>`;
}
function niceMax(v) { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); return Math.ceil(v / p * 2) / 2 * p; }
const kfmt = v => PRIV() ? '•••' : Math.abs(v) >= 1000 ? (v / 1000).toFixed(Math.abs(v) >= 10000 ? 0 : 1).replace('.', ',') + 'k' : Math.round(v);
function barsSVG(months, opt = {}) {
  const W = 360, H = 190, L = 34, B = 22, T = 10, iw = W - L - 6, ih = H - B - T;
  const data = months.map(m => monthStats(m, false));
  const max = niceMax(Math.max(1, ...data.map(d => Math.max(d.income, d.expense))));
  const bw = iw / data.length;
  const y = v => T + ih - v / max * ih;
  let g = '';
  for (let i = 0; i <= 4; i++) { const v = max * i / 4; g += `<line x1="${L}" x2="${W - 4}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 5}" y="${y(v) + 3}" text-anchor="end">${kfmt(v)}</text>`; }
  data.forEach((d, i) => {
    const x = L + i * bw, w = Math.min(14, bw * 0.3);
    g += `<rect x="${x + bw / 2 - w - 1}" y="${y(d.income)}" width="${w}" height="${ih + T - y(d.income)}" rx="3" fill="var(--pos)" opacity=".85"/>`;
    g += `<rect x="${x + bw / 2 + 1}" y="${y(d.expense)}" width="${w}" height="${ih + T - y(d.expense)}" rx="3" fill="var(--navy)"/>`;
    g += `<text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${MONTHS_S[ymParts(d.ym)[1] - 1]}</text>`;
  });
  const pts = data.map((d, i) => `${L + i * bw + bw / 2},${y(Math.max(0, d.net))}`).join(' ');
  g += `<polyline points="${pts}" fill="none" stroke="var(--gold)" stroke-width="2" stroke-dasharray="4 3"/>`;
  data.forEach((d, i) => g += `<circle cx="${L + i * bw + bw / 2}" cy="${y(Math.max(0, d.net))}" r="3" fill="var(--gold)"/>`);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}">${g}</svg>
  <div class="row" style="gap:14px;font-size:12px;color:var(--ink2);margin-top:6px"><span class="row" style="gap:5px"><i class="dot" style="background:var(--pos)"></i>Ingresos</span><span class="row" style="gap:5px"><i class="dot" style="background:var(--navy)"></i>Gastos</span><span class="row" style="gap:5px"><i class="dot" style="background:var(--gold)"></i>Ahorro neto</span></div>`;
}
function forecastSVG(f) {
  const W = 360, H = 150, L = 38, B = 20, T = 10, iw = W - L - 8, ih = H - B - T;
  const vals = f.series.flatMap(p => [p.v + (p.band || 0), p.v - (p.band || 0)]).concat([f.start]);
  let mn = Math.min(...vals), mx = Math.max(...vals); if (mx - mn < 1) { mx += 50; mn -= 50; }
  const pad_ = (mx - mn) * 0.1; mn -= pad_; mx += pad_;
  const x = d => L + (d / f.D) * iw, y = v => T + ih - (v - mn) / (mx - mn) * ih;
  let g = '';
  for (let i = 0; i <= 3; i++) { const v = mn + (mx - mn) * i / 3; g += `<line x1="${L}" x2="${W - 4}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 5}" y="${y(v) + 3}" text-anchor="end">${kfmt(v)}</text>`; }
  if (mn < 0 && mx > 0) g += `<line x1="${L}" x2="${W - 4}" y1="${y(0)}" y2="${y(0)}" stroke="var(--neg)" stroke-dasharray="2 3" opacity=".6"/>`;
  const real = [{day: 0, v: f.start}, ...f.series.filter(p => p.real)];
  const proj = f.series.filter(p => !p.real);
  g += `<polyline points="${real.map(p => `${x(p.day)},${y(p.v)}`).join(' ')}" fill="none" stroke="var(--navy)" stroke-width="2.4" stroke-linejoin="round"/>`;
  if (proj.length) {
    const last = real.at(-1);
    const up = [last, ...proj].map(p => `${x(p.day)},${y(p.v + (p.band || 0))}`), dn = [last, ...proj].reverse().map(p => `${x(p.day)},${y(p.v - (p.band || 0))}`);
    g += `<polygon points="${up.concat(dn).join(' ')}" fill="var(--gold)" opacity=".16"/>`;
    g += `<polyline points="${[last, ...proj].map(p => `${x(p.day)},${y(p.v)}`).join(' ')}" fill="none" stroke="var(--gold)" stroke-width="2.2" stroke-dasharray="5 4"/>`;
    g += `<circle cx="${x(last.day)}" cy="${y(last.v)}" r="4" fill="var(--navy)" stroke="var(--card)" stroke-width="2"/>`;
    g += `<circle cx="${x(proj.at(-1).day)}" cy="${y(proj.at(-1).v)}" r="4" fill="var(--gold)"/>`;
  }
  [1, 10, 20, f.D].forEach(d => g += `<text x="${x(d)}" y="${H - 5}" text-anchor="middle">${d}</text>`);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}">${g}</svg>`;
}
function ringSVG(p, color) {
  const R = 27, C = 2 * Math.PI * R, l = clamp(p, 0, 1) * C;
  return `<div class="ring"><svg viewBox="0 0 64 64"><circle r="${R}" cx="32" cy="32" fill="none" stroke="var(--card2)" stroke-width="6"/><circle r="${R}" cx="32" cy="32" fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${l} ${C}"/></svg><b>${Math.round(clamp(p, 0, 9.99) * 100)}%</b></div>`;
}
/* =========================================================
   Vistas
   ========================================================= */
const ui = {tab: 'home', month: curYM(), open: new Set(), q: '', ftype: 'all', fcat: 'all', fscope: 'month', calDay: null, plan: 'budgets', period: 6};
const IC = {
  chev: '<svg class="chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  left: '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  dl: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
  doc: '<svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/></svg>',
  grid: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M10 4v16"/></svg>',
};
const initials = s => (s || '?').trim().slice(0, 1).toUpperCase();

function header(title, kicker, right = '') {
  return `<div class="top"><div><div class="kicker">${esc(kicker)}</div><h1>${esc(title)}</h1></div>${right}</div>`;
}
function monthBar() {
  const isCur = ui.month === curYM(), canBack = ui.month > addMonths(firstDataYM(), -1);
  return `<div class="monthbar"><button data-act="mprev" ${canBack ? '' : 'disabled'} aria-label="Mes anterior">${IC.left}</button>
    <div class="lbl">${monthName(ui.month)}<small>${isCur ? 'Mes en curso' : 'Histórico · toca para volver a hoy'}</small></div>
    <button data-act="mnext" ${isCur ? 'disabled' : ''} aria-label="Mes siguiente">${IC.right}</button></div>`;
}
const gearBtn = '<button class="iconbtn" data-act="settings" aria-label="Ajustes">' + IC.gear + '</button>';
function txRow(x) {
  const c = catById(x.cat);
  return `<div class="sw"><div class="sw-act"><button data-swdup="${x.id}">Duplicar</button><button class="del" data-swdel="${x.id}">Eliminar</button></div><button class="item" data-edit="${x.id}"><div class="avatar" style="background:${c.color}">${esc(initials(c.name))}</div>
    <div class="grow"><div class="t ell">${esc(x.concept || c.name)}</div><div class="s ell">${esc(c.name)} · ${fmtDate(x.date)}${x.rec ? ' · <span class="pill gold">Recibo</span>' : ''}</div></div>
    <div class="a num ${x.type === 'ingreso' ? 'pos' : ''}">${signed(x.amount, x.type)}</div></button></div>`;
}
function bigMoney(n) {
  const s = money(n), m = s.match(/^(.*?)([,]\d\d)(\s?\D*)$/);
  return m ? `${esc(m[1])}<span class="cents">${m[2]}</span>${esc(m[3])}` : esc(s);
}

/* ---------- Resumen ---------- */
function viewHome() {
  const ym = ui.month, ms = monthStats(ym), snap = snapshot(ym), isCur = ym === curYM();
  const hello = S.settings.name ? `Hola, ${S.settings.name}` : 'Tus finanzas';
  let h = header('Resumen', hello, gearBtn) + monthBar();
  h += `<section class="hero"><div class="lab">${isCur ? 'Liquidez disponible' : 'Liquidez al cierre de ' + MONTHS[ymParts(ym)[1] - 1]}</div>
    <div class="big num" data-v="${snap.liquid}">${bigMoney(snap.liquid)}</div>
    <div class="note">${isCur ? 'Descontados ahorro apartado y recibos pendientes del mes' : 'Saldo al cierre menos ahorro apartado'}</div>
    <div class="split"><div><span>Saldo en cuenta</span><b class="num">${money0(snap.bank)}</b></div>
    <div><span>Ahorro apartado</span><b class="num">${money0(snap.saved)}</b></div>
    <div><span>${isCur ? 'Comprometido' : 'Neto del mes'}</span><b class="num">${isCur ? money0(snap.committed) : money0(ms.net)}</b></div></div></section>`;
  if (isCur) h += accountsStrip();
  h += pendingBanner();
  h += dupBanner();
  if (isCur) h += paydayCard();
  if (isCur) h += todayCard();
  if (isCur) h += antCard();
  h += `<div class="kpis"><div class="kpi"><span>Ingresos</span><b class="num pos">${money0(ms.income)}</b></div>
    <div class="kpi"><span>Gastos</span><b class="num">${money0(ms.expense)}</b></div>
    <div class="kpi"><span>Balance del mes</span><b class="num ${ms.net < 0 ? 'neg' : ''}">${money0(ms.net)}</b></div>
    <div class="kpi"><span>Tasa de ahorro</span><b class="num">${ms.income ? pct(ms.rate) : '—'}</b></div></div>`;

  if (isCur) h += savingsCard(false);
  h += yoyCard(ym);
  // Previsión
  if (isCur) {
    const f = forecast(ym);
    h += `<div class="card"><div class="row between"><h2 style="margin:0">Previsión de cierre</h2><span class="pill ${f.conf === 'alta' ? 'pos' : f.conf === 'media' ? 'gold' : ''}">Precisión ${f.conf}</span></div>
      <div class="row between" style="margin:12px 0 4px;align-items:flex-end"><div><div class="sub">Saldo estimado a ${daysIn(ym)} de ${MONTHS[ymParts(ym)[1] - 1]}</div>
      <div class="forecast-num num ${f.end < 0 ? 'neg' : ''}">${money0(f.end)}</div><div class="sub num">± ${money0(f.band)} · liquidez ${money0(f.endLiquid)}</div></div>
      <div style="text-align:right" class="sub num">Gasto previsto<br><b style="color:var(--ink);font-size:16px">${money0(f.projExpense)}</b></div></div>
      ${forecastSVG(f)}
      <p class="sub" style="margin:8px 0 0;line-height:1.45">Gasto variable: ${money0(f.curVar)} hasta hoy → ${money0(f.projVar)} estimados. Recibos pendientes ${money0(f.pendExp)}${f.pendInc + f.remInc > 0 ? ` · ingresos esperados ${money0(f.pendInc + f.remInc)}` : ''}. Método: ${esc(f.method)}.</p></div>`;
  }

  // Quesito
  const cats = ms.cats;
  h += `<div class="card"><h2>Gasto por categoría</h2>`;
  if (!cats.length) h += `<div class="empty"><b>Sin gastos este mes</b>Pulsa el botón dorado para añadir el primero.</div>`;
  else {
    const top = cats.slice(0, 7), rest = cats.slice(7);
    const parts = top.map(c => ({id: c.cat, value: c.total, color: catById(c.cat).color}));
    if (rest.length) parts.push({id: '_rest', value: sum(rest, c => c.total), color: '#9AA3AF'});
    h += `<div class="donut-wrap">${donutSVG(parts, ms.expense, 'Gastado')}<div class="legend">${top.map(c => { const k = catById(c.cat); return `<button data-jump="${c.cat}"><i class="dot" style="background:${k.color}"></i><span class="ell">${esc(k.name)}</span><b class="num">${pct(c.total / ms.expense)}</b></button>`; }).join('')}
      ${rest.length ? `<button><i class="dot" style="background:#9AA3AF"></i><span class="ell">Otras (${rest.length})</span><b class="num">${pct(sum(rest, c => c.total) / ms.expense)}</b></button>` : ''}</div></div>`;
  }
  h += `</div>`;

  // Acordeón por categoría
  if (cats.length) {
    h += `<div class="sec-title">Detalle mensual<small>${ms.list.filter(x => x.type === 'gasto').length} gastos</small></div><div class="card" style="padding:4px 16px">`;
    for (const c of cats) {
      const k = catById(c.cat), open = ui.open.has(c.cat), b = k.budget;
      const r = b ? c.total / b : 0;
      h += `<div class="acc ${open ? 'open' : ''}" id="acc-${c.cat}"><button class="acc-h" data-acc="${c.cat}">${IC.chev}<i class="dot" style="background:${k.color}"></i>
        <div class="grow"><div class="row between"><span class="ell" style="font-weight:500">${esc(k.name)}</span><b class="num">${money(c.total)}</b></div>
        <div class="row between sub" style="font-size:12px;margin-top:1px"><span>${c.items.length} mov. · ${pct(c.total / ms.expense)}</span>${b ? `<span class="${r >= 1 ? 'neg' : r >= .8 ? 'warn' : ''}">tope ${money0(b)}</span>` : ''}</div>
        ${b ? `<div class="bar"><i class="${r >= 1 ? 'neg' : r >= .8 ? 'warn' : ''}" style="width:${clamp(r, 0, 1) * 100}%"></i></div>` : ''}</div></button>
        <div class="acc-b">${c.items.map(x => `<div class="mini-row" data-edit="${x.id}"><span class="d">${fmtDate(x.date)}</span><span class="grow ell">${esc(x.concept || '—')}${x.rec ? ' <span class="pill gold">Recibo</span>' : ''}</span><b class="num">${money(x.amount)}</b></div>`).join('')}</div></div>`;
    }
    h += `</div>`;
  }

  // Consejos
  const tips = insights(ym, {short: true}).slice(0, 5);
  if (tips.length) h += `<div class="sec-title">Consejos para ti<small>según tu comportamiento</small></div><div class="tips">${tips.map(t => `<div class="tip ${t.level}"><div><b>${esc(t.title)}</b><p>${esc(t.text)}</p></div></div>`).join('')}</div>`;

  // Últimos
  const last = txIn(ym).sort((a, b) => b.date.localeCompare(a.date) || 0).slice(0, 5);
  if (last.length) h += `<div class="sec-title">Últimos movimientos<button class="link" data-tabgo="moves">Ver todos</button></div><div class="list">${last.map(txRow).join('')}</div>`;
  return h;
}

/* ---------- Movimientos ---------- */
function viewMoves() {
  let h = header('Movimientos', 'Registro', `<div class="row" style="gap:8px"><button class="iconbtn" data-act="import" aria-label="Importar extracto">${IC.dl}</button>${gearBtn}</div>`);
  h += `<div class="search">${IC.search}<input id="q" type="search" placeholder="Buscar concepto, categoría o importe" value="${esc(ui.q)}" autocomplete="off"></div>`;
  const chip = (k, v, l) => `<button class="chip ${ui[k] === v ? 'on' : ''}" data-f="${k}" data-v="${v}">${l}</button>`;
  h += `<div class="chips">${chip('fscope', 'month', 'Mes visible')}${chip('fscope', 'all', 'Todo el historial')}${chip('ftype', 'all', 'Todos')}${chip('ftype', 'gasto', 'Gastos')}${chip('ftype', 'ingreso', 'Ingresos')}${chip('ftype', 'rec', 'Recibos')}${S.tx.some(x => x.type === 'transfer') ? chip('ftype', 'transfer', 'Traspasos') : ''}${pendingTx().length ? chip('ftype', 'pend', `Por categorizar (${pendingTx().length})`) : ''}</div>`;
  h += pendingBanner();
  h += `<div class="chips"><button class="chip ${ui.fcat === 'all' ? 'on' : ''}" data-f="fcat" data-v="all">Todas las categorías</button>${S.categories.map(c => `<button class="chip ${ui.fcat === c.id ? 'on' : ''}" data-f="fcat" data-v="${c.id}"><i class="dot" style="background:${c.color}"></i>${esc(c.name)}</button>`).join('')}</div>`;
  if (activeAccounts().length > 1) h += `<div class="chips"><button class="chip ${!ui.facc ? 'on' : ''}" data-facc-filter="">Todas las cuentas</button>${S.accounts.map(a => `<button class="chip ${ui.facc === a.id ? 'on' : ''}" data-facc-filter="${a.id}"><i class="dot" style="background:${a.color}"></i>${esc(a.name)}</button>`).join('')}</div>`;
  if (ui.fscope === 'month') h += monthBar();
  let L = ui.fscope === 'month' ? txIn(ui.month) : S.tx.slice();
  if (ui.facc) L = L.filter(x => accOf(x) === ui.facc || x.accTo === ui.facc);
  if (ui.ftype === 'rec') L = L.filter(x => x.rec); else if (ui.ftype === 'pend') L = L.filter(x => x.cat === PEND); else if (ui.ftype !== 'all') L = L.filter(x => x.type === ui.ftype);
  if (ui.fcat !== 'all') L = L.filter(x => x.cat === ui.fcat);
  const q = normConcept(ui.q);
  if (q) { const qa = parseAmount(ui.q); L = L.filter(x => normConcept(x.concept + ' ' + (x.note || '') + ' ' + catById(x.cat).name).includes(q) || (qa && Math.abs(x.amount - qa) < 0.01)); }
  L.sort((a, b) => b.date.localeCompare(a.date));
  const inc = sum(L.filter(x => x.type === 'ingreso'), x => x.amount), exp = sum(L.filter(x => x.type === 'gasto'), x => x.amount);
  if (ui.facc) h += accountMini(ui.facc);
  h += `<div class="kpis"><div class="kpi"><span>Ingresos (${L.filter(x => x.type === 'ingreso').length})</span><b class="num pos">${money(inc)}</b></div><div class="kpi"><span>Gastos (${L.filter(x => x.type === 'gasto').length})</span><b class="num">${money(exp)}</b></div></div>`;
  if (!L.length) return h + `<div class="list"><div class="empty"><b>Nada por aquí</b>${q || ui.fcat !== 'all' || ui.ftype !== 'all' ? 'Prueba a cambiar la búsqueda o los filtros.' : 'Añade un movimiento con el botón dorado.'}</div></div>`;
  const days = {}; L.slice(0, 400).forEach(x => (days[x.date] ||= []).push(x));
  for (const [d, xs] of Object.entries(days)) {
    const net = sum(xs, flow);
    h += `<div class="day-h"><span>${fmtDateLong(d)}${ui.fscope === 'all' ? ' ' + d.slice(0, 4) : ''}</span><span class="num">${net >= 0 ? '+' : '−'}${money(Math.abs(net))}</span></div><div class="list">${xs.map(txRow).join('')}</div>`;
  }
  if (L.length > 400) h += `<p class="sub" style="text-align:center">Mostrando 400 de ${L.length}. Afina con la búsqueda.</p>`;
  return h;
}

/* ---------- Calendario (mapa de calor) ---------- */
function viewCalendar() {
  const ym = ui.month, D = daysIn(ym), first = weekday(ym + '-01'), t = todayISO();
  let h = header('Calendario', 'Mapa de calor del gasto', gearBtn);
  h += `<div class="seg"><button class="${ui.calMode !== 'year' ? 'on' : ''}" data-calmode="month">Mes</button><button class="${ui.calMode === 'year' ? 'on' : ''}" data-calmode="year">Año</button></div>`;
  if (ui.calMode === 'year') return h + yearHeat();
  h += monthBar();
  const daily = {}, incDay = {}, recDay = {};
  for (const x of txIn(ym)) { if (x.type === 'gasto') daily[x.date] = (daily[x.date] || 0) + x.amount; else if (x.type === 'ingreso') incDay[x.date] = 1; }
  if (ym === curYM()) for (const p of pendingRecurring(ym)) recDay[p.date] = 1;
  // Umbrales: cuantiles del gasto diario variable de los últimos 4 meses + mes visible
  const ref = [];
  for (let i = 0; i < 4; i++) { const m = addMonths(ym, -i); const dd = {}; txIn(m).filter(x => x.type === 'gasto').forEach(x => dd[x.date] = (dd[x.date] || 0) + x.amount); ref.push(...Object.values(dd)); }
  ref.sort((a, b) => a - b);
  const q = p => ref.length ? ref[Math.min(ref.length - 1, Math.floor(p * ref.length))] : 0;
  const th = [q(.2), q(.45), q(.7), q(.9)];
  const lvl = v => !v ? 0 : v <= th[0] ? 1 : v <= th[1] ? 2 : v <= th[2] ? 3 : v <= th[3] ? 4 : 5;
  h += `<div class="card"><div class="cal">${WD.map(w => `<div class="wd">${w}</div>`).join('')}${'<div></div>'.repeat(first)}`;
  for (let i = 1; i <= D; i++) {
    const ds = `${ym}-${pad(i)}`, v = daily[ds] || 0;
    h += `<button class="c l${lvl(v)} ${ds === t ? 'today' : ''} ${ui.calDay === ds ? 'sel' : ''} ${ds > t ? 'future' : ''}" data-day="${ds}">${i}${v ? `<em class="num">${kfmt(v)}</em>` : ''}${incDay[ds] ? '<i></i>' : ''}${recDay[ds] ? '<i class="r"></i>' : ''}</button>`;
  }
  h += `</div><div class="heat-legend"><span>Menos</span>${[0, 1, 2, 3, 4, 5].map(i => `<i style="background:var(--h${i})"></i>`).join('')}<span>Más</span></div>
    <div class="row sub" style="gap:14px;font-size:12px;margin-top:8px"><span class="row" style="gap:5px"><i class="dot" style="background:var(--pos);width:6px;height:6px"></i>Ingreso</span><span class="row" style="gap:5px"><i class="dot" style="background:var(--gold);width:6px;height:6px"></i>Recibo pendiente</span></div></div>`;
  // Estadísticas del mes
  const vals = Object.values(daily), spentDays = vals.length, total = sum(vals);
  const elapsed = ym === curYM() ? +t.slice(8) : D;
  const byWd = Array(7).fill(0); Object.entries(daily).forEach(([d, v]) => byWd[weekday(d)] += v);
  const maxWd = byWd.indexOf(Math.max(...byWd));
  const peak = Object.entries(daily).sort((a, b) => b[1] - a[1])[0];
  h += `<div class="kpis"><div class="kpi"><span>Media diaria</span><b class="num">${money(total / Math.max(1, elapsed))}</b></div>
    <div class="kpi"><span>Días sin gasto</span><b class="num">${Math.max(0, elapsed - Object.keys(daily).filter(d => d <= t).length)}</b><small>de ${elapsed} días</small></div>
    <div class="kpi"><span>Día más caro</span><b class="num">${peak ? money0(peak[1]) : '—'}</b><small>${peak ? fmtDate(peak[0]) : ''}</small></div>
    <div class="kpi"><span>Día de la semana</span><b style="text-transform:capitalize">${total ? WDL[maxWd] : '—'}</b><small>${total ? pct(byWd[maxWd] / total) + ' del gasto' : ''}</small></div></div>`;
  // Detalle del día
  if (ui.calDay && ymOf(ui.calDay) === ym) {
    const xs = S.tx.filter(x => x.date === ui.calDay).sort((a, b) => a.type.localeCompare(b.type));
    const pend = pendingRecurring(ym).filter(p => p.date === ui.calDay);
    h += `<div class="sec-title">${fmtDateLong(ui.calDay)}<button class="link" data-addday="${ui.calDay}">Añadir</button></div>`;
    h += `<div class="list">${xs.map(txRow).join('')}${pend.map(p => `<div class="item"><div class="avatar" style="background:var(--gold)">R</div><div class="grow"><div class="t">${esc(p.r.concept)}</div><div class="s">Recibo programado · ${esc(catById(p.r.cat).name)}</div></div><div class="a num">${signed(p.amount, p.type)}</div></div>`).join('')}
      ${!xs.length && !pend.length ? '<div class="empty">Sin movimientos este día</div>' : ''}</div>`;
  } else h += `<p class="sub" style="text-align:center">Toca un día para ver su detalle</p>`;
  return h;
}

/* ---------- Planificar ---------- */
function viewPlan() {
  let h = header('Planificar', 'Control y objetivos', gearBtn);
  const segs = [['budgets', 'Topes'], ['savings', 'Ahorro'], ['bills', 'Recibos'], ['subs', 'Suscrip.'], ['sim', '¿Y si?']];
  h += `<div class="seg">${segs.map(([k, l]) => `<button class="${ui.plan === k ? 'on' : ''}" data-plan="${k}">${l}</button>`).join('')}</div>`;
  if (ui.plan === 'budgets') h += planBudgets();
  if (ui.plan === 'savings') h += planSavings();
  if (ui.plan === 'bills') h += planBills();
  if (ui.plan === 'subs') h += planSubs();
  if (ui.plan === 'sim') h += planSim();
  return h;
}
function planBudgets() {
  const ym = ui.month, ms = monthStats(ym);
  const cs = catsOf('gasto');
  const totB = sum(cs, c => c.budget || 0), totS = sum(cs.filter(c => c.budget), c => ms.byCat[c.id]?.total || 0);
  let h = monthBar();
  h += `<div class="card"><div class="row between"><div><div class="sub">Topes definidos</div><div class="forecast-num num">${money0(totS)} <span class="sub" style="font-size:16px">/ ${money0(totB)}</span></div></div>${ringSVG(totB ? totS / totB : 0, totS > totB ? 'var(--neg)' : 'var(--gold)')}</div>
    <p class="sub" style="margin:8px 0 0">Toca una categoría para fijar o cambiar su tope mensual. La proyección estima cómo cerrará el mes al ritmo actual.</p></div>`;
  h += `<div class="list">`;
  for (const c of cs) {
    const spent = ms.byCat[c.id]?.total || 0, b = c.budget, proj = b ? catProjection(c.id, ym) : 0, r = b ? spent / b : 0;
    const cls = r >= 1 ? 'neg' : (proj > b && ym === curYM()) || r >= .8 ? 'warn' : 'pos';
    h += `<button class="item" data-budget="${c.id}" style="display:block"><div class="row"><i class="dot" style="background:${c.color}"></i><span class="grow ell" style="font-weight:500">${esc(c.name)}</span>
      <span class="num">${money0(spent)}${b ? ` <span class="muted">/ ${money0(b)}</span>` : ''}</span></div>
      ${b ? `<div class="bar"><i class="${cls}" style="width:${clamp(r, 0, 1) * 100}%"></i></div><div class="row between sub" style="font-size:12px;margin-top:5px"><span>${r >= 1 ? 'Superado en ' + money0(spent - b) : 'Quedan ' + money0(b - spent)}</span>${ym === curYM() ? `<span class="${proj > b ? 'warn' : ''}">Proyección ${money0(proj)}</span>` : `<span>${pct(r)}</span>`}</div>` : `<div class="sub" style="font-size:12px;margin-top:4px">Sin tope · toca para definirlo</div>`}</button>`;
  }
  return h + `</div>`;
}
function planSavings() {
  const t = todayISO(), saved = savingsAt(t), free = round2(saved - sum(S.goals, g => goalSaved(g.id)));
  let h = savingsCard(true) + `<section class="hero"><div class="lab">Ahorro apartado</div><div class="big num">${bigMoney(saved)}</div><div class="note">Sigue en tu cuenta pero no cuenta como liquidez disponible</div>
    <div class="split"><div><span>En objetivos</span><b class="num">${money0(saved - free)}</b></div><div><span>Libre</span><b class="num">${money0(free)}</b></div><div><span>Este mes</span><b class="num">${money0(sum(S.savings.filter(s => ymOf(s.date) === curYM()), s => s.amount))}</b></div></div></section>`;
  h += `<div class="btns" style="margin-bottom:14px"><button class="btn gold" data-act="saveIn">${IC.plus}Apartar</button><button class="btn ghost" data-act="saveOut">Retirar</button></div>`;
  h += `<div class="sec-title">Objetivos de ahorro<button class="link" data-act="goalNew">Nuevo</button></div>`;
  if (!S.goals.length) h += `<div class="card"><div class="empty"><b>Define tu primer objetivo</b>Fondo de emergencia, viaje, entrada de un piso… con importe y fecha límite. Te diré cuánto apartar cada mes.</div></div>`;
  const avgSave = Math.max(0, avgMonthly('income', 3) - avgMonthly('expense', 3));
  for (const g of S.goals) {
    const s = goalSaved(g.id), p = g.target ? s / g.target : 0, left = Math.max(0, g.target - s);
    const months = Math.max(1, monthDiff(curYM(), ymOf(g.deadline)) + 1), need = left / months;
    const overdue = g.deadline < t && left > 0;
    const status = left <= 0 ? ['pos', 'Conseguido'] : overdue ? ['neg', 'Vencido'] : avgSave && need > avgSave * .9 ? ['neg', 'En riesgo'] : avgSave && need > avgSave * .5 ? ['warn', 'Ajustado'] : ['pos', 'En camino'];
    h += `<div class="card"><div class="goal">${ringSVG(p, g.color || 'var(--gold)')}<div class="grow"><div class="row between"><b class="ell" style="font-size:16px">${esc(g.name)}</b><span class="pill ${status[0]}">${status[1]}</span></div>
      <div class="num" style="margin:3px 0">${money0(s)} <span class="muted">de ${money0(g.target)}</span></div>
      <div class="sub" style="font-size:12px">Límite ${fmtDate(g.deadline)} ${g.deadline.slice(0, 4)}${left > 0 ? ` · ${money0(need)}/mes durante ${months} mes${months > 1 ? 'es' : ''}` : ''}</div></div></div>
      <div class="row" style="margin-top:12px;gap:8px"><button class="btn sm gold" data-goalin="${g.id}">Aportar</button><button class="btn sm ghost" data-goalout="${g.id}">Retirar</button><span class="grow"></span><button class="link" data-goaledit="${g.id}">Editar</button></div></div>`;
  }
  const mv = S.savings.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
  if (mv.length) h += `<div class="sec-title">Historial de ahorro</div><div class="list">${mv.map(s => `<button class="item" data-sedit="${s.id}"><div class="avatar" style="background:${s.amount >= 0 ? 'var(--gold)' : '#7A8BA6'}">${s.amount >= 0 ? '↑' : '↓'}</div><div class="grow"><div class="t ell">${esc(s.concept || (s.amount >= 0 ? 'Apartado' : 'Retirada'))}</div><div class="s">${fmtDate(s.date)} ${s.date.slice(0, 4)}${s.goal ? ' · ' + esc(S.goals.find(g => g.id === s.goal)?.name || '') : ''}</div></div><div class="a num">${s.amount >= 0 ? '+' : '−'}${money(Math.abs(s.amount))}</div></button>`).join('')}</div>`;
  return h;
}
function planBills() {
  const act = S.recurring.filter(r => r.active), exp = act.filter(r => r.type === 'gasto');
  const monthly = sum(exp, monthlyEquiv), pend = pendingRecurring(curYM());
  let h = `<div class="card"><div class="row between"><div><div class="sub">Compromiso mensual medio</div><div class="forecast-num num">${money0(monthly)}</div><div class="sub">${money0(monthly * 12)} al año · ${exp.length} recibos activos</div></div>
    <div style="text-align:right"><div class="sub">Pendiente este mes</div><b class="num" style="font-size:18px">${money0(sum(pend.filter(p => p.type === 'gasto'), p => p.amount))}</b></div></div>
    <p class="sub" style="margin:10px 0 0">Los recibos se registran solos en su fecha de cargo. Hasta entonces, su importe se descuenta de tu liquidez disponible como dinero comprometido.</p></div>`;
  h += `<button class="btn" data-act="recNew" style="margin-bottom:14px">${IC.plus}Nuevo recibo o pago domiciliado</button>`;
  if (pend.length) h += `<div class="sec-title">Próximos cargos de ${MONTHS[ymParts(curYM())[1] - 1]}</div><div class="list">${pend.map(p => `<button class="item" data-recedit="${p.r.id}"><div class="avatar" style="background:${catById(p.r.cat).color}">${pad(+p.date.slice(8))}</div><div class="grow"><div class="t ell">${esc(p.r.concept)}</div><div class="s">${fmtDateLong(p.date)}</div></div><div class="a num ${p.type === 'ingreso' ? 'pos' : ''}">${signed(p.amount, p.type)}</div></button>`).join('')}</div>`;
  h += `<div class="sec-title">Todos los recibos</div>`;
  if (!S.recurring.length) return h + `<div class="card"><div class="empty"><b>Sin recibos</b>Añade alquiler, luz, móvil, seguros, gimnasio… y también tu nómina como ingreso periódico.</div></div>`;
  h += `<div class="list">${S.recurring.slice().sort((a, b) => (b.active - a.active) || a.day - b.day).map(r => { const n = nextCharge(r); return `<button class="item" data-recedit="${r.id}" style="${r.active ? '' : 'opacity:.5'}"><div class="avatar" style="background:${catById(r.cat).color}">${esc(initials(r.concept))}</div>
    <div class="grow"><div class="t ell">${esc(r.concept)}${r.sub ? ' <span class="pill gold">Suscripción</span>' : ''}</div><div class="s ell">${FREQS[r.freq]} · día ${r.day} · ${r.active ? (n ? 'próximo ' + fmtDate(n) : 'finalizado') : 'pausado'}</div></div>
    <div class="a num ${r.type === 'ingreso' ? 'pos' : ''}">${signed(r.amount, r.type)}</div></button>`; }).join('')}</div>`;
  return h;
}
function planSubs() {
  const a = subscriptionsAnalysis();
  let h = `<div class="card"><div class="row between"><div><div class="sub">Gasto en suscripciones</div><div class="forecast-num num">${money(a.total)}<span class="sub" style="font-size:15px"> /mes</span></div><div class="sub">${money0(a.annual)} al año${isFinite(a.share) ? ` · ${pct(a.share, 1)} de tus ingresos` : ''}</div></div>
    ${ringSVG(isFinite(a.share) ? a.share / 0.1 : 0, a.share > .1 ? 'var(--neg)' : a.share > .05 ? 'var(--warn)' : 'var(--pos)')}</div>
    <p class="sub" style="margin:10px 0 0">El anillo compara con un máximo prudente del 10 % de los ingresos. Analizo tus recibos y busco cargos repetidos de importe similar en los últimos 6 meses aunque no los hayas registrado como recibo.</p></div>`;
  if (!a.items.length) return h + `<div class="card"><div class="empty"><b>No se detectan suscripciones</b>Marca un recibo como "suscripción" o usa la categoría Suscripciones.</div></div>`;
  const lv = {alto: 'neg', medio: 'warn', bajo: 'pos'};
  h += `<div class="list">${a.items.map(i => `<div class="item" ${i.id ? `data-recedit="${i.id}"` : ''} style="display:block"><div class="row"><div class="avatar" style="background:${catById(i.cat).color}">${esc(initials(i.concept))}</div>
    <div class="grow"><div class="t ell">${esc(i.concept)}</div><div class="s">${i.src === 'detectada' ? `Detectada · ${i.count} cargos` : 'Recibo registrado'} · ${FREQS[i.freq] || 'Mensual'}</div></div>
    <div style="text-align:right"><div class="a num">${money(i.monthly)}</div><span class="pill ${lv[i.level]}">Riesgo ${i.level}</span></div></div>
    ${i.why.length ? `<div class="sub" style="font-size:12px;margin:8px 0 0 48px">${esc(i.why.join(' · '))}</div>` : ''}
    ${i.src === 'detectada' ? `<div style="margin:8px 0 0 48px"><button class="link" data-subtorec="${esc(i.n)}">Registrar como recibo</button></div>` : ''}</div>`).join('')}</div>`;
  if (a.streaming >= 3) h += `<div class="tip warn"><div><b>${a.streaming} plataformas de vídeo a la vez</b><p>Rotar plataformas (una o dos cada mes) mantiene el catálogo y recorta este gasto a la mitad.</p></div></div>`;
  return h;
}
/* =========================================================
   Informes, Excel e informe PDF
   ========================================================= */
function periodMonths() {
  const end = ui.period === 'ytd' ? curYM() : curYM();
  const n = ui.period === 'ytd' ? ymParts(curYM())[1] : +ui.period;
  return rangeMonths(n, end);
}
function periodAnalysis(months) {
  const st = months.map(m => monthStats(m, false));
  const full = st.filter(s => s.ym !== curYM());
  const base = full.length ? full : st;
  const n = base.length || 1;
  const inc = sum(base, s => s.income) / n, exp = sum(base, s => s.expense) / n;
  const fixed = sum(base, s => s.fixed) / n;
  const bank = balanceAt(todayISO());
  const groups = {necesidad: 0, deseo: 0, ahorro: 0}; base.forEach(s => { for (const k in groups) groups[k] += s.groups[k] / n; });
  const cats = {};
  for (const s of st) for (const c of s.cats) { (cats[c.cat] ||= {cat: c.cat, total: 0, by: {}}); cats[c.cat].total += c.total; cats[c.cat].by[s.ym] = c.total; }
  const catRows = Object.values(cats).map(c => {
    const vals = base.map(s => c.by[s.ym] || 0), avg = sum(vals) / n;
    const lastFull = base.at(-1)?.ym, last = c.by[lastFull] || 0;
    const prevAvg = base.length > 1 ? sum(base.slice(0, -1), s => c.by[s.ym] || 0) / (base.length - 1) : avg;
    return {...c, avg, last, delta: prevAvg ? last / prevAvg - 1 : NaN};
  }).sort((a, b) => b.total - a.total);
  const best = base.slice().sort((a, b) => b.net - a.net)[0], worst = base.slice().sort((a, b) => a.net - b.net)[0];
  return {st, base, n, inc, exp, net: inc - exp, rate: inc ? (inc - exp) / inc : NaN, fixed, fixedShare: exp ? fixed / exp : 0,
    cushion: exp ? bank / exp : 0, bank, saved: savingsAt(todayISO()), groups, catRows, best, worst,
    totalInc: sum(st, s => s.income), totalExp: sum(st, s => s.expense)};
}
function viewReports() {
  let h = header('Informes', 'Análisis y exportación', gearBtn);
  h += `<div class="seg"><button class="${ui.repMode !== 'year' ? 'on' : ''}" data-repmode="period">Análisis</button><button class="${ui.repMode === 'year' ? 'on' : ''}" data-repmode="year">Año completo</button></div>`;
  if (ui.repMode === 'year') return h + viewYear();
  if (txIn(addMonths(curYM(), -1)).length >= 5) h += `<button class="pend-banner" data-act="closing" style="background:var(--card);box-shadow:var(--shadow)"><span class="pb-n">✓</span><span class="grow"><b>Cierre de ${MONTHS[ymParts(addMonths(curYM(), -1))[1] - 1]}</b><small>Tu resumen del mes pasado: ahorro, topes y lo que vigilar.</small></span>${IC.right}</button>`;
  const ps = [['3', '3 meses'], ['6', '6 meses'], ['12', '12 meses'], ['ytd', 'Este año']];
  h += `<div class="seg">${ps.map(([k, l]) => `<button class="${String(ui.period) === k ? 'on' : ''}" data-period="${k}">${l}</button>`).join('')}</div>`;
  const months = periodMonths();
  if (!S.tx.length) return h + `<div class="card"><div class="empty"><b>Aún no hay datos</b>Los informes se construyen a partir de tus movimientos.</div></div>`;
  const A = periodAnalysis(months);
  h += `<div class="btns" style="margin-bottom:14px"><button class="btn" data-act="report">${IC.doc}Informe PDF</button><button class="btn ghost" data-act="excel">${IC.grid}Exportar Excel</button></div>`;
  h += `<div class="kpis">
    <div class="kpi"><span>Ingreso medio</span><b class="num pos">${money0(A.inc)}</b><small>al mes</small></div>
    <div class="kpi"><span>Gasto medio</span><b class="num">${money0(A.exp)}</b><small>al mes</small></div>
    <div class="kpi"><span>Ahorro medio</span><b class="num ${A.net < 0 ? 'neg' : ''}">${money0(A.net)}</b><small>tasa ${pct(A.rate)}</small></div>
    <div class="kpi"><span>Colchón</span><b class="num">${A.cushion.toFixed(1).replace('.', ',')} meses</b><small>de gasto cubiertos</small></div>
    <div class="kpi"><span>Gasto fijo</span><b class="num">${pct(A.fixedShare)}</b><small>${money0(A.fixed)}/mes en recibos</small></div>
    <div class="kpi"><span>Proyección 12 meses</span><b class="num ${A.net < 0 ? 'neg' : ''}">${money0(A.bank + A.net * 12)}</b><small>saldo si mantienes la media</small></div></div>`;
  h += `<div class="card"><h2>Evolución mensual</h2>${barsSVG(months)}</div>`;
  // 50/30/20
  if (A.inc > 0) {
    const g = A.groups, sv = Math.max(0, A.inc - A.exp);
    const rows = [['Necesidades', g.necesidad / A.inc, .5, 'var(--navy)'], ['Deseos', (g.deseo) / A.inc, .3, 'var(--gold)'], ['Ahorro', sv / A.inc, .2, 'var(--pos)']];
    h += `<div class="card"><h2>Regla 50 / 30 / 20</h2>${rows.map(([l, v, tg, c]) => `<div style="margin-bottom:10px"><div class="row between" style="font-size:14px"><span>${l}</span><span class="num"><b>${pct(v)}</b> <span class="muted">· objetivo ${pct(tg)}</span></span></div><div class="bar" style="height:8px;position:relative"><i style="width:${clamp(v, 0, 1) * 100}%;background:${c}"></i></div></div>`).join('')}
      <p class="sub" style="margin:4px 0 0">Asigna cada categoría a Necesidad o Deseo en Ajustes → Categorías para afinar este análisis.</p></div>`;
  }
  // Categorías
  h += `<div class="card"><h2>Categorías</h2><table class="tbl"><thead><tr><th>Categoría</th><th class="r">Media/mes</th><th class="r">Último</th><th class="r">Var.</th></tr></thead><tbody>
    ${A.catRows.slice(0, 12).map(c => { const k = catById(c.cat); return `<tr><td><span class="row" style="gap:7px"><i class="dot" style="background:${k.color}"></i><span class="ell">${esc(k.name)}</span></span></td><td class="r num">${money0(c.avg)}</td><td class="r num">${money0(c.last)}</td><td class="r num ${c.delta > .15 ? 'neg' : c.delta < -.15 ? 'pos' : 'muted'}">${isFinite(c.delta) ? (c.delta > 0 ? '+' : '') + pct(c.delta) : '—'}</td></tr>`; }).join('')}</tbody></table>
    <p class="sub" style="margin:8px 0 0">"Último" = último mes completo; variación frente a la media de los meses anteriores del periodo.</p></div>`;
  // Diagnóstico
  const tips = periodDiagnosis(A);
  h += `<div class="sec-title">Diagnóstico del periodo</div><div class="tips">${tips.map(t => `<div class="tip ${t.level}"><div><b>${esc(t.title)}</b><p>${esc(t.text)}</p></div></div>`).join('')}</div>`;
  return h;
}
function periodDiagnosis(A) {
  const out = [];
  if (A.best && A.worst && A.base.length > 1) out.push({level: 'info', title: `Mejor mes: ${monthName(A.best.ym)}`, text: `Ahorraste ${money0(A.best.net)}. El peor fue ${monthName(A.worst.ym)} (${money0(A.worst.net)}). La diferencia, ${money0(A.best.net - A.worst.net)}, es tu margen de mejora realista.`});
  if (A.rate < 0.1) out.push({level: A.rate < 0 ? 'alert' : 'warn', title: `Tasa de ahorro media: ${pct(A.rate)}`, text: `Con ${money0(A.inc)} de ingresos, llegar al 20 % supondría ahorrar ${money0(A.inc * 0.2)}/mes, ${money0(A.inc * 0.2 - Math.max(0, A.net))} más que ahora.`});
  else out.push({level: 'good', title: `Tasa de ahorro media: ${pct(A.rate)}`, text: `Mantenida, en 5 años acumularías ${money0(A.net * 60)} sin contar rentabilidad. Invertido al 4 % anual serían unos ${money0(fv(A.net, 0.04, 5))}.`});
  if (A.cushion < 3) out.push({level: 'warn', title: 'Fondo de emergencia insuficiente', text: `Cubres ${A.cushion.toFixed(1).replace('.', ',')} meses de gasto. Prioriza llegar a ${money0(A.exp * 3)} (3 meses) antes de invertir o asumir gastos grandes.`});
  const up = A.catRows.filter(c => c.delta > .25 && c.last > 50).slice(0, 2);
  for (const c of up) out.push({level: 'warn', title: `${catById(c.cat).name} al alza`, text: `El último mes subió un ${pct(c.delta)} sobre tu media (${money0(c.avg)}/mes). Si se consolida, son ${money0((c.last - c.avg) * 12)} más al año.`});
  if (A.fixedShare > .55) out.push({level: 'warn', title: 'Estructura de gasto rígida', text: `El ${pct(A.fixedShare)} de tu gasto son recibos fijos. Revisa tarifas de energía, telefonía y seguros: un 10 % menos son ${money0(A.fixed * 0.1 * 12)} al año.`});
  const top = A.catRows[0];
  if (top) out.push({level: 'info', title: `Tu mayor partida: ${catById(top.cat).name}`, text: `${money0(top.avg)}/mes de media (${pct(top.avg / (A.exp || 1))} del gasto). Un recorte del 10 % equivale a ${money0(top.avg * 1.2)} al año.`});
  return out;
}
const colL = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const fv = (pmt, r, years) => { const i = r / 12, n = years * 12; return pmt * ((Math.pow(1 + i, n) - 1) / i); };

/* ---------- Guardar archivos en iOS ---------- */
let _pendingFile = null;
function offerFile(blob, name, title) {
  _pendingFile = {blob, name};
  openSheet(`<div class="sheet-h"><h3>${esc(title)}</h3><button data-close>Cerrar</button></div>
    <div class="card" style="text-align:center"><div style="font-weight:600;margin-bottom:4px">${esc(name)}</div><div class="sub">${(blob.size / 1024).toFixed(0)} KB</div></div>
    <button class="btn gold" data-act="shareFile" style="margin-bottom:10px">${IC.dl}Guardar en Archivos / Compartir</button>
    <button class="btn ghost" data-act="downloadFile">Descargar</button>
    <p class="sub" style="text-align:center;margin-top:12px">En el menú de compartir elige <b>Guardar en Archivos</b> para conservarlo en iCloud Drive o en el iPhone.</p>`);
}
async function shareFile() {
  if (!_pendingFile) return;
  const {blob, name} = _pendingFile;
  const file = new File([blob], name, {type: blob.type});
  if (navigator.canShare && navigator.canShare({files: [file]})) {
    try { await navigator.share({files: [file], title: name}); markExported(name); closeSheet(); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  downloadFile();
}
function downloadFile() {
  if (!_pendingFile) return;
  const {blob, name} = _pendingFile, url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000); markExported(name); closeSheet();
}
function markExported(name) { if (name.endsWith('.json')) { S.settings.lastBackup = new Date().toISOString(); save(); render(); toast('Copia de seguridad guardada'); } }

/* ---------- Backup ---------- */
function exportBackup() {
  const data = JSON.stringify({app: 'Caudal', exported: new Date().toISOString(), data: S}, null, 1);
  offerFile(new Blob([data], {type: 'application/json'}), `Caudal-backup-${todayISO()}.json`, 'Copia de seguridad');
}
function importBackup(file) {
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const j = JSON.parse(rd.result), d = j.data || j;
      if (!Array.isArray(d.tx) || !d.settings) throw new Error('formato');
      const n = d.tx.length;
      if (!confirm(`¿Restaurar la copia${j.exported ? ' del ' + fmtDate(j.exported.slice(0, 10)) + ' ' + j.exported.slice(0, 4) : ''} con ${n} movimientos? Se reemplazarán los datos actuales.`)) return;
      try { localStorage.setItem(KEY + '.before-restore', JSON.stringify(S)); } catch (e) {}
      S = migrate(d); S.settings.onboarded = true; save(); closeSheet(); render(); toast(`Restaurados ${n} movimientos`);
    } catch (e) { toast('El archivo no es una copia válida de Caudal'); }
  };
  rd.readAsText(file);
}

/* ---------- Excel ---------- */
function loadExcelJS() {
  if (window.ExcelJS) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/exceljs.min.js'; s.onload = res; s.onerror = () => { const s2 = document.createElement('script'); s2.src = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js'; s2.onload = res; s2.onerror = rej; document.head.appendChild(s2); }; document.head.appendChild(s); });
}
async function exportExcel() {
  window._privOff = true; try { return await exportExcelInner(); } finally { window._privOff = false; }
}
async function exportExcelInner() {
  toast('Preparando Excel…');
  try { await loadExcelJS(); } catch (e) { toast('No se pudo cargar el motor de Excel'); return; }
  const wb = new ExcelJS.Workbook(); wb.creator = 'Caudal'; wb.created = new Date();
  const NAVY = 'FF13294B', GOLD = 'FFB08D57', IVORY = 'FFF6F3EC', EUR = '#,##0.00 €;[Red]-#,##0.00 €', PCT = '0.0%';
  const style = (ws, widths) => {
    ws.columns.forEach((c, i) => c.width = widths[i] || 14);
    const r = ws.getRow(1); r.height = 22;
    r.eachCell(c => { c.font = {bold: true, color: {argb: 'FFFFFFFF'}, name: 'Calibri', size: 11}; c.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: NAVY}}; c.alignment = {vertical: 'middle'}; c.border = {bottom: {style: 'medium', color: {argb: GOLD}}}; });
    ws.views = [{state: 'frozen', ySplit: 1}];
    ws.eachRow((row, i) => { if (i > 1 && i % 2 === 0) row.eachCell({includeEmpty: true}, c => c.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: IVORY}}); });
  };
  const months = rangeMonths(Math.max(1, monthDiff(firstDataYM(), curYM()) + 1));
  // Resumen
  const r = wb.addWorksheet('Resumen', {properties: {tabColor: {argb: NAVY}}});
  r.addRow(['Mes', 'Ingresos', 'Gastos', 'Balance', 'Tasa de ahorro', 'Gasto fijo', 'Gasto variable', 'Apartado a ahorro', 'Saldo a cierre']);
  months.forEach((m, i) => { const s = monthStats(m, false), row = i + 2; r.addRow([monthName(m), s.income, s.expense, {formula: `B${row}-C${row}`}, {formula: `IF(B${row}=0,"",D${row}/B${row})`}, s.fixed, s.variable, s.saveMoves, balanceAt(monthEnd(m) > todayISO() ? todayISO() : monthEnd(m))]); });
  const tr = months.length + 2;
  r.addRow(['TOTAL', {formula: `SUM(B2:B${tr - 1})`}, {formula: `SUM(C2:C${tr - 1})`}, {formula: `B${tr}-C${tr}`}, {formula: `IF(B${tr}=0,"",D${tr}/B${tr})`}, {formula: `SUM(F2:F${tr - 1})`}, {formula: `SUM(G2:G${tr - 1})`}, {formula: `SUM(H2:H${tr - 1})`}, '']);
  r.addRow(['MEDIA', {formula: `AVERAGE(B2:B${tr - 1})`}, {formula: `AVERAGE(C2:C${tr - 1})`}, {formula: `B${tr + 1}-C${tr + 1}`}, {formula: `IF(B${tr + 1}=0,"",D${tr + 1}/B${tr + 1})`}, {formula: `AVERAGE(F2:F${tr - 1})`}, {formula: `AVERAGE(G2:G${tr - 1})`}, {formula: `AVERAGE(H2:H${tr - 1})`}, '']);
  style(r, [18, 14, 14, 14, 14, 14, 15, 17, 15]);
  ['B', 'C', 'D', 'F', 'G', 'H', 'I'].forEach(c => r.getColumn(c).numFmt = EUR); r.getColumn('E').numFmt = PCT;
  [tr, tr + 1].forEach(i => r.getRow(i).eachCell(c => { c.font = {bold: true}; c.border = {top: {style: 'thin', color: {argb: GOLD}}}; }));
  // Movimientos
  const mv = wb.addWorksheet('Movimientos');
  mv.addRow(['Fecha', 'Tipo', 'Categoría', 'Concepto', 'Importe', 'Importe con signo', 'Recibo', 'Nota', 'Cuenta', 'Cuenta destino']);
  S.tx.slice().sort((a, b) => a.date.localeCompare(b.date)).forEach(x => mv.addRow([new Date(x.date + 'T12:00'), x.type === 'gasto' ? 'Gasto' : x.type === 'transfer' ? 'Traspaso' : 'Ingreso', x.type === 'transfer' ? '' : catById(x.cat).name, x.concept, x.amount, flow(x), x.rec ? 'Sí' : '', x.note || '', accLabel(accOf(x)), x.accTo ? accLabel(x.accTo) : '']));
  style(mv, [12, 10, 18, 32, 13, 16, 9, 26, 24, 24]); mv.getColumn(1).numFmt = 'dd/mm/yyyy'; mv.getColumn(5).numFmt = EUR; mv.getColumn(6).numFmt = EUR;
  mv.autoFilter = {from: 'A1', to: `J${S.tx.length + 1}`};
  // Categorías × meses
  const cm = wb.addWorksheet('Gasto por categoría');
  cm.addRow(['Categoría', ...months.map(monthShort), 'Total', 'Media', 'Tope mensual']);
  const cats = catsOf('gasto');
  cats.forEach((c, i) => { const row = i + 2, last = colL(months.length + 1); cm.addRow([c.name, ...months.map(m => monthStats(m, false).byCat[c.id]?.total || 0), {formula: `SUM(B${row}:${last}${row})`}, {formula: `AVERAGE(B${row}:${last}${row})`}, c.budget || '']); });
  style(cm, [20, ...months.map(() => 11), 13, 12, 13]);
  for (let i = 2; i <= months.length + 4; i++) cm.getColumn(i).numFmt = EUR;
  // Recibos
  const rc = wb.addWorksheet('Recibos');
  rc.addRow(['Concepto', 'Tipo', 'Categoría', 'Importe', 'Frecuencia', 'Día de cargo', 'Equivalente mensual', 'Coste anual', 'Activo', 'Suscripción', 'Próximo cargo']);
  S.recurring.forEach((x, i) => { const row = i + 2; const n = nextCharge(x); rc.addRow([x.concept, x.type === 'gasto' ? 'Gasto' : 'Ingreso', catById(x.cat).name, x.amount, FREQS[x.freq], x.day, {formula: `D${row}/${x.freq}`}, {formula: `G${row}*12`}, x.active ? 'Sí' : 'No', x.sub ? 'Sí' : '', n ? new Date(n + 'T12:00') : '']); });
  style(rc, [28, 10, 16, 12, 12, 11, 17, 13, 8, 11, 14]); ['D', 'G', 'H'].forEach(c => rc.getColumn(c).numFmt = EUR); rc.getColumn('K').numFmt = 'dd/mm/yyyy';
  // Ahorro y objetivos
  const sv = wb.addWorksheet('Ahorro');
  sv.addRow(['Fecha', 'Concepto', 'Objetivo', 'Importe']);
  S.savings.slice().sort((a, b) => a.date.localeCompare(b.date)).forEach(s => sv.addRow([new Date(s.date + 'T12:00'), s.concept || (s.amount >= 0 ? 'Apartado' : 'Retirada'), S.goals.find(g => g.id === s.goal)?.name || '', s.amount]));
  sv.addRow(['', 'TOTAL APARTADO', '', {formula: `SUM(D2:D${S.savings.length + 1})`}]);
  style(sv, [12, 30, 22, 14]); sv.getColumn(1).numFmt = 'dd/mm/yyyy'; sv.getColumn(4).numFmt = EUR;
  const gl = wb.addWorksheet('Objetivos');
  gl.addRow(['Objetivo', 'Importe objetivo', 'Ahorrado', 'Progreso', 'Pendiente', 'Fecha límite', 'Meses restantes', 'Aportación mensual necesaria']);
  S.goals.forEach((g, i) => { const row = i + 2; gl.addRow([g.name, g.target, goalSaved(g.id), {formula: `IF(B${row}=0,0,C${row}/B${row})`}, {formula: `MAX(0,B${row}-C${row})`}, new Date(g.deadline + 'T12:00'), Math.max(1, monthDiff(curYM(), ymOf(g.deadline)) + 1), {formula: `E${row}/G${row}`}]); });
  style(gl, [26, 16, 13, 11, 13, 13, 15, 26]); ['B', 'C', 'E', 'H'].forEach(c => gl.getColumn(c).numFmt = EUR); gl.getColumn('D').numFmt = PCT; gl.getColumn('F').numFmt = 'dd/mm/yyyy';
  // Consejos
  const ad = wb.addWorksheet('Consejos');
  ad.addRow(['Nivel', 'Consejo', 'Detalle']);
  const lv = {alert: 'Alerta', warn: 'Aviso', good: 'Positivo', info: 'Info', gold: 'Recordatorio'};
  [...insights(curYM()), ...periodDiagnosis(periodAnalysis(rangeMonths(6)))].forEach(t => ad.addRow([lv[t.level], t.title, t.text]));
  style(ad, [13, 40, 100]); ad.getColumn(3).alignment = {wrapText: true, vertical: 'top'};
  const buf = await wb.xlsx.writeBuffer();
  offerFile(new Blob([buf], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), `Caudal-${todayISO()}.xlsx`, 'Excel listo');
}

/* ---------- Informe financiero (PDF vía impresión) ---------- */
function reportHTML() {
  window._privOff = true; try { return reportHTMLInner(); } finally { window._privOff = false; }
}
function reportHTMLInner() {
  const months = periodMonths(), A = periodAnalysis(months), ym = curYM(), snap = snapshot(ym), f = forecast(ym);
  const sa = subscriptionsAnalysis(), tips = [...insights(ym), ...periodDiagnosis(A)].slice(0, 9);
  const label = ui.period === 'ytd' ? `Año ${ym.slice(0, 4)}` : `Últimos ${ui.period} meses`;
  const parts = A.catRows.slice(0, 7).map(c => ({id: c.cat, value: c.total, color: catById(c.cat).color}));
  const css = `<style>
  .rp{font-family:var(--sans);color:#0F1B2D;background:#fff;max-width:760px;margin:0 auto;padding:28px 26px 40px;border-radius:14px}
  .rp h1{font-family:var(--serif);font-size:30px;margin:0;font-weight:600;letter-spacing:-.3px}
  .rp h2{font-family:var(--serif);font-size:19px;margin:26px 0 10px;font-weight:600;border-bottom:1px solid #E7E1D3;padding-bottom:6px}
  .rp .k{font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:#A8854E;font-weight:700}
  .rp .head{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #13294B;padding-bottom:14px}
  .rp .g{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
  .rp .b{background:#F6F3EC;border-radius:10px;padding:11px 12px}.rp .b span{display:block;font-size:11px;color:#6B7486}.rp .b b{font-size:17px}
  .rp p,.rp li{font-size:13px;line-height:1.5;color:#3A4558}
  .rp table{width:100%;border-collapse:collapse;font-size:12.5px}.rp th{text-align:left;color:#6B7486;font-size:10.5px;text-transform:uppercase;letter-spacing:.6px;border-bottom:1px solid #E7E1D3;padding:6px 4px}.rp td{padding:7px 4px;border-bottom:1px solid #F0ECE2}.rp .r{text-align:right}
  .rp .t{border-left:3px solid #3D5F8F;padding:6px 10px;margin:8px 0;background:#FAF8F3}.rp .t.alert{border-color:#A3423C}.rp .t.warn{border-color:#B07A26}.rp .t.good{border-color:#2F7A5B}.rp .t.gold{border-color:#A8854E}
  .rp .t b{font-size:13px}.rp .t p{margin:2px 0 0}
  .rp svg text{fill:#6B7486}.rp{--ink:#0F1B2D;--ink3:#6B7486;--line:#ECE7DC;--card2:#F1EDE4;--navy:#13294B;--gold:#A8854E;--pos:#2F7A5B;--neg:#A3423C;--card:#fff}
  .rp .tw{overflow-x:auto;flex:1 1 300px;min-width:0;-webkit-overflow-scrolling:touch}.rp .tw table{min-width:340px}.rp .tw td,.rp .tw th{white-space:nowrap}
  @media (max-width:520px){.rp{padding:20px 16px 30px}.rp .g{grid-template-columns:1fr 1fr}.rp h1{font-size:26px}}
  .rp .foot{margin-top:28px;font-size:11px;color:#8E96A4;text-align:center}
  @media print{.rp{padding:0;border-radius:0}.rp h2{break-after:avoid}.rp .t,.rp tr{break-inside:avoid}}
  </style>`;
  return css + (`<div class="rp">
  <div class="head"><div><div class="k">Informe financiero personal</div><h1>${esc(S.settings.name || 'Mis finanzas')}</h1><div style="font-size:13px;color:#6B7486;margin-top:4px">${label} · ${monthName(months[0])} – ${monthName(months.at(-1))}</div></div>
  <div style="text-align:right;font-size:12px;color:#6B7486">Generado el<br><b style="color:#0F1B2D">${fmtDateLong(todayISO())}</b></div></div>
  <h2>Resumen ejecutivo</h2>
  <div class="g"><div class="b"><span>Saldo en cuenta</span><b>${money0(snap.bank)}</b></div><div class="b"><span>Liquidez disponible</span><b>${money0(snap.liquid)}</b></div><div class="b"><span>Ahorro apartado</span><b>${money0(snap.saved)}</b></div>
  <div class="b"><span>Ingreso medio/mes</span><b>${money0(A.inc)}</b></div><div class="b"><span>Gasto medio/mes</span><b>${money0(A.exp)}</b></div><div class="b"><span>Tasa de ahorro</span><b>${pct(A.rate)}</b></div>
  <div class="b"><span>Colchón</span><b>${A.cushion.toFixed(1).replace('.', ',')} meses</b></div><div class="b"><span>Gasto fijo</span><b>${pct(A.fixedShare)}</b></div><div class="b"><span>Previsión cierre mes</span><b>${money0(f.end)}</b></div></div>
  <p>En el periodo has ingresado <b>${money(A.totalInc)}</b> y gastado <b>${money(A.totalExp)}</b>, un resultado de <b>${money(A.totalInc - A.totalExp)}</b>. ${A.net >= 0 ? `Si mantienes la media, en 12 meses tu saldo rondaría ${money0(A.bank + A.net * 12)}.` : `Al ritmo medio, tus reservas bajarían ${money0(-A.net * 12)} en un año.`}</p>
  <h2>Evolución de ingresos y gastos</h2>${barsSVG(months)}
  <h2>Distribución del gasto</h2><div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap;justify-content:center">${donutSVG(parts, sum(A.catRows, c => c.total), 'Total')}
  <table><thead><tr><th>Categoría</th><th class="r">Total</th><th class="r">Media/mes</th><th class="r">Peso</th></tr></thead><tbody>${A.catRows.slice(0, 10).map(c => `<tr><td><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${catById(c.cat).color};margin-right:6px"></span>${esc(catById(c.cat).name)}</td><td class="r">${money0(c.total)}</td><td class="r">${money0(c.avg)}</td><td class="r">${pct(c.total / (A.totalExp || 1))}</td></tr>`).join('')}</tbody></table></div>
  <h2>Topes de gasto · ${monthName(ym)}</h2>${(() => { const cs = catsOf('gasto').filter(c => c.budget); if (!cs.length) return '<p>No hay topes definidos.</p>'; const ms = monthStats(ym); return `<table><thead><tr><th>Categoría</th><th class="r">Tope</th><th class="r">Gastado</th><th class="r">Proyección</th><th class="r">Estado</th></tr></thead><tbody>${cs.map(c => { const s = ms.byCat[c.id]?.total || 0, p = catProjection(c.id, ym); return `<tr><td>${esc(c.name)}</td><td class="r">${money0(c.budget)}</td><td class="r">${money0(s)}</td><td class="r">${money0(p)}</td><td class="r" style="color:${s > c.budget ? '#A3423C' : p > c.budget ? '#B07A26' : '#2F7A5B'}">${s > c.budget ? 'Superado' : p > c.budget ? 'En riesgo' : 'Correcto'}</td></tr>`; }).join('')}</tbody></table>`; })()}
  <h2>Ahorro y objetivos</h2>${S.goals.length ? `<table><thead><tr><th>Objetivo</th><th class="r">Objetivo</th><th class="r">Ahorrado</th><th class="r">Progreso</th><th class="r">Necesario/mes</th><th class="r">Límite</th></tr></thead><tbody>${S.goals.map(g => { const s = goalSaved(g.id), left = Math.max(0, g.target - s), mo = Math.max(1, monthDiff(curYM(), ymOf(g.deadline)) + 1); return `<tr><td>${esc(g.name)}</td><td class="r">${money0(g.target)}</td><td class="r">${money0(s)}</td><td class="r">${pct(s / (g.target || 1))}</td><td class="r">${money0(left / mo)}</td><td class="r">${fmtDate(g.deadline)} ${g.deadline.slice(0, 4)}</td></tr>`; }).join('')}</tbody></table>` : '<p>Sin objetivos definidos.</p>'}
  <h2>Recibos y suscripciones</h2><p>Compromiso fijo: <b>${money0(sum(S.recurring.filter(r => r.active && r.type === 'gasto'), monthlyEquiv))}/mes</b>. Suscripciones: <b>${money(sa.total)}/mes</b> (${money0(sa.annual)} al año${isFinite(sa.share) ? ', ' + pct(sa.share, 1) + ' de tus ingresos' : ''}).</p>
  ${sa.items.length ? `<table><thead><tr><th>Suscripción</th><th class="r">Mensual</th><th class="r">Anual</th><th class="r">Riesgo</th></tr></thead><tbody>${sa.items.map(i => `<tr><td>${esc(i.concept)}${i.src === 'detectada' ? ' <i style="color:#8E96A4">(detectada)</i>' : ''}</td><td class="r">${money(i.monthly)}</td><td class="r">${money0(i.annual)}</td><td class="r">${i.level}</td></tr>`).join('')}</tbody></table>` : ''}
  <h2>Diagnóstico y recomendaciones</h2>${tips.map(t => `<div class="t ${t.level}"><b>${esc(t.title)}</b><p>${esc(t.text)}</p></div>`).join('')}
  <div class="foot">Caudal · informe generado en el dispositivo con tus propios datos. Estimaciones orientativas, no constituyen asesoramiento financiero.</div></div>`).replace(/<table>/g, '<div class="tw"><table>').replace(/<\/table>/g, '</table></div>');
}
function openReport() {
  const html = reportHTML();
  const v = document.createElement('div'); v.className = 'report-view'; v.id = 'reportView';
  v.innerHTML = `<div class="row between" style="margin-bottom:12px"><button class="link" data-act="closeReport">‹ Volver</button><div class="row" style="gap:8px"><button class="btn sm ghost" data-act="reportFile">Guardar</button><button class="btn sm" data-act="print">Imprimir / PDF</button></div></div>${html}`;
  document.body.appendChild(v);
}
function printReport() { $('#print').innerHTML = reportHTML(); setTimeout(() => window.print(), 60); }
function reportFile() {
  const doc = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Informe Caudal</title><style>:root{--serif:ui-serif,"New York",Georgia,serif;--sans:-apple-system,system-ui,sans-serif}body{margin:0;background:#F3F2EE;padding:16px}.donut{width:150px;height:150px;position:relative;flex:none}.donut svg{transform:rotate(-90deg)}.donut .center{position:absolute;inset:0;display:grid;place-content:center;text-align:center}.donut .center span{font-size:10px;color:#6B7486;text-transform:uppercase}.donut .center b{font-family:var(--serif);font-size:18px}.chart{width:100%;height:auto}.chart text{font-size:10px;font-family:var(--sans)}.row{display:flex;align-items:center}.dot{width:10px;height:10px;border-radius:50%;display:inline-block}</style></head><body>${reportHTML()}</body></html>`;
  offerFile(new Blob([doc], {type: 'text/html'}), `Informe-Caudal-${todayISO()}.html`, 'Informe listo');
}
/* =========================================================
   Caudal 1.1 · Alta rápida, importación, vista anual y gestos
   ========================================================= */

/* ---------- Alta ultrarrápida ---------- */
/** Movimientos frecuentes, ponderados por recencia y por el día de la semana actual */
function frequentItems(n = 8, type = null) {
  const now = Date.now(), wd = weekday(todayISO()), g = {};
  for (const x of S.tx) {
    if (x.rec || (type && x.type !== type)) continue;
    const nc = normConcept(x.concept); if (!nc) continue;
    const age = (now - new Date(x.date + 'T12:00').getTime()) / 864e5; if (age > 180 || age < -1) continue;
    const k = `${x.type}|${nc}|${x.cat}`;
    const e = (g[k] ||= {concept: x.concept, cat: x.cat, type: x.type, n: 0, score: 0, amounts: [], last: '', accs: {}});
    e.accs[accOf(x)] = (e.accs[accOf(x)] || 0) + 1;
    e.n++; e.score += Math.exp(-age / 45) * (weekday(x.date) === wd ? 1.6 : 1);
    e.amounts.push([x.date, x.amount]);
    if (x.date >= e.last) { e.last = x.date; e.concept = x.concept; }
  }
  return Object.values(g).filter(e => e.n >= 2).sort((a, b) => b.score - a.score).slice(0, n).map(e => {
    const am = e.amounts.sort((a, b) => b[0].localeCompare(a[0])).slice(0, 5).map(a => a[1]).sort((a, b) => a - b);
    return {concept: e.concept, cat: e.cat, type: e.type, amount: am[Math.floor(am.length / 2)], acc: Object.entries(e.accs).sort((a, b) => b[1] - a[1])[0]?.[0]};
  });
}
function todayCard() {
  const t = todayISO(), ym = curYM(), D = daysIn(ym), d = +t.slice(8), left = D - d + 1;
  const spent = sum(S.tx.filter(x => x.date === t && x.type === 'gasto'), x => x.amount);
  const ms = monthStats(ym), avg = ms.variable / Math.max(1, d);
  const budgeted = catsOf('gasto').filter(c => c.budget > 0);
  const margin = budgeted.length ? sum(budgeted, c => Math.max(0, c.budget - (ms.byCat[c.id]?.total || 0))) / left : null;
  ui._quick = frequentItems(8);
  let h = `<div class="card today"><div class="row between" style="margin-bottom:12px"><h2 style="margin:0">Hoy</h2><span class="sub">${fmtDateLong(t)}</span></div>
    <div class="tri"><div><span>Gastado hoy</span><b class="num">${money(spent)}</b></div><div><span>Media diaria</span><b class="num">${money0(avg)}</b></div>
    <div><span>${margin !== null ? 'Margen diario topes' : 'Días restantes'}</span><b class="num ${margin !== null && margin < avg ? 'warn' : ''}">${margin !== null ? money0(margin) : left}</b></div></div>`;
  if (ui._quick.length) h += `<div class="sub" style="margin:14px 0 8px">Añadir con un toque <span class="muted">· mantén pulsado para editar antes</span></div>
    <div class="qgrid">${ui._quick.map((q, i) => `<button class="qchip" data-quick="${i}"><i class="dot" style="background:${catById(q.cat).color}"></i><span class="ell">${esc(q.concept)}</span><b class="num ${q.type === 'ingreso' ? 'pos' : ''}">${money(q.amount)}</b></button>`).join('')}</div>`;
  else h += `<p class="sub" style="margin:12px 0 0">Cuando repitas un gasto un par de veces aparecerá aquí como atajo de un toque.</p>`;
  return h + `</div>`;
}
function quickAdd(i) {
  const q = ui._quick?.[i]; if (!q) return;
  const x = {id: uid(), type: q.type, cat: q.cat, amount: q.amount, concept: q.concept, date: todayISO(), note: '', ts: Date.now(), acc: q.acc && S.accounts.some(a => a.id === q.acc && !a.archived) ? q.acc : defAcc().id};
  S.tx.push(x); save(); render();
  toast(`Añadido: ${q.concept} · ${money(q.amount)}${S.accounts.length > 1 ? ' · ' + accById(x.acc).name : ''}`, 'Deshacer', () => { S.tx = S.tx.filter(t => t.id !== x.id); save(); render(); });
}
/* Pulsación larga en los atajos */
(() => {
  let timer = null, fired = false;
  document.addEventListener('touchstart', e => {
    const b = e.target.closest('[data-quick]'); if (!b) return;
    fired = false; timer = setTimeout(() => { fired = true; const q = ui._quick[+b.dataset.quick]; if (q) txForm(null, {type: q.type, cat: q.cat, amount: q.amount, concept: q.concept, acc: q.acc}); }, 480);
  }, {passive: true});
  const cancel = () => clearTimeout(timer);
  document.addEventListener('touchmove', cancel, {passive: true});
  document.addEventListener('touchend', cancel);
  document.addEventListener('contextmenu', e => { if (e.target.closest('[data-quick]')) e.preventDefault(); });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-quick]'); if (!b) return;
    if (fired) { fired = false; return; }
    quickAdd(+b.dataset.quick);
  });
})();

/* ---------- Importar extractos bancarios ---------- */
const KEYWORDS = {
  'Supermercado': ['mercadona', 'lidl', 'carrefour', 'dia %', 'alcampo', 'eroski', 'aldi', 'gadis', 'froiz', 'consum', 'hipercor', 'ahorramas', 'bonpreu', 'condis', 'caprabo', 'supermercado', 'supermerc', 'familia', 'vegalsa', 'bm supermercados', 'masymas', 'spar'],
  'Restauración': ['restaurante', 'rest ', 'bar ', 'cafeteria', 'cafe ', 'burger', 'mcdonald', 'telepizza', 'glovo', 'just eat', 'uber eats', 'deliveroo', 'starbucks', 'vips', 'kfc', 'domino', 'pizzeria', 'taberna', 'meson', 'cerveceria', 'tapas'],
  'Transporte': ['repsol', 'cepsa', 'galp', 'bp ', 'shell', 'gasolinera', 'estacion de servicio', 'petronor', 'ballenoil', 'plenoil', 'renfe', 'metro', 'emt', 'taxi', 'cabify', 'uber', 'bolt', 'parking', 'aparcamiento', 'autopista', 'peaje', 'alsa', 'monbus', 'blablacar', 'itv', 'taller'],
  'Viajes': ['ryanair', 'vueling', 'iberia', 'air europa', 'booking', 'airbnb', 'hotel', 'edreams', 'expedia', 'binter', 'easyjet'],
  'Suministros': ['iberdrola', 'endesa', 'naturgy', 'fenosa', 'holaluz', 'agua', 'aqualia', 'viaqua', 'movistar', 'vodafone', 'orange', 'yoigo', 'digi', 'masmovil', 'pepephone', 'jazztel', 'lowi', 'simyo', 'o2 ', 'r cable', 'telecable', 'luz', 'gas natural', 'electricidad'],
  'Suscripciones': ['netflix', 'spotify', 'hbo', 'disney', 'prime video', 'amazon prime', 'apple.com', 'apple com', 'icloud', 'youtube', 'dazn', 'filmin', 'audible', 'google one', 'chatgpt', 'openai', 'adobe', 'skyshowtime', 'crunchyroll'],
  'Compras': ['amazon', 'amzn', 'zara', 'primark', 'el corte ingles', 'mango', 'decathlon', 'ikea', 'aliexpress', 'shein', 'mediamarkt', 'media markt', 'fnac', 'leroy', 'pull&bear', 'bershka', 'massimo dutti', 'sprinter', 'action ', 'temu'],
  'Salud': ['farmacia', 'clinica', 'dentista', 'dental', 'hospital', 'optica', 'sanitas', 'adeslas', 'gimnasio', 'gym', 'basic fit', 'fisio', 'medico'],
  'Seguros': ['seguro', 'mapfre', 'mutua', 'axa', 'allianz', 'linea directa', 'generali', 'zurich', 'reale', 'caser', 'santalucia', 'ocaso', 'pelayo'],
  'Vivienda': ['alquiler', 'hipoteca', 'comunidad de prop', 'comunidad prop', 'ibi ', 'basuras'],
  'Ocio': ['cine', 'cines', 'teatro', 'entradas', 'ticketmaster', 'steam', 'playstation', 'xbox', 'nintendo', 'concierto', 'yelmo', 'cinesa'],
  'Formación': ['academia', 'universidad', 'colegio', 'matricula', 'curso', 'libreria'],
  'Nómina': ['nomina', 'salario', 'sueldo', 'haberes'],
  'Inversiones': ['dividendo', 'intereses', 'rendimiento', 'fondo'],
  'Otros ingresos': ['bizum recibido', 'devolucion', 'reembolso', 'abono'],
};
const IMPORT_NOISE = /\b(compra|compras|pago|pagos|cargo|recibo|adeudo|adeudos|domiciliacion|domiciliado|transferencia|transf|trf|tarj|tarjeta|con|en|de|movil|contactless|apple pay|google pay|samsung pay|op|operacion|card|debito|credito|visa|mastercard|comercio|ref|referencia|sepa|cuota|n|num)\b\.?/gi;
function cleanConcept(raw) {
  let s = String(raw || '').replace(/\s+/g, ' ').trim();
  const orig = s;
  s = s.replace(/\d{4}[*xX]{4,}\d{0,4}/g, ' ').replace(/\b\d{2}[/.-]\d{2}([/.-]\d{2,4})?\b/g, ' ').replace(/\b\d{5,}\b/g, ' ');
  s = s.replace(/\b(a favor de|a favor|ordenante|beneficiario)\b/gi, ' ');
  s = s.replace(IMPORT_NOISE, ' ').replace(/[*#:;|]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length < 2) s = orig;
  s = s.replace(/^[\s.,\-]+|[\s.,\-]+$/g, '');
  s = s.slice(0, 40).toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase());
  return s;
}
function guessCategory(rawConcept, clean, type) {
  const nc = normConcept(clean), nr = ' ' + normConcept(rawConcept) + ' ';
  if (S.rules?.[type + '|' + nc] && S.categories.some(c => c.id === S.rules[type + '|' + nc])) return S.rules[type + '|' + nc];
  const prev = S.tx.slice().reverse().find(t => t.type === type && normConcept(t.concept) === nc);
  if (prev && prev.cat !== PEND) return prev.cat;
  for (const [name, kws] of Object.entries(KEYWORDS)) {
    const c = S.categories.find(k => k.type === type && normConcept(k.name) === normConcept(name)); if (!c) continue;
    if (kws.some(k => nr.includes(k.includes('%') ? ' ' + k.replace('%', '').trim() + ' ' : k))) return c.id;
  }
  return PEND; // no lo sé: se guarda con fecha e importe y lo categorizas tú
}
function parseImportDate(v) {
  if (v instanceof Date && !isNaN(v)) return iso(new Date(v.getTime() + 12 * 3600e3));
  if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 864e5) + 12 * 3600e3); return iso(d); }
  const s = String(v || '').trim(); let m;
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/))) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${pad(m[2])}-${pad(m[1])}`; }
  return null;
}
function parseImportAmount(v) {
  if (typeof v === 'number') return v;
  let s = String(v || '').replace(/[\s€$]|EUR/gi, '').replace(/−/g, '-'); if (!s) return NaN;
  let neg = false; if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (s.endsWith('-')) { neg = true; s = s.slice(0, -1); }
  const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
  if (lc >= 0 && ld >= 0) s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (lc >= 0) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = parseFloat(s); return neg ? -Math.abs(n) : n;
}
function loadSheetJS() {
  if (window.XLSX) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/xlsx.full.min.js'; s.onload = res; s.onerror = () => { const s2 = document.createElement('script'); s2.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; s2.onload = res; s2.onerror = rej; document.head.appendChild(s2); }; document.head.appendChild(s); });
}
let IMP = null;
/** CSV propio (separador ; , tabulador o |, con comillas) para no alterar fechas dd/mm ni importes con coma decimal */
function parseCSV(txt) {
  const lines = txt.replace(/\r\n?/g, '\n').split('\n'), sample = lines.slice(0, 30).join('\n');
  const count = c => sample.split(c).length - 1;
  const sep = [';', '\t', ',', '|'].sort((a, b) => count(b) - count(a))[0];
  const out = [];
  for (const line of lines) {
    const row = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true; else if (ch === sep) { row.push(cur.trim()); cur = ''; } else cur += ch;
    }
    row.push(cur.trim()); out.push(row);
  }
  return out;
}
function importSheet() {
  openSheet(`<div class="sheet-h"><button data-close style="color:var(--ink2);font-weight:500">Cancelar</button><h3>Importar extracto</h3><span style="width:60px"></span></div>
    <div class="card"><b>Cómo funciona</b><ol class="sub" style="padding-left:18px;margin:8px 0 0;line-height:1.55">
      <li>Descarga los movimientos desde la web o app de tu banco en <b>Excel (.xls, .xlsx)</b> o <b>CSV</b>.</li>
      <li>Guárdalo en Archivos y selecciónalo aquí.</li>
      <li>Revisa la categorización automática y los duplicados antes de importar.</li></ol></div>
    <label class="btn gold" style="position:relative">${IC.dl}Elegir archivo del banco<input type="file" id="impFile" accept=".csv,.txt,.xls,.xlsx,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" style="position:absolute;inset:0;opacity:0"></label>
    <p class="sub" style="text-align:center;margin-top:12px">El archivo se procesa en tu iPhone; no se envía a ningún sitio. Los movimientos anteriores a la fecha del saldo inicial de cada cuenta cuentan para el histórico y las estadísticas, pero no cambian tu saldo actual.</p>`);
  $('#impFile').addEventListener('change', e => e.target.files[0] && readImportFile(e.target.files[0]));
}
async function readImportFile(file) {
  toast('Leyendo extracto…');
  try {
    const buf = await file.arrayBuffer();
    let rows;
    const bytes = new Uint8Array(buf), isZip = bytes[0] === 0x50 && bytes[1] === 0x4B, isOle = bytes[0] === 0xD0 && bytes[1] === 0xCF;
    let txt = null;
    if (!isZip && !isOle) { txt = new TextDecoder('utf-8').decode(buf); if (txt.includes('�')) txt = new TextDecoder('windows-1252').decode(buf); }
    if (txt !== null && !/^\s*<(html|table|\?xml)/i.test(txt)) rows = parseCSV(txt);
    else {
      await loadSheetJS();
      const wb = XLSX.read(bytes, {type: 'array', cellDates: true, raw: true});
      rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {header: 1, raw: true, defval: ''});
    }
    rows = rows.filter(r => r.some(c => String(c).trim() !== ''));
    if (rows.length < 2) throw new Error('vacío');
    IMP = {file: file.name, rows, map: detectColumns(rows)};
    IMP.src = detectSource(rows, file.name); const mt = matchAccount(IMP.src); IMP.acc = mt.acc; IMP.how = mt.how;
    buildImport(); importPreview();
  } catch (e) { console.warn(e); toast('No he podido leer el archivo. Prueba a exportarlo como Excel o CSV.'); }
}
function detectColumns(rows) {
  const n = s => normConcept(String(s));
  let hi = -1, best = 0;
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const sc = rows[i].reduce((a, c) => a + (/fecha|concepto|descripcion|importe|cargo|abono|saldo|movimiento|detalle|debe|haber/.test(n(c)) ? 1 : 0), 0);
    if (sc > best) { best = sc; hi = i; }
  }
  const head = hi >= 0 && best >= 2 ? rows[hi].map(n) : null;
  const find = (re, not) => head ? head.findIndex(h => re.test(h) && !(not && not.test(h))) : -1;
  let map = {header: head ? hi : -1, date: -1, concept: -1, amount: -1, debit: -1, credit: -1, balance: -1};
  if (head) {
    map.date = find(/f\s?operacion|fecha operacion|fecha/, /valor/); if (map.date < 0) map.date = find(/fecha/);
    map.concept = find(/concepto|descripcion|detalle/); if (map.concept < 0) map.concept = find(/movimiento|operacion/, /fecha/);
    map.amount = find(/importe|cantidad|monto/);
    map.balance = find(/saldo/);
    if (map.amount < 0) { map.debit = find(/cargo|debe|gasto|salida/); map.credit = find(/abono|haber|ingreso|entrada/); }
  }
  // Sin cabecera: deducir por tipo de dato
  const data = rows.slice(map.header + 1, map.header + 40), cols = Math.max(...rows.map(r => r.length));
  const score = (k, f) => sum(data, r => f(r[k]) ? 1 : 0);
  if (map.date < 0) for (let k = 0; k < cols; k++) if (score(k, v => parseImportDate(v)) > data.length * .6) { map.date = k; break; }
  if (map.amount < 0 && map.debit < 0) for (let k = cols - 1; k >= 0; k--) if (k !== map.date && score(k, v => v !== '' && isFinite(parseImportAmount(v))) > data.length * .6 && score(k, v => parseImportAmount(v) < 0) > 0) { map.amount = k; break; }
  if (map.concept < 0) { let bestK = -1, bestL = 0; for (let k = 0; k < cols; k++) { if ([map.date, map.amount].includes(k)) continue; const l = sum(data, r => typeof r[k] === 'string' && !parseImportDate(r[k]) && !isFinite(parseImportAmount(r[k])) ? String(r[k]).length : 0); if (l > bestL) { bestL = l; bestK = k; } } map.concept = bestK; }
  return map;
}
function buildImport() {
  const {rows, map} = IMP, out = [];
  for (const r of rows.slice(map.header + 1)) {
    const date = parseImportDate(r[map.date]);
    let amt = map.amount >= 0 ? parseImportAmount(r[map.amount]) : (parseImportAmount(r[map.credit]) || 0) - Math.abs(parseImportAmount(r[map.debit]) || 0);
    if (!date || !isFinite(amt) || amt === 0) continue;
    const raw = String(r[map.concept] ?? '').trim(), type = amt < 0 ? 'gasto' : 'ingreso', clean = cleanConcept(raw);
    out.push({date, raw, concept: clean, amount: round2(Math.abs(amt)), type, cat: guessCategory(raw, clean, type), bal: map.balance >= 0 && String(r[map.balance]).trim() !== '' ? parseImportAmount(r[map.balance]) : NaN, ord: out.length});
  }
  // Duplicados frente a lo ya registrado (incluye recibos automáticos) y dentro del propio archivo
  const used = new Set(), seen = new Set();
  for (const m of out) {
    const md = new Date(m.date + 'T12:00').getTime();
    const hit = S.tx.find(t => !used.has(t.id) && t.type === m.type && Math.abs(t.amount - m.amount) < 0.01 && Math.abs(new Date(t.date + 'T12:00').getTime() - md) <= 5 * 864e5);
    const key = `${m.date}|${m.amount}|${normConcept(m.raw)}`;
    m.dup = !!hit || seen.has(key); if (hit) used.add(hit.id); seen.add(key);
    m.on = !m.dup;
  }
  out.sort((a, b) => b.date.localeCompare(a.date));
  IMP.items = out;
}
function importPreview() {
  const {items, map, rows} = IMP;
  $('#toast').hidden = true;
  const on = items.filter(i => i.on), head = map.header >= 0 ? rows[map.header] : rows[0].map((_, k) => `Columna ${k + 1}`);
  const opt = (k, sel) => `<option value="-1">—</option>` + head.map((h, i) => `<option value="${i}" ${sel === i ? 'selected' : ''}>${esc(String(h || 'Columna ' + (i + 1)).slice(0, 28))}</option>`).join('');
  const from = items.at(-1)?.date, to = items[0]?.date;
  const catOpts = type => catsOf(type).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  openSheet(`<div class="sheet-h"><button data-close style="color:var(--ink2);font-weight:500">Cancelar</button><h3>Revisar importación</h3><button data-act="impGo">Importar</button></div>
    <div class="kpis"><div class="kpi"><span>A importar</span><b class="num">${on.length}</b><small>de ${items.length} movimientos</small></div><div class="kpi"><span>Duplicados</span><b class="num">${items.filter(i => i.dup).length}</b><small>desmarcados</small></div>
    <div class="kpi"><span>Categorizados solos</span><b class="num pos">${on.filter(i => i.cat !== PEND).length}</b></div><div class="kpi"><span>Por categorizar</span><b class="num ${on.some(i => i.cat === PEND) ? 'warn' : ''}">${on.filter(i => i.cat === PEND).length}</b><small>elige en el desplegable</small></div>
    <div class="kpi"><span>Gastos</span><b class="num">${money0(sum(on.filter(i => i.type === 'gasto'), i => i.amount))}</b></div><div class="kpi"><span>Ingresos</span><b class="num pos">${money0(sum(on.filter(i => i.type === 'ingreso'), i => i.amount))}</b></div></div>
    <p class="sub" style="margin:-4px 4px 12px">${esc(IMP.file)} · ${from ? fmtDate(from) + ' ' + from.slice(0, 4) + ' – ' + fmtDate(to) + ' ' + to.slice(0, 4) : 'sin fechas válidas'}</p>
    ${importSourceCard()}
    <details class="card" style="padding:12px 16px"><summary style="font-weight:600">Columnas detectadas</summary>
      <div class="form" style="margin:10px 0 0;box-shadow:none;background:var(--card2)">
      <div class="field"><label>Fecha</label><select data-imap="date">${opt(0, map.date)}</select></div>
      <div class="field"><label>Concepto</label><select data-imap="concept">${opt(0, map.concept)}</select></div>
      <div class="field"><label>Importe</label><select data-imap="amount">${opt(0, map.amount)}</select></div>
      <div class="field"><label>Cargo</label><select data-imap="debit">${opt(0, map.debit)}</select></div>
      <div class="field"><label>Abono</label><select data-imap="credit">${opt(0, map.credit)}</select></div></div>
      <p class="sub" style="margin:8px 0 0">Usa "Importe" si el banco da una sola columna con signo, o "Cargo" y "Abono" si vienen separadas.</p></details>
    <p class="sub" style="margin:0 4px 8px">Los que no sé categorizar aparecen marcados como <b>Por categorizar</b>: puedes elegir aquí su categoría o importarlos igualmente y hacerlo después desde el aviso del Resumen. Al elegir una, se aplica a todos los del mismo concepto y la app la recuerda.</p>
    ${items.some(i => i.cat === PEND) ? `<div class="chips"><button class="chip ${!IMP.onlyPend ? 'on' : ''}" data-imppend="0">Todos</button><button class="chip ${IMP.onlyPend ? 'on' : ''}" data-imppend="1">Solo por categorizar (${items.filter(i => i.cat === PEND).length})</button></div>` : ''}
    <div class="list">${items.slice(0, 800).map((m, i) => IMP.onlyPend && m.cat !== PEND ? '' : `<div class="item imp ${m.on ? '' : 'off'} ${m.cat === PEND ? 'pend' : ''}"><label class="chk"><input type="checkbox" data-ion="${i}" ${m.on ? 'checked' : ''}><i></i></label>
      <div class="grow"><div class="t ell">${esc(m.concept)}${m.dup ? ' <span class="pill warn">Posible duplicado</span>' : ''}</div><div class="s ell">${fmtDate(m.date)} ${m.date.slice(2, 4)} · ${esc(m.raw.slice(0, 48))}</div>
      <select class="impcat ${m.cat === PEND ? 'need' : ''}" data-icat="${i}">${m.cat === PEND ? `<option value="${PEND}" selected>Elige categoría…</option>` : ''}${catOpts(m.type).replace(`value="${m.cat}"`, `value="${m.cat}" selected`)}</select></div>
      <div class="a num ${m.type === 'ingreso' ? 'pos' : ''}">${signed(m.amount, m.type)}</div></div>`).join('')}
      ${items.length > 800 ? `<div class="empty">Se muestran 800 de ${items.length}; se importarán todos los marcados.</div>` : ''}${!items.length ? '<div class="empty"><b>No se han reconocido movimientos</b>Revisa las columnas detectadas.</div>' : ''}</div>
    <button class="btn gold" data-act="impGo">Importar ${on.length} movimientos</button>`);
}
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.imap) { IMP.map[t.dataset.imap] = +t.value; if (t.dataset.imap === 'amount' && +t.value >= 0) { IMP.map.debit = -1; IMP.map.credit = -1; } if ((t.dataset.imap === 'debit' || t.dataset.imap === 'credit') && +t.value >= 0) IMP.map.amount = -1; buildImport(); const y = $('#sheet').scrollTop; importPreview(); $('#sheet').scrollTop = y; return; }
  if (t.dataset.ion) { const m = IMP.items[+t.dataset.ion]; m.on = t.checked; t.closest('.item').classList.toggle('off', !t.checked); return; }
  if (t.dataset.icat) {
    const m = IMP.items[+t.dataset.icat], nc = normConcept(m.concept);
    IMP.items.forEach(o => { if (o.type === m.type && normConcept(o.concept) === nc) o.cat = t.value; });
    (S.rules ||= {})[m.type + '|' + nc] = t.value; save();
    const y = $('#sheet').scrollTop; importPreview(); $('#sheet').scrollTop = y;
  }
});
function importGo() {
  const sel = IMP.items.filter(i => i.on); if (!sel.length) return toast('No hay movimientos marcados');
  try { localStorage.setItem(KEY + '.before-import', JSON.stringify(S)); } catch (e) {}
  const now = Date.now();
  for (const m of sel) {
    S.tx.push({id: uid(), acc: IMP.acc || defAcc().id, type: m.type, cat: m.cat, amount: m.amount, concept: m.concept, date: m.date, note: m.raw ? 'Importado · ' + m.raw.slice(0, 80) : 'Importado', ts: now, imported: true});
    (S.rules ||= {})[m.type + '|' + normConcept(m.concept)] = m.cat;
  }
  save(); closeSheet();
  const first = sel.reduce((a, m) => m.date < a ? m.date : a, '9999');
  ui.tab = 'reports'; ui.repMode = 'year'; ui.year = +first.slice(0, 4); render(); $('#view').scrollTop = 0;
  const np = sel.filter(m => m.cat === PEND).length;
  if (np) { ui.tab = 'home'; ui.month = curYM(); render(); setTimeout(pendingSheet, 250); }
  toast(`${sel.length} movimientos importados${np ? ` · ${np} por categorizar` : ''}`, 'Deshacer', () => { try { S = migrate(JSON.parse(localStorage.getItem(KEY + '.before-import'))); save(); render(); } catch (e) {} });
}

/* ---------- Bandeja: movimientos por categorizar ---------- */
function pendingBanner() {
  const n = pendingTx().length; if (!n) return '';
  return `<button class="pend-banner" data-act="pending"><span class="pb-n num">${n}</span><span class="grow"><b>Movimientos por categorizar</b><small>Importados con fecha e importe. Asígnales categoría en un momento.</small></span>${IC.right}</button>`;
}
function pendingSheet() {
  const L = pendingTx(), groups = {};
  if (!L.length) { closeSheet(); render(); return toast('Todo categorizado'); }
  for (const x of L) { const k = x.type + '|' + normConcept(x.concept); (groups[k] ||= {k, type: x.type, concept: x.concept, items: []}).items.push(x); }
  const G = Object.values(groups).sort((a, b) => b.items.length - a.items.length || sum(b.items, x => x.amount) - sum(a.items, x => x.amount));
  ui._pg = G;
  const opts = type => `<option value="" selected disabled>Elige categoría…</option>` + catsOf(type).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  openSheet(`<div class="sheet-h"><span style="width:60px"></span><h3>Por categorizar</h3><button data-close>Hecho</button></div>
    <p class="sub" style="margin:-4px 4px 12px">${L.length} movimientos agrupados por concepto. Al elegir la categoría de un grupo se asigna a todos sus movimientos y la app la recordará en próximas importaciones.</p>
    <div class="list">${G.map((g, i) => { const tot = sum(g.items, x => x.amount), ds = g.items.map(x => x.date).sort();
      return `<div class="item pgroup"><div class="grow"><div class="row between"><span class="t ell">${esc(g.concept || '—')}</span><b class="num ${g.type === 'ingreso' ? 'pos' : ''}">${signed(tot, g.type)}</b></div>
        <div class="s">${g.items.length > 1 ? `${g.items.length} movimientos · ${fmtDate(ds[0])} – ${fmtDate(ds.at(-1))}` : fmtDate(ds[0]) + ' ' + ds[0].slice(0, 4)} · ${g.type === 'gasto' ? 'Gasto' : 'Ingreso'}</div>
        ${g.items[0].note ? `<div class="s ell">${esc(g.items[0].note.replace(/^Importado · /, ''))}</div>` : ''}
        <select class="impcat need" data-pgrp="${i}">${opts(g.type)}</select></div></div>`; }).join('')}</div>`);
}
document.addEventListener('change', e => {
  const t = e.target; if (!t.dataset.pgrp || !t.value) return;
  const g = ui._pg[+t.dataset.pgrp]; g.items.forEach(x => { const tx = S.tx.find(y => y.id === x.id); if (tx) tx.cat = t.value; });
  (S.rules ||= {})[g.type + '|' + normConcept(g.concept)] = t.value; save();
  const row = t.closest('.item'); row.classList.add('done');
  toast(`${g.items.length > 1 ? g.items.length + ' movimientos' : 'Movimiento'} → ${catById(t.value).name}`);
  setTimeout(() => { const y = $('#sheet').scrollTop; pendingSheet(); if (!$('#sheetWrap').hidden) $('#sheet').scrollTop = y; }, 280);
});

/* ---------- Vista anual ---------- */
const yearMonths = y => { const out = []; for (let m = 1; m <= 12; m++) { const ym = `${y}-${pad(m)}`; if (ym <= curYM()) out.push(ym); } return out; };
function viewYear() {
  const y = ui.year || +curYM().slice(0, 4), months = yearMonths(y);
  const firstY = +firstDataYM().slice(0, 4);
  let h = `<div class="monthbar"><button data-year="${y - 1}" ${y - 1 < firstY ? 'disabled' : ''}>${IC.left}</button><div class="lbl">Año ${y}<small>${y === +curYM().slice(0, 4) ? 'Hasta hoy' : 'Año completo'}</small></div><button data-year="${y + 1}" ${y + 1 > +curYM().slice(0, 4) ? 'disabled' : ''}>${IC.right}</button></div>`;
  const st = months.map(m => monthStats(m, false)), withData = st.filter(s => s.count);
  if (!withData.length) return h + `<div class="card"><div class="empty"><b>Sin datos en ${y}</b>Importa el extracto de tu banco para completar el histórico.<br><br><button class="btn sm gold" data-act="import">Importar extracto</button></div></div>`;
  const inc = sum(st, s => s.income), exp = sum(st, s => s.expense), n = withData.length;
  const best = withData.slice().sort((a, b) => b.net - a.net)[0], worst = withData.slice().sort((a, b) => a.net - b.net)[0];
  const avgExp = exp / n;
  h += `<div class="kpis"><div class="kpi"><span>Ingresos ${y}</span><b class="num pos">${money0(inc)}</b><small>${money0(inc / n)}/mes</small></div><div class="kpi"><span>Gastos ${y}</span><b class="num">${money0(exp)}</b><small>${money0(avgExp)}/mes</small></div>
    <div class="kpi"><span>Ahorro neto</span><b class="num ${inc - exp < 0 ? 'neg' : ''}">${money0(inc - exp)}</b><small>tasa ${inc ? pct((inc - exp) / inc) : '—'}</small></div><div class="kpi"><span>Meses con datos</span><b class="num">${n}</b><small>${withData.length < months.length ? 'importa el resto desde tu banco' : y === +curYM().slice(0, 4) ? 'todo el año hasta hoy' : 'año completo'}</small></div>
    <div class="kpi"><span>Mejor mes</span><b style="text-transform:capitalize">${MONTHS[ymParts(best.ym)[1] - 1]}</b><small>${money0(best.net)} de ahorro</small></div><div class="kpi"><span>Peor mes</span><b style="text-transform:capitalize">${MONTHS[ymParts(worst.ym)[1] - 1]}</b><small>${money0(worst.net)}</small></div></div>`;
  h += yoyYearCard(y, months);
  h += `<div class="card"><h2>Mes a mes</h2>${barsSVG(months)}</div>`;
  // Comparativa contra la media
  h += `<div class="card"><h2>Gasto frente a tu media</h2>${st.map(s => { const dlt = avgExp ? s.expense / avgExp - 1 : 0, w = clamp(Math.abs(dlt), 0, 1) * 50; return `<button class="cmp" data-ymonth="${s.ym}"><span class="m">${MONTHS_S[ymParts(s.ym)[1] - 1]}</span><span class="track"><i class="${dlt > 0 ? 'up' : 'down'}" style="width:${w}%;${dlt > 0 ? 'left:50%' : `right:50%`}"></i></span><b class="num">${s.count ? money0(s.expense) : '—'}</b><small class="num ${dlt > .1 ? 'neg' : dlt < -.1 ? 'pos' : 'muted'}">${s.count ? (dlt > 0 ? '+' : '') + pct(dlt) : ''}</small></button>`; }).join('')}
    <p class="sub" style="margin:8px 0 0">Media mensual: ${money0(avgExp)}. Toca un mes para abrirlo.</p></div>`;
  // Categoría × mes
  const cats = {}; st.forEach(s => s.cats.forEach(c => { (cats[c.cat] ||= {cat: c.cat, total: 0, by: {}}); cats[c.cat].total += c.total; cats[c.cat].by[s.ym] = c.total; }));
  const rowsC = Object.values(cats).sort((a, b) => b.total - a.total); const max = Math.max(1, ...rowsC.flatMap(r => Object.values(r.by)));
  h += `<div class="card"><h2>Categorías por mes</h2><div class="hscroll"><table class="tbl heat-tbl"><thead><tr><th>Categoría</th>${months.map(m => `<th class="r">${MONTHS_S[ymParts(m)[1] - 1]}</th>`).join('')}<th class="r">Total</th><th class="r">Media</th></tr></thead><tbody>
    ${rowsC.map(r => `<tr><td><span class="row" style="gap:6px"><i class="dot" style="background:${catById(r.cat).color}"></i>${esc(catById(r.cat).name)}</span></td>${months.map(m => { const v = r.by[m] || 0, a = v / max; return `<td class="r num" style="background:color-mix(in srgb,var(--navy) ${Math.round(a * 85)}%,transparent);${a > .45 ? 'color:#F4EFE4' : ''}">${v ? kfmt(v) : ''}</td>`; }).join('')}<td class="r num"><b>${money0(r.total)}</b></td><td class="r num">${money0(r.total / n)}</td></tr>`).join('')}
    </tbody></table></div><p class="sub" style="margin:8px 0 0">Desliza la tabla en horizontal para ver todos los meses.</p></div>`;
  return h;
}
/* Mapa de calor anual (12 mini calendarios) */
function yearHeat() {
  const y = ui.year || +curYM().slice(0, 4), t = todayISO(), firstY = +firstDataYM().slice(0, 4);
  const daily = {}; S.tx.forEach(x => { if (x.type === 'gasto' && x.date.startsWith(y + '-')) daily[x.date] = (daily[x.date] || 0) + x.amount; });
  const vals = Object.values(daily).sort((a, b) => a - b), q = p => vals.length ? vals[Math.min(vals.length - 1, Math.floor(p * vals.length))] : 0;
  const th = [q(.2), q(.45), q(.7), q(.9)], lvl = v => !v ? 0 : v <= th[0] ? 1 : v <= th[1] ? 2 : v <= th[2] ? 3 : v <= th[3] ? 4 : 5;
  let h = `<div class="monthbar"><button data-year="${y - 1}" ${y - 1 < firstY ? 'disabled' : ''}>${IC.left}</button><div class="lbl">Año ${y}<small>Toca un mes para verlo en detalle</small></div><button data-year="${y + 1}" ${y + 1 > +curYM().slice(0, 4) ? 'disabled' : ''}>${IC.right}</button></div><div class="card"><div class="ygrid">`;
  for (let m = 1; m <= 12; m++) {
    const ym = `${y}-${pad(m)}`, D = daysIn(ym), f = weekday(ym + '-01'), tot = sum(Object.entries(daily).filter(([d]) => d.startsWith(ym)), e => e[1]);
    h += `<button class="ymon" data-ymonth="${ym}" ${ym > curYM() ? 'disabled' : ''}><div class="row between"><b>${MONTHS_S[m - 1]}</b><span class="num">${tot ? kfmt(tot) : ''}</span></div><div class="mcal">${'<i></i>'.repeat(f)}`;
    for (let d = 1; d <= D; d++) { const ds = `${ym}-${pad(d)}`; h += `<i class="c l${lvl(daily[ds])} ${ds === t ? 'today' : ''}"></i>`; }
    h += `</div></button>`;
  }
  const peak = Object.entries(daily).sort((a, b) => b[1] - a[1])[0];
  const byM = {}; Object.entries(daily).forEach(([d, v]) => byM[d.slice(0, 7)] = (byM[d.slice(0, 7)] || 0) + v);
  const topM = Object.entries(byM).sort((a, b) => b[1] - a[1])[0];
  const daysElapsed = y === +curYM().slice(0, 4) ? Math.round((new Date(t) - new Date(`${y}-01-01`)) / 864e5) + 1 : (y % 4 === 0 ? 366 : 365);
  h += `</div><div class="heat-legend"><span>Menos</span>${[0, 1, 2, 3, 4, 5].map(i => `<i style="background:var(--h${i})"></i>`).join('')}<span>Más</span></div></div>
    <div class="kpis"><div class="kpi"><span>Gasto del año</span><b class="num">${money0(sum(vals))}</b><small>${money0(sum(vals) / Math.max(1, daysElapsed))}/día</small></div>
    <div class="kpi"><span>Días sin gasto</span><b class="num">${Math.max(0, daysElapsed - Object.keys(daily).filter(d => d <= t).length)}</b><small>de ${daysElapsed}</small></div>
    <div class="kpi"><span>Día más caro</span><b class="num">${peak ? money0(peak[1]) : '—'}</b><small>${peak ? fmtDate(peak[0]) : ''}</small></div>
    <div class="kpi"><span>Mes más caro</span><b style="text-transform:capitalize">${topM ? MONTHS[ymParts(topM[0])[1] - 1] : '—'}</b><small>${topM ? money0(topM[1]) : ''}</small></div></div>`;
  return h;
}

/* ---------- Gestos ---------- */
// Deslizar un movimiento a la izquierda: Duplicar / Eliminar (deslizamiento largo elimina)
(() => {
  let st = null;
  const closeAll = except => $$('.sw.open').forEach(s => { if (s !== except) { s.classList.remove('open'); s.querySelector('.item').style.transform = ''; } });
  document.addEventListener('touchstart', e => {
    const sw = e.target.closest('.sw'); if (!sw || e.target.closest('.sw-act')) { if (!e.target.closest('.sw-act')) closeAll(); return; }
    closeAll(sw); const it = sw.querySelector('.item');
    st = {sw, it, x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, lock: null, base: sw.classList.contains('open') ? -148 : 0};
    it.style.transition = 'none';
  }, {passive: true});
  document.addEventListener('touchmove', e => {
    if (!st) return; const dx = e.touches[0].clientX - st.x, dy = e.touches[0].clientY - st.y;
    if (st.lock === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) st.lock = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (st.lock !== 'x') return;
    st.dx = dx; st.it.style.transform = `translateX(${Math.min(0, st.base + dx)}px)`;
  }, {passive: true});
  document.addEventListener('touchend', () => {
    if (!st) return; const {sw, it, lock} = st, pos = st.base + st.dx; it.style.transition = '';
    if (lock === 'x') {
      sw.dataset.swiped = '1'; setTimeout(() => delete sw.dataset.swiped, 350);
      if (pos < -230) { it.style.transform = 'translateX(-110%)'; setTimeout(() => deleteTx(it.dataset.edit), 180); }
      else if (pos < -60) { sw.classList.add('open'); it.style.transform = 'translateX(-148px)'; }
      else { sw.classList.remove('open'); it.style.transform = ''; }
    }
    st = null;
  });
  // Evita abrir la edición justo después de deslizar
  document.addEventListener('click', e => { const sw = e.target.closest('.sw'); if (sw && (sw.dataset.swiped || (sw.classList.contains('open') && !e.target.closest('.sw-act')))) { e.stopPropagation(); e.preventDefault(); closeAll(); } }, true);
})();
function deleteTx(id) {
  const x = S.tx.find(t => t.id === id); if (!x) return;
  if (x.rec) { const r = S.recurring.find(r => r.id === x.rec); if (r && !r.skips.includes(ymOf(x.date))) r.skips.push(ymOf(x.date)); }
  S.tx = S.tx.filter(t => t.id !== id); save(); render();
  toast('Movimiento eliminado', 'Deshacer', () => { S.tx.push(x); if (x.rec) { const r = S.recurring.find(r => r.id === x.rec); if (r) r.skips = r.skips.filter(s => s !== ymOf(x.date)); } save(); render(); });
}
function duplicateTx(id) {
  const x = S.tx.find(t => t.id === id); if (!x) return;
  const c = {...x, id: uid(), date: todayISO(), ts: Date.now(), rec: undefined, recKey: undefined, imported: undefined, note: ''};
  S.tx.push(c); save(); closeSheet(); render();
  toast(`Duplicado con fecha de hoy`, 'Editar', () => txForm(S.tx.find(t => t.id === c.id)));
}
// Deslizar sobre el selector de mes o el calendario para cambiar de mes
(() => {
  let s = null;
  document.addEventListener('touchstart', e => { const z = e.target.closest('.monthbar, .cal, .donut-wrap'); if (!z || $('#sheetWrap').hidden === false) return; s = {x: e.touches[0].clientX, y: e.touches[0].clientY, year: !!z.querySelector('[data-year]')}; }, {passive: true});
  document.addEventListener('touchend', e => {
    if (!s) return; const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y, wasYear = s.year; s = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (wasYear) { const ny = (ui.year || +curYM().slice(0, 4)) + (dx < 0 ? 1 : -1); if (ny <= +curYM().slice(0, 4) && ny >= +firstDataYM().slice(0, 4)) { ui.year = ny; render(); } return; }
    const nm = addMonths(ui.month, dx < 0 ? 1 : -1);
    if (nm <= curYM() && nm >= addMonths(firstDataYM(), -1)) { ui.month = nm; ui.calDay = null; render(); $('#view').classList.add(dx < 0 ? 'slide-l' : 'slide-r'); setTimeout(() => $('#view').classList.remove('slide-l', 'slide-r'), 300); }
  });
})();

/* ---------- Animaciones ---------- */
function animateHero() {
  const el = $('.hero .big[data-v]'); if (!el) return;
  const to = +el.dataset.v, from = ui._heroV ?? to * 0.85; ui._heroV = to;
  if (Math.abs(to - from) < 0.01 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const t0 = performance.now(), dur = 650;
  const step = now => { const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.innerHTML = bigMoney(from + (to - from) * e); if (p < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

/* ---------- Eventos nuevos ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-imppend],[data-act="pending"],[data-year],[data-ymonth],[data-calmode],[data-repmode],[data-swdel],[data-swdup],[data-qfill],[data-act="import"],[data-act="impGo"],[data-act="txDup"]');
  if (!el) return; const d = el.dataset;
  if (d.imppend !== undefined) { IMP.onlyPend = d.imppend === '1'; const y = $('#sheet').scrollTop; importPreview(); $('#sheet').scrollTop = y; return; }
  if (d.act === 'pending') return pendingSheet();
  if (d.year) { ui.year = +d.year; return render(); }
  if (d.ymonth) { ui.month = d.ymonth; ui.calDay = null; ui.calMode = 'month'; return go(ui.tab === 'calendar' ? 'calendar' : 'home'); }
  if (d.calmode) { ui.calMode = d.calmode; return render(); }
  if (d.repmode) { ui.repMode = d.repmode; return render(); }
  if (d.swdel) return deleteTx(d.swdel);
  if (d.swdup) return duplicateTx(d.swdup);
  if (d.qfill) {
    const q = ui._qfill[+d.qfill]; if (!q) return;
    if (typeof renderTxForm === 'function' && q.acc) { readTxInputs(); Object.assign(form, {type: q.type, cat: q.cat, amount: q.amount, concept: q.concept, acc: q.acc}); return renderTxForm(); }
    form.type = q.type; form.cat = q.cat; $$('[data-ttype]').forEach(b => b.classList.toggle('on', b.dataset.ttype === q.type));
    $('#fAmount').value = String(q.amount).replace('.', ','); $('#fConcept').value = q.concept; $('#fCats').innerHTML = catGrid(); return;
  }
  if (d.act === 'import') return importSheet();
  if (d.act === 'impGo') return importGo();
  if (d.act === 'txDup') return duplicateTx(form.id);
});
/* =========================================================
   Formularios, eventos y arranque
   ========================================================= */
function render() {
  const v = $('#view'), y = v.scrollTop;
  const fn = {home: viewHome, moves: viewMoves, calendar: viewCalendar, plan: viewPlan, reports: viewReports}[ui.tab];
  v.innerHTML = fn();
  $$('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.tab === ui.tab));
  v.scrollTop = y;
  applyTheme();
  animateHero();
}
function go(tab) { ui.tab = tab; const v = $('#view'); v.classList.remove('anim'); render(); v.scrollTop = 0; void v.offsetWidth; v.classList.add('anim'); clearTimeout(go._t); go._t = setTimeout(() => v.classList.remove('anim'), 700); }
function toast(msg, action, fn) {
  const t = $('#toast'); t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action)}</button>` : ''}`; t.hidden = false;
  if (action) t.querySelector('button').onclick = () => { t.hidden = true; fn(); };
  clearTimeout(toast._t); toast._t = setTimeout(() => t.hidden = true, action ? 8000 : 2600);
}
function openSheet(html) { $('#sheet').innerHTML = '<div class="grab"></div>' + html; $('#sheetWrap').hidden = false; $('#sheet').scrollTop = 0; }
function closeSheet() { $('#sheetWrap').hidden = true; $('#sheet').innerHTML = ''; }
function applyTheme() { const t = S.settings.theme; if (t === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.dataset.theme = t; }

/* ---------- Movimiento: alta / edición ---------- */
let form = null;
function txForm(x, preset = {}) {
  const edit = !!x;
  form = x ? {...x} : {id: null, type: preset.type || 'gasto', cat: preset.cat || null, amount: preset.amount || '', concept: preset.concept || '', date: preset.date || (ui.month === curYM() ? todayISO() : monthEnd(ui.month)), note: '', repeat: false};
  if (!form.cat) form.cat = catsOf(form.type)[0]?.id;
  const concepts = [...new Set(S.tx.slice(-400).map(t => t.concept).filter(Boolean))].slice(-150);
  openSheet(`<div class="sheet-h"><button data-close style="color:var(--ink2);font-weight:500">Cancelar</button><h3>${edit ? 'Editar' : 'Nuevo'} movimiento</h3><button data-act="txSave">Guardar</button></div>
    <div class="seg" id="ttype"><button data-ttype="gasto" class="${form.type === 'gasto' ? 'on' : ''}">Gasto</button><button data-ttype="ingreso" class="${form.type === 'ingreso' ? 'on' : ''}">Ingreso</button></div>
    ${!edit && (ui._qfill = frequentItems(10)).length ? `<div class="chips" style="padding-top:0">${ui._qfill.map((q, i) => `<button class="chip" data-qfill="${i}"><i class="dot" style="background:${catById(q.cat).color}"></i>${esc(q.concept)} · ${money(q.amount)}</button>`).join('')}</div>` : ''}
    <div class="amount-in"><input id="fAmount" inputmode="decimal" placeholder="0,00 €" value="${form.amount ? String(form.amount).replace('.', ',') : ''}" autocomplete="off"></div>
    <div class="form"><div class="field"><label>Concepto</label><input id="fConcept" list="concepts" placeholder="p. ej. Mercadona" value="${esc(form.concept)}" autocomplete="off"></div>
      <div class="field"><label>Fecha</label><input id="fDate" type="date" value="${form.date}"></div>
      <div class="field"><label>Nota</label><input id="fNote" placeholder="Opcional" value="${esc(form.note || '')}"></div>
      ${!edit ? `<div class="field"><label style="width:auto;flex:1">Repetir cada mes (recibo)</label><label class="switch" style="width:51px"><input type="checkbox" id="fRepeat"><i></i></label></div>` : ''}</div>
    <datalist id="concepts">${concepts.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    <div class="sub" style="margin:0 4px 8px">Categoría</div><div class="catgrid" id="fCats">${catGrid()}</div>
    ${x?.rec ? `<p class="sub" style="text-align:center">Generado automáticamente por el recibo "${esc(S.recurring.find(r => r.id === x.rec)?.concept || '')}". Si lo borras no se volverá a crear este mes.</p>` : ''}
    ${edit ? `<button class="btn ghost" data-act="txDup" style="margin-bottom:8px">Duplicar con fecha de hoy</button><button class="btn danger" data-act="txDel">Eliminar movimiento</button>` : ''}`);
  if (!edit && !form.amount) setTimeout(() => $('#fAmount')?.focus(), 250);
  $('#fConcept').addEventListener('change', e => { const v = normConcept(e.target.value); const prev = S.tx.slice().reverse().find(t => normConcept(t.concept) === v && t.type === form.type); if (prev) { form.cat = prev.cat; $('#fCats').innerHTML = catGrid(); } });
}
function catGrid() { return catsOf(form.type).map(c => `<button data-fcat="${c.id}" class="${form.cat === c.id ? 'on' : ''}"><i class="dot" style="background:${c.color}"></i><span>${esc(c.name)}</span></button>`).join(''); }
function txSave() {
  const amount = parseAmount($('#fAmount').value);
  if (!(amount > 0)) { toast('Introduce un importe'); $('#fAmount').focus(); return; }
  if (form.cat === PEND || !form.cat) { toast('Elige una categoría'); return; }
  const date = $('#fDate').value || todayISO();
  const data = {type: form.type, cat: form.cat, amount, concept: $('#fConcept').value.trim(), date, note: $('#fNote').value.trim()};
  if (form.id) Object.assign(S.tx.find(t => t.id === form.id), data);
  else if ($('#fRepeat')?.checked) {
    const r = {id: uid(), type: data.type, concept: data.concept || catById(data.cat).name, cat: data.cat, amount, day: +date.slice(8), freq: 1, start: ymOf(date), end: null, active: true, sub: /suscrip/i.test(catById(data.cat).name), skips: []};
    S.recurring.push(r); postDueRecurring();
  } else S.tx.push({id: uid(), ...data, ts: Date.now()});
  save(); closeSheet(); render();
  if (!form.id) checkBudgetAfter(data);
}
function checkBudgetAfter(d) {
  if (d.type !== 'gasto') return toast('Ingreso guardado');
  const c = catById(d.cat); if (!c.budget) return toast('Gasto guardado');
  const s = monthStats(ymOf(d.date)).byCat[c.id]?.total || 0;
  toast(s > c.budget ? `Has superado el tope de ${c.name} (${money0(s)} / ${money0(c.budget)})` : `${c.name}: ${pct(s / c.budget)} del tope usado`);
}
function txDel() {
  const x = S.tx.find(t => t.id === form.id); if (!x) return;
  if (!confirm('¿Eliminar este movimiento?')) return;
  if (x.rec) { const r = S.recurring.find(r => r.id === x.rec); if (r && !r.skips.includes(ymOf(x.date))) r.skips.push(ymOf(x.date)); }
  S.tx = S.tx.filter(t => t.id !== x.id); save(); closeSheet(); render();
  toast('Movimiento eliminado', 'Deshacer', () => { S.tx.push(x); if (x.rec) { const r = S.recurring.find(r => r.id === x.rec); if (r) r.skips = r.skips.filter(s => s !== ymOf(x.date)); } save(); render(); });
}

/* ---------- Tope ---------- */
function budgetForm(id) {
  const c = catById(id), avg = avgMonthly('expense', 1) ? sum(historyMonths(curYM(), 3), m => monthStats(m).byCat[id]?.total || 0) / Math.max(1, historyMonths(curYM(), 3).length) : 0;
  openSheet(`<div class="sheet-h"><button data-close style="color:var(--ink2);font-weight:500">Cancelar</button><h3>Tope · ${esc(c.name)}</h3><button data-act="budgetSave" data-id="${id}">Guardar</button></div>
    <div class="amount-in"><input id="bAmount" inputmode="decimal" placeholder="Sin tope" value="${c.budget ? String(c.budget).replace('.', ',') : ''}"></div>
    ${avg ? `<p class="sub" style="text-align:center;margin-top:-6px">Tu media de los últimos meses: <b>${money0(avg)}</b>. Un tope un 10 % inferior sería ${money0(avg * .9)}.</p><div class="btns" style="margin-bottom:14px"><button class="btn ghost sm" style="width:100%" data-bset="${Math.round(avg * .9)}">${money0(avg * .9)}</button><button class="btn ghost sm" style="width:100%" data-bset="${Math.round(avg)}">${money0(avg)}</button></div>` : ''}
    <button class="btn danger" data-act="budgetClear" data-id="${id}">Quitar tope</button>`);
}

/* ---------- Ahorro ---------- */
function savingForm(dir, goal = null, edit = null) {
  const s = edit || {amount: '', date: todayISO(), concept: '', goal};
  const snap = snapshot(curYM());
  openSheet(`<div class="sheet-h"><button data-close style="color:var(--ink2);font-weight:500">Cancelar</button><h3>${edit ? 'Editar ahorro' : dir > 0 ? 'Apartar ahorro' : 'Retirar ahorro'}</h3><button data-act="saveMove" data-dir="${dir}" data-id="${edit?.id || ''}">Guardar</button></div>
    <div class="amount-in"><input id="sAmount" inputmode="decimal" placeholder="0,00 €" value="${s.amount ? String(Math.abs(s.amount)).replace('.', ',') : ''}"></div>
    <p class="sub" style="text-align:center;margin-top:-6px">${dir > 0 ? `Liquidez disponible ahora: <b>${money(snap.liquid)}</b>` : `Ahorro apartado: <b>${money(snap.saved)}</b>`}</p>
    <div class="form"><div class="field"><label>Concepto</label><input id="sConcept" value="${esc(s.concept || '')}" placeholder="Opcional"></div>
    <div class="field"><label>Fecha</label><input id="sDate" type="date" value="${s.date}"></div>
    <div class="field"><label>Objetivo</label><select id="sGoal"><option value="">Ahorro libre</option>${S.goals.map(g => `<option value="${g.id}" ${s.goal === g.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></div></div>
    ${edit ? '<button class="btn danger" data-act="saveDel" data-id="' + edit.id + '">Eliminar</button>' : ''}`);
  setTimeout(() => $('#sAmount')?.focus(), 250);
}
function goalForm(g) {
  const x = g || {name: '', target: '', deadline: addMonths(curYM(), 12) + '-01', color: PALETTE[S.goals.length % PALETTE.length]};
  openSheet(`<div class="sheet-h"><button data-close style="color:var(--ink2);font-weight:500">Cancelar</button><h3>${g ? 'Editar' : 'Nuevo'} objetivo</h3><button data-act="goalSave" data-id="${g?.id || ''}">Guardar</button></div>
    <div class="form"><div class="field"><label>Nombre</label><input id="gName" value="${esc(x.name)}" placeholder="Fondo de emergencia"></div>
    <div class="field"><label>Importe</label><input id="gTarget" inputmode="decimal" value="${x.target ? String(x.target).replace('.', ',') : ''}" placeholder="0 €"></div>
    <div class="field"><label>Fecha límite</label><input id="gDate" type="date" value="${x.deadline}"></div></div>
    <div class="form"><div class="colors" id="gColors">${PALETTE.slice(0, 10).map(c => `<button data-gcolor="${c}" class="${x.color === c ? 'on' : ''}" style="background:${c}"></button>`).join('')}</div></div>
    ${g ? '<button class="btn danger" data-act="goalDel" data-id="' + g.id + '">Eliminar objetivo</button><p class="sub" style="text-align:center">Lo ahorrado pasará a ahorro libre.</p>' : ''}`);
}

/* ---------- Recibos ---------- */
function recForm(r, preset = {}) {
  const x = r ? {...r} : {type: 'gasto', concept: preset.concept || '', cat: preset.cat || catsOf('gasto')[0].id, amount: preset.amount || '', day: preset.day || +todayISO().slice(8), freq: 1, start: curYM(), end: '', active: true, sub: !!preset.sub};
  form = {type: x.type, cat: x.cat, recId: r?.id};
  openSheet(`<div class="sheet-h"><button data-close style="color:var(--ink2);font-weight:500">Cancelar</button><h3>${r ? 'Editar' : 'Nuevo'} recibo</h3><button data-act="recSave">Guardar</button></div>
    <div class="seg"><button data-ttype="gasto" class="${x.type === 'gasto' ? 'on' : ''}">Cargo</button><button data-ttype="ingreso" class="${x.type === 'ingreso' ? 'on' : ''}">Ingreso periódico</button></div>
    <div class="amount-in"><input id="rAmount" inputmode="decimal" placeholder="0,00 €" value="${x.amount ? String(x.amount).replace('.', ',') : ''}"></div>
    <div class="form"><div class="field"><label>Concepto</label><input id="rConcept" value="${esc(x.concept)}" placeholder="Alquiler, luz, Netflix…"></div>
    ${activeAccounts().length > 1 ? `<div class="field"><label>Cuenta</label><select id="rAcc">${accOptions(x.acc || defAcc().id)}</select></div>` : ''}
    <div class="field"><label>Día de cargo</label><input id="rDay" type="number" min="1" max="31" inputmode="numeric" value="${x.day}"></div>
    <div class="field"><label>Frecuencia</label><select id="rFreq">${Object.entries(FREQS).map(([k, v]) => `<option value="${k}" ${+x.freq === +k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
    <div class="field"><label>Desde</label><input id="rStart" type="month" value="${x.start}"></div>
    <div class="field"><label>Hasta</label><input id="rEnd" type="month" value="${x.end || ''}" placeholder="Sin fin"></div>
    <div class="field"><label style="width:auto;flex:1">Es una suscripción</label><label class="switch"><input type="checkbox" id="rSub" ${x.sub ? 'checked' : ''}><i></i></label></div>
    <div class="field"><label style="width:auto;flex:1">Activo</label><label class="switch"><input type="checkbox" id="rActive" ${x.active ? 'checked' : ''}><i></i></label></div></div>
    <div class="sub" style="margin:0 4px 8px">Categoría</div><div class="catgrid" id="fCats">${catGrid()}</div>
    <p class="sub" style="text-align:center">Se registrará solo cada ${FREQS[x.freq].toLowerCase()} en su fecha. Los cargos ya pasados desde "Desde" se crearán al guardar.</p>
    ${r ? '<button class="btn danger" data-act="recDel">Eliminar recibo</button>' : ''}`);
}
function recSave() {
  const amount = parseAmount($('#rAmount').value), concept = $('#rConcept').value.trim();
  if (!(amount > 0) || !concept) { toast('Indica concepto e importe'); return; }
  const data = {acc: $('#rAcc')?.value || form.recAcc || defAcc().id, type: form.type, concept, cat: form.cat, amount, day: clamp(+$('#rDay').value || 1, 1, 31), freq: +$('#rFreq').value, start: $('#rStart').value || curYM(), end: $('#rEnd').value || null, sub: $('#rSub').checked, active: $('#rActive').checked};
  if (form.recId) {
    const r = S.recurring.find(r => r.id === form.recId); Object.assign(r, data);
    // actualiza los cargos futuros ya creados no existen; los pasados se mantienen como histórico
  } else S.recurring.push({id: uid(), skips: [], ...data});
  const n = postDueRecurring(); save(); closeSheet(); render();
  toast(n ? `Recibo guardado · ${n} cargo${n > 1 ? 's' : ''} registrado${n > 1 ? 's' : ''}` : 'Recibo guardado');
}

/* ---------- Ajustes ---------- */
function settingsSheet() {
  const st = S.settings, lb = st.lastBackup;
  openSheet(`<div class="sheet-h"><span></span><h3>Ajustes</h3><button data-act="settingsSave">Hecho</button></div>
    <div class="sub" style="margin:0 4px 6px">PERFIL Y SALDO</div>
    <div class="form"><div class="field"><label>Nombre</label><input id="stName" value="${esc(st.name)}" placeholder="Tu nombre"></div>
    <div class="field"><label>Saldo inicial</label><input id="stBal" inputmode="decimal" value="${String(st.initialBalance).replace('.', ',')}"></div>
    <div class="field"><label>A fecha de</label><input id="stDate" type="date" value="${st.initialDate}"></div>
    <div class="field"><label>Moneda</label><select id="stCur">${['EUR', 'USD', 'GBP', 'CHF', 'MXN'].map(c => `<option ${st.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
    <div class="field"><label>Apariencia</label><select id="stTheme"><option value="auto" ${st.theme === 'auto' ? 'selected' : ''}>Automática</option><option value="light" ${st.theme === 'light' ? 'selected' : ''}>Clara</option><option value="dark" ${st.theme === 'dark' ? 'selected' : ''}>Oscura</option></select></div></div>
    <p class="sub" style="margin:-6px 4px 16px">El saldo inicial es lo que tenías en el banco al comienzo de esa fecha. Desde ahí, la app suma y resta tus movimientos. Tu saldo actual calculado: <b>${money(balanceAt(todayISO()))}</b>.</p>
    <button class="btn ghost" data-act="adjust" style="margin-bottom:18px">Cuadrar con el saldo real del banco</button>
    <div class="sub" style="margin:0 4px 6px">CATEGORÍAS</div>
    <div class="list">${S.categories.map(c => `<button class="item" data-catedit="${c.id}"><i class="dot" style="background:${c.color}"></i><div class="grow"><div class="t">${esc(c.name)}</div><div class="s">${c.type === 'gasto' ? 'Gasto' : 'Ingreso'}${c.group ? ' · ' + GROUPS[c.group] : ''}${c.budget ? ' · tope ' + money0(c.budget) : ''}</div></div>${IC.chev}</button>`).join('')}</div>
    <button class="btn ghost" data-act="catNew" style="margin-bottom:18px">${IC.plus}Nueva categoría</button>
    <div class="sub" style="margin:0 4px 6px">COPIA DE SEGURIDAD</div>
    <div class="card"><div class="row between"><div><b>Última copia</b><div class="sub">${lb ? fmtDateLong(lb.slice(0, 10)) + ' ' + lb.slice(0, 4) : 'Nunca'}</div></div><span class="pill ${!lb ? 'neg' : (Date.now() - new Date(lb)) / 864e5 > 14 ? 'warn' : 'pos'}">${!lb ? 'Pendiente' : (Date.now() - new Date(lb)) / 864e5 > 14 ? 'Antigua' : 'Al día'}</span></div>
    <p class="sub">${S.tx.length} movimientos · ${S.recurring.length} recibos · ${S.goals.length} objetivos. Guarda la copia en iCloud Drive para protegerte si borras la app o cambias de iPhone.</p>
    <div class="btns"><button class="btn sm" style="width:100%" data-act="backup">Exportar copia</button><label class="btn sm ghost" style="width:100%;position:relative">Restaurar<input type="file" id="restoreIn" accept=".json,application/json" style="position:absolute;inset:0;opacity:0"></label></div></div>
    <div class="sub" style="margin:0 4px 6px">IMPORTAR</div>
    <button class="btn ghost" data-act="import" style="margin-bottom:6px">${IC.dl}Importar extracto bancario</button>
    <p class="sub" style="margin:0 4px 18px">Carga el Excel o CSV de tu banco para completar el histórico (por ejemplo, todo 2026). Detecta duplicados y categoriza solo.</p>
    <div class="sub" style="margin:0 4px 6px">DATOS</div>
    <div class="btns" style="margin-bottom:10px"><button class="btn ghost sm" style="width:100%" data-act="demo">Cargar datos de ejemplo</button><button class="btn ghost sm" style="width:100%;color:var(--neg)" data-act="wipe">Borrar todo</button></div>
    <p class="sub" style="text-align:center;margin-top:16px">Caudal 1.2 · Tus datos se guardan solo en este dispositivo.</p>`);
  $('#restoreIn').addEventListener('change', e => e.target.files[0] && importBackup(e.target.files[0]));
}
function catForm(c) {
  const x = c || {name: '', type: 'gasto', color: PALETTE[S.categories.length % PALETTE.length], group: 'deseo'};
  openSheet(`<div class="sheet-h"><button data-act="settings" style="color:var(--ink2);font-weight:500">‹ Ajustes</button><h3>${c ? 'Categoría' : 'Nueva categoría'}</h3><button data-act="catSave" data-id="${c?.id || ''}">Guardar</button></div>
    <div class="form"><div class="field"><label>Nombre</label><input id="cName" value="${esc(x.name)}"></div>
    <div class="field"><label>Tipo</label><select id="cType" ${c ? 'disabled' : ''}><option value="gasto" ${x.type === 'gasto' ? 'selected' : ''}>Gasto</option><option value="ingreso" ${x.type === 'ingreso' ? 'selected' : ''}>Ingreso</option></select></div>
    <div class="field"><label>Naturaleza</label><select id="cGroup"><option value="">—</option>${Object.entries(GROUPS).map(([k, v]) => `<option value="${k}" ${x.group === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div></div>
    <div class="form"><div class="colors">${PALETTE.map(col => `<button data-ccolor="${col}" class="${x.color === col ? 'on' : ''}" style="background:${col}"></button>`).join('')}</div></div>
    ${c ? `<button class="btn danger" data-act="catDel" data-id="${c.id}">Eliminar categoría</button>` : ''}`);
  form = {color: x.color};
}

/* ---------- Bienvenida ---------- */
function onboarding() {
  openSheet(`<div style="text-align:center;padding:10px 0 6px"><img src="icons/icon-192.png" alt="" style="width:76px;height:76px;border-radius:18px;box-shadow:0 8px 20px rgba(8,21,48,.3)">
    <h3 style="font-family:var(--serif);font-size:28px;margin:14px 0 4px;font-weight:600">Bienvenido a Caudal</h3><p class="sub" style="margin:0 10px 18px">Tus finanzas, claras y bajo control. Empecemos con tu punto de partida.</p></div>
    <div class="form"><div class="field"><label>Tu nombre</label><input id="obName" placeholder="Opcional"></div>
    <div class="field"><label>Banco</label><input id="obBank" placeholder="p. ej. ABANCA"></div>
    <div class="field"><label>Saldo actual</label><input id="obBal" inputmode="decimal" placeholder="0,00 €"></div></div>
    <p class="sub" style="margin:-6px 4px 16px">Lo que tienes hoy en tu cuenta principal. Después añade tus recibos fijos y tu nómina en Planificar → Recibos.</p>
    <button class="btn gold" data-act="obStart" style="margin-bottom:10px">Empezar</button>
    <button class="btn ghost" data-act="obDemo">Explorar con datos de ejemplo</button>`);
}

/* ---------- Datos de ejemplo ---------- */
function loadDemo() {
  const s = blankState(); s.settings.onboarded = true; s.settings.name = S.settings.name || 'Jose';
  const C = n => s.categories.find(c => c.name === n).id;
  const start = addMonths(curYM(), -6);
  s.settings.initialDate = start + '-01'; Object.assign(s.accounts[0], {initialBalance: 4200, initialDate: start + '-01', bank: 'Banco principal', purpose: 'Nómina y día a día'});
  s.accounts.push({id: 'acc_sav', name: 'Cuenta ahorro', bank: 'Banco online', purpose: 'Ahorro', color: '#2F7A5B', initialBalance: 1500, initialDate: start + '-01'});
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const R = (concept, cat, amount, day, extra = {}) => s.recurring.push({id: uid(), type: 'gasto', concept, cat: C(cat), amount, day, freq: 1, start, end: null, active: true, sub: false, skips: [], ...extra});
  s.recurring.push({id: uid(), type: 'ingreso', concept: 'Nómina', cat: C('Nómina'), amount: 2450, day: 28, freq: 1, start, end: null, active: true, sub: false, skips: []});
  R('Alquiler', 'Vivienda', 850, 1); R('Luz · Iberdrola', 'Suministros', 62, 8); R('Fibra y móvil', 'Suministros', 45, 12);
  R('Netflix', 'Suscripciones', 13.99, 15, {sub: true}); R('Spotify', 'Suscripciones', 11.99, 3, {sub: true}); R('HBO Max', 'Suscripciones', 9.99, 20, {sub: true});
  R('Gimnasio', 'Salud', 39.9, 5, {sub: true}); R('Seguro coche', 'Seguros', 420, 10, {freq: 12, start: addMonths(curYM(), -2)});
  const shops = [['Mercadona', 'Supermercado', 35, 85], ['Lidl', 'Supermercado', 20, 55], ['Gasolina', 'Transporte', 45, 70], ['Metro', 'Transporte', 8, 12], ['Restaurante', 'Restauración', 25, 70], ['Café', 'Restauración', 2, 5], ['Cine', 'Ocio', 9, 22], ['Amazon', 'Compras', 15, 90], ['Zara', 'Compras', 30, 80], ['Farmacia', 'Salud', 6, 25], ['Uber Eats', 'Restauración', 18, 32]];
  const t = todayISO();
  for (let ym = start; ym <= curYM(); ym = addMonths(ym, 1)) {
    const D = daysIn(ym);
    for (let d = 1; d <= D; d++) {
      const ds = `${ym}-${pad(d)}`; if (ds > t) break;
      const n = rnd() < .35 ? 0 : rnd() < .6 ? 1 : 2 + (weekday(ds) >= 5 ? 1 : 0);
      for (let k = 0; k < n; k++) { const sh = shops[Math.floor(rnd() * shops.length)]; s.tx.push({id: uid(), type: 'gasto', cat: C(sh[1]), amount: round2(sh[2] + rnd() * (sh[3] - sh[2])), concept: sh[0], date: ds, note: ''}); }
    }
    if (rnd() < .4) s.tx.push({id: uid(), type: 'ingreso', cat: C('Extras'), amount: round2(80 + rnd() * 250), concept: 'Venta Wallapop', date: `${ym}-${pad(Math.min(D, 6 + Math.floor(rnd() * 15)))}`, note: ''});
    if (ym < curYM()) s.tx.push({id: uid(), type: 'transfer', acc: 'acc_main', accTo: 'acc_sav', amount: 200, concept: 'Traspaso a ahorro', date: `${ym}-29`, note: ''});
    if (ym < curYM()) s.savings.push({id: uid(), amount: 250, date: `${ym}-28`, concept: 'Aportación mensual', goal: null});
  }
  s.tx = s.tx.filter(x => x.date <= t);
  s.goals.push({id: 'g1', name: 'Fondo de emergencia', target: 9000, deadline: addMonths(curYM(), 14) + '-01', color: '#2F5D50'});
  s.goals.push({id: 'g2', name: 'Viaje a Japón', target: 3500, deadline: addMonths(curYM(), 9) + '-01', color: '#B08D57'});
  s.savings.forEach((x, i) => x.goal = i % 2 ? 'g2' : 'g1');
  s.categories.find(c => c.name === 'Supermercado').budget = 380; s.categories.find(c => c.name === 'Restauración').budget = 220;
  s.categories.find(c => c.name === 'Compras').budget = 150; s.categories.find(c => c.name === 'Ocio').budget = 90;
  S = s; postDueRecurring(); save(); closeSheet(); ui.month = curYM(); go('home'); toast('Datos de ejemplo cargados. Bórralos en Ajustes cuando quieras.');
}

/* ---------- Eventos ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act],[data-tab],[data-close],[data-edit],[data-acc],[data-jump],[data-f],[data-day],[data-plan],[data-period],[data-budget],[data-ttype],[data-fcat],[data-goalin],[data-goalout],[data-goaledit],[data-recedit],[data-sedit],[data-gcolor],[data-ccolor],[data-catedit],[data-bset],[data-addday],[data-tabgo],[data-subtorec]');
  if (!el) return;
  const d = el.dataset;
  if ('close' in d) return closeSheet();
  if (d.tab) return go(d.tab);
  if (d.tabgo) return go(d.tabgo);
  if (d.edit) { const x = S.tx.find(t => t.id === d.edit); if (x) txForm(x); return; }
  if (d.acc) { ui.open.has(d.acc) ? ui.open.delete(d.acc) : ui.open.add(d.acc); return render(); }
  if (d.jump) { ui.open.add(d.jump); render(); $('#acc-' + d.jump)?.scrollIntoView({behavior: 'smooth', block: 'center'}); return; }
  if (d.f) { ui[d.f] = d.v; return render(); }
  if (d.day) { ui.calDay = ui.calDay === d.day ? null : d.day; render(); return; }
  if (d.addday) return txForm(null, {date: d.addday});
  if (d.plan) { ui.plan = d.plan; return render(); }
  if (d.period) { ui.period = d.period === 'ytd' ? 'ytd' : +d.period; return render(); }
  if (d.budget) return budgetForm(d.budget);
  if (d.bset) { $('#bAmount').value = d.bset; return; }
  if (d.ttype) { form.type = d.ttype; form.cat = catsOf(d.ttype)[0]?.id; $$('[data-ttype]').forEach(b => b.classList.toggle('on', b === el)); $('#fCats').innerHTML = catGrid(); return; }
  if (d.fcat) { form.cat = d.fcat; $('#fCats').innerHTML = catGrid(); return; }
  if (d.goalin) return savingForm(1, d.goalin);
  if (d.goalout) return savingForm(-1, d.goalout);
  if (d.goaledit) return goalForm(S.goals.find(g => g.id === d.goaledit));
  if (d.recedit) return recForm(S.recurring.find(r => r.id === d.recedit));
  if (d.subtorec) { const L = S.tx.filter(x => normConcept(x.concept) === d.subtorec).sort((a, b) => b.date.localeCompare(a.date)); const x = L[0]; return recForm(null, {concept: x.concept, cat: x.cat, amount: x.amount, day: +x.date.slice(8), sub: true}); }
  if (d.sedit) { const s = S.savings.find(s => s.id === d.sedit); return savingForm(s.amount >= 0 ? 1 : -1, s.goal, s); }
  if (d.gcolor) { $$('[data-gcolor]').forEach(b => b.classList.toggle('on', b === el)); return; }
  if (d.ccolor) { form.color = d.ccolor; $$('[data-ccolor]').forEach(b => b.classList.toggle('on', b === el)); return; }
  if (d.catedit) return catForm(S.categories.find(c => c.id === d.catedit));
  const A = {
    mprev: () => { ui.month = addMonths(ui.month, -1); ui.calDay = null; render(); },
    mnext: () => { if (ui.month < curYM()) ui.month = addMonths(ui.month, 1); ui.calDay = null; render(); },
    settings: settingsSheet,
    txSave, txDel,
    budgetSave: () => { const c = catById(d.id); const v = parseAmount($('#bAmount').value); c.budget = v > 0 ? v : null; save(); closeSheet(); render(); },
    budgetClear: () => { catById(d.id).budget = null; save(); closeSheet(); render(); },
    saveIn: () => savingForm(1), saveOut: () => savingForm(-1),
    saveMove: () => {
      const v = parseAmount($('#sAmount').value); if (!(v > 0)) return toast('Introduce un importe');
      const dir = +d.dir, goal = $('#sGoal').value || null;
      if (dir < 0 && v > (goal ? goalSaved(goal) : savingsAt(todayISO())) + 0.001) return toast('No puedes retirar más de lo apartado');
      const data = {amount: dir * v, date: $('#sDate').value || todayISO(), concept: $('#sConcept').value.trim(), goal};
      if (d.id) Object.assign(S.savings.find(s => s.id === d.id), data); else S.savings.push({id: uid(), ...data});
      save(); closeSheet(); render(); toast(dir > 0 ? `${money(v)} apartados · fuera de tu liquidez` : `${money(v)} devueltos a tu liquidez`);
    },
    saveDel: () => { S.savings = S.savings.filter(s => s.id !== d.id); save(); closeSheet(); render(); },
    goalNew: () => goalForm(null),
    goalSave: () => {
      const name = $('#gName').value.trim(), target = parseAmount($('#gTarget').value); if (!name || !(target > 0)) return toast('Indica nombre e importe');
      const color = $('[data-gcolor].on')?.dataset.gcolor || PALETTE[0], deadline = $('#gDate').value || addMonths(curYM(), 12) + '-01';
      if (d.id) Object.assign(S.goals.find(g => g.id === d.id), {name, target, deadline, color}); else S.goals.push({id: uid(), name, target, deadline, color, created: todayISO()});
      save(); closeSheet(); render();
    },
    goalDel: () => { if (!confirm('¿Eliminar el objetivo?')) return; S.goals = S.goals.filter(g => g.id !== d.id); S.savings.forEach(s => { if (s.goal === d.id) s.goal = null; }); save(); closeSheet(); render(); },
    recNew: () => recForm(null), recSave,
    recDel: () => {
      if (!confirm('¿Eliminar el recibo? Los cargos ya registrados se conservan en tu historial.')) return;
      S.recurring = S.recurring.filter(r => r.id !== form.recId); S.tx.forEach(x => { if (x.rec === form.recId) { x.rec = null; x.recKey = null; } }); save(); closeSheet(); render();
    },
    settingsSave: () => {
      const st = S.settings; st.name = $('#stName').value.trim();
      st.currency = $('#stCur').value; st.theme = $('#stTheme').value; save(); closeSheet(); render();
    },
    adjust: () => {
      adjustAccount(d.id || defAcc().id);
    },
    catNew: () => catForm(null),
    catSave: () => {
      const name = $('#cName').value.trim(); if (!name) return toast('Ponle un nombre');
      const data = {name, group: $('#cGroup').value || null, color: form.color};
      if (d.id) Object.assign(catById(d.id), data); else S.categories.push({id: uid(), type: $('#cType').value, budget: null, ...data});
      save(); settingsSheet(); render();
    },
    catDel: () => {
      const used = S.tx.filter(x => x.cat === d.id).length;
      const c = catById(d.id), alt = catsOf(c.type).find(k => k.id !== d.id);
      if (!alt) return toast('Necesitas al menos una categoría de este tipo');
      if (!confirm(used ? `Tiene ${used} movimientos que pasarán a "${alt.name}". ¿Continuar?` : '¿Eliminar la categoría?')) return;
      S.tx.forEach(x => { if (x.cat === d.id) x.cat = alt.id; }); S.recurring.forEach(r => { if (r.cat === d.id) r.cat = alt.id; });
      S.categories = S.categories.filter(k => k.id !== d.id); save(); settingsSheet(); render();
    },
    backup: exportBackup, shareFile, downloadFile,
    demo: () => { if (S.tx.length && !confirm('Esto reemplaza tus datos actuales por datos de ejemplo. ¿Seguro? (Haz antes una copia)')) return; loadDemo(); },
    wipe: () => { if (!confirm('¿Borrar TODOS los datos de este dispositivo? No se puede deshacer.')) return; if (!confirm('Última confirmación: ¿has hecho copia de seguridad?')) return; S = blankState(); save(); closeSheet(); render(); onboarding(); },
    obStart: () => { S.settings.name = $('#obName').value.trim(); Object.assign(defAcc(), {initialBalance: parseAmount($('#obBal').value), initialDate: todayISO(), bank: $('#obBank')?.value.trim() || ''}); S.settings.onboarded = true; save(); closeSheet(); render(); },
    obDemo: loadDemo,
    report: openReport, closeReport: () => $('#reportView')?.remove(), print: printReport, reportFile,
    excel: exportExcel,
  };
  if (A[d.act]) A[d.act]();
});
document.addEventListener('input', e => { if (e.target.id === 'q') { ui.q = e.target.value; clearTimeout(ui._qt); ui._qt = setTimeout(() => { const pos = e.target.selectionStart; render(); const q = $('#q'); q.focus(); q.setSelectionRange(pos, pos); }, 220); } });
$('#fab').addEventListener('click', () => txForm(null, ui.tab === 'calendar' && ui.calDay ? {date: ui.calDay} : {}));
document.addEventListener('click', e => { if (e.target.closest('.monthbar .lbl') && ui.month !== curYM()) { ui.month = curYM(); render(); } });

/* Deslizar la hoja hacia abajo para cerrarla */
(() => {
  let y0 = null; const sh = $('#sheet');
  sh.addEventListener('touchstart', e => { y0 = sh.scrollTop <= 0 ? e.touches[0].clientY : null; }, {passive: true});
  sh.addEventListener('touchmove', e => { if (y0 === null) return; const dy = e.touches[0].clientY - y0; if (dy > 0) sh.style.transform = `translateY(${dy}px)`; }, {passive: true});
  sh.addEventListener('touchend', e => { if (y0 === null) return; const dy = (e.changedTouches[0].clientY - y0); sh.style.transform = ''; if (dy > 120) closeSheet(); y0 = null; });
})();

/* ---------- Arranque ---------- */
function boot() {
  postDueRecurring();
  render();
  if (!S.settings.onboarded) onboarding(); else setTimeout(maybeShowClosing, 700);
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  // Cambio de día con la app abierta: vuelve a contabilizar recibos
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (postDueRecurring()) toast('Recibos del día registrados'); if (ui.month > curYM()) ui.month = curYM(); render(); } });
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').then(reg => {
      reg.addEventListener('updatefound', () => { const nw = reg.installing; nw?.addEventListener('statechange', () => { if (nw.state === 'installed' && navigator.serviceWorker.controller) toast('Nueva versión disponible', 'Actualizar', () => nw.postMessage('skipWaiting')); }); });
      setInterval(() => reg.update().catch(() => {}), 3600e3);
    }).catch(() => {});
    let reloaded = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
  }
  if (ui.tab === 'reports') loadExcelJS().catch(() => {});
}
boot();

/* =========================================================
   Caudal 1.3.1 · Cuentas, traspasos, cierre de mes, comparación
   interanual, modo privado, simulador y reglas aprendidas.
   (Solo declaraciones de función y listeners: se cargan al final.)
   ========================================================= */

/* ---------- Utilidades de cuentas ---------- */
function accLabel(id) { const a = accById(id); return a.bank ? `${a.name} · ${a.bank}` : a.name; }
function accOptions(sel) { return S.accounts.filter(a => !a.archived || a.id === sel).map(a => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${esc(accLabel(a.id))}</option>`).join(''); }
function accColors() { return ['#1F3A68', '#2F7A5B', '#B08D57', '#8E3B46', '#3F7A78', '#7D5A7A', '#5B6F8F', '#A06A3A', '#2F5D50', '#4E5D78']; }
function bankList() { return ['ABANCA', 'Santander', 'BBVA', 'CaixaBank', 'Sabadell', 'Bankinter', 'ING', 'Unicaja', 'Kutxabank', 'Ibercaja', 'Cajamar', 'Openbank', 'EVO Banco', 'Revolut', 'N26', 'Trade Republic', 'MyInvestor', 'Caja Rural', 'Deutsche Bank', 'Efectivo']; }
function accMonthFlows(id, ym) {
  let inn = 0, out = 0;
  for (const x of txIn(ym)) {
    if (x.type === 'transfer') { if (accOf(x) === id) out += x.amount; if (x.accTo === id) inn += x.amount; }
    else if (accOf(x) === id) { if (x.type === 'ingreso') inn += x.amount; else out += x.amount; }
  }
  return {inn: round2(inn), out: round2(out)};
}

/* ---------- Cabecera con modo privado ---------- */
function header(title, kicker, right = '') {
  const on = !!S.settings.privacy;
  const eye = `<button class="iconbtn ${on ? 'priv-on' : ''}" data-act="privacy" aria-label="${on ? 'Mostrar importes' : 'Ocultar importes'}"><svg viewBox="0 0 24 24">${on ? '<path d="M3 3l18 18"/><path d="M10.6 5.1A9.8 9.8 0 0 1 12 5c5 0 9 4.5 10 7-.4 1-1.3 2.4-2.6 3.7M6.3 6.4C4.3 7.8 2.7 9.9 2 12c1 2.5 5 7 10 7 1.8 0 3.4-.5 4.8-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>' : '<path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12z"/><circle cx="12" cy="12" r="3"/>'}</svg></button>`;
  return `<div class="top"><div><div class="kicker">${esc(kicker)}</div><h1>${esc(title)}</h1></div><div class="row" style="gap:8px">${eye}${right}</div></div>`;
}

/* ---------- Filas de movimientos (con cuenta y traspasos) ---------- */
function txRow(x) {
  const multi = S.accounts.length > 1;
  if (x.type === 'transfer') {
    return `<div class="sw"><div class="sw-act"><button data-swdup="${x.id}">Duplicar</button><button class="del" data-swdel="${x.id}">Eliminar</button></div><button class="item" data-edit="${x.id}"><div class="avatar" style="background:#7A8BA6">⇄</div>
      <div class="grow"><div class="t ell">${esc(x.concept || 'Traspaso')}</div><div class="s ell">${esc(accById(accOf(x)).name)} → ${esc(accById(x.accTo).name)} · ${fmtDate(x.date)}</div></div>
      <div class="a num muted">${money(x.amount)}</div></button></div>`;
  }
  const c = catById(x.cat), a = accById(accOf(x));
  return `<div class="sw"><div class="sw-act"><button data-swdup="${x.id}">Duplicar</button><button class="del" data-swdel="${x.id}">Eliminar</button></div><button class="item" data-edit="${x.id}"><div class="avatar" style="background:${c.color}">${esc(initials(c.name))}</div>
    <div class="grow"><div class="t ell">${esc(x.concept || c.name)}</div><div class="s ell">${periodOf(x) !== ymOf(x.date) ? `<span class="pill gold">Cuenta en ${MONTHS_S[ymParts(periodOf(x))[1] - 1]}</span> ` : ''}${esc(c.name)}${multi ? ` · <span class="acc-tag" style="--ac:${a.color}">${esc(a.name)}</span>` : ''} · ${fmtDate(x.date)}${x.rec ? ' · <span class="pill gold">Recibo</span>' : ''}</div></div>
    <div class="a num ${x.type === 'ingreso' ? 'pos' : ''}">${signed(x.amount, x.type)}</div></button></div>`;
}

/* ---------- Alta / edición con cuenta y traspasos ---------- */
function txForm(x, preset = {}) {
  const def = preset.acc || ui.lastAcc && S.accounts.some(a => a.id === ui.lastAcc && !a.archived) && ui.lastAcc || defAcc().id;
  form = x ? {...x, acc: accOf(x)} : {id: null, type: preset.type || 'gasto', cat: preset.cat || null, amount: preset.amount || '', concept: preset.concept || '', date: preset.date || (ui.month === curYM() ? todayISO() : monthEnd(ui.month)), note: '', acc: def, accTo: preset.accTo || null};
  if (form.type !== 'transfer' && !form.cat) form.cat = catsOf(form.type)[0]?.id;
  if (form.type === 'transfer' && !form.accTo) form.accTo = activeAccounts().find(a => a.id !== form.acc)?.id || null;
  renderTxForm();
}
function renderTxForm() {
  const edit = !!form.id, multi = activeAccounts().length > 1, T = form.type === 'transfer';
  const concepts = [...new Set(S.tx.slice(-400).map(t => t.concept).filter(Boolean))].slice(-150);
  const accChips = (key, label) => `<div class="sub" style="margin:0 4px 8px">${label}</div><div class="chips accs" style="padding-top:0">${activeAccounts().map(a => `<button class="chip ${form[key] === a.id ? 'on' : ''}" data-faccsel="${key}|${a.id}"><i class="dot" style="background:${a.color}"></i>${esc(a.name)}${a.bank ? ` <span class="muted" style="font-weight:400">· ${esc(a.bank)}</span>` : ''}</button>`).join('')}</div>`;
  openSheet(`<div class="sheet-h"><button data-close style="color:var(--ink2);font-weight:500">Cancelar</button><h3>${edit ? 'Editar' : 'Nuevo'} movimiento</h3><button data-act="txSave">Guardar</button></div>
    <div class="seg"><button data-ttx="gasto" class="${form.type === 'gasto' ? 'on' : ''}">Gasto</button><button data-ttx="ingreso" class="${form.type === 'ingreso' ? 'on' : ''}">Ingreso</button>${multi || T ? `<button data-ttx="transfer" class="${T ? 'on' : ''}">Traspaso</button>` : ''}</div>
    ${!edit && !T && (ui._qfill = frequentItems(10)).length ? `<div class="chips" style="padding-top:0">${ui._qfill.map((q, i) => `<button class="chip" data-qfill="${i}"><i class="dot" style="background:${catById(q.cat).color}"></i>${esc(q.concept)} · ${money(q.amount)}</button>`).join('')}</div>` : ''}
    <div class="amount-in"><input id="fAmount" inputmode="decimal" placeholder="0,00 €" value="${form.amount ? String(form.amount).replace('.', ',') : ''}" autocomplete="off"></div>
    ${T ? accChips('acc', 'Desde') + accChips('accTo', 'Hacia') : multi ? accChips('acc', form.type === 'gasto' ? 'Sale de' : 'Entra en') : ''}
    <div class="form"><div class="field"><label>Concepto</label><input id="fConcept" list="concepts" placeholder="${T ? 'Traspaso' : 'p. ej. Mercadona'}" value="${esc(form.concept)}" autocomplete="off"></div>
      <div class="field"><label>Fecha</label><input id="fDate" type="date" value="${form.date}"></div>
      <div class="field"><label>Nota</label><input id="fNote" placeholder="Opcional" value="${esc(form.note || '')}"></div>
      ${periodField()}
      ${!edit ? `<div class="field"><label style="width:auto;flex:1">${T ? 'Repetir cada mes' : 'Repetir cada mes (recibo)'}</label><label class="switch" style="width:51px"><input type="checkbox" id="fRepeat"><i></i></label></div>` : ''}</div>
    <datalist id="concepts">${concepts.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    ${T ? `<p class="sub" style="text-align:center;margin-top:-4px">Un traspaso entre tus cuentas no es gasto ni ingreso: cambia el saldo de cada cuenta pero no tu total.</p>` : `<div class="sub" style="margin:0 4px 8px">Categoría</div><div class="catgrid" id="fCats">${catGrid()}</div>`}
    ${form.rec ? `<p class="sub" style="text-align:center">Generado automáticamente por el recibo "${esc(S.recurring.find(r => r.id === form.rec)?.concept || '')}". Si lo borras no se volverá a crear este mes.</p>` : ''}
    ${edit ? `<button class="btn ghost" data-act="txDup" style="margin-bottom:8px">Duplicar con fecha de hoy</button><button class="btn danger" data-act="txDel">Eliminar movimiento</button>` : ''}`);
  if (!edit && !form.amount) setTimeout(() => $('#fAmount')?.focus(), 250);
  $('#fConcept').addEventListener('change', e => { if (form.type === 'transfer') return; const v = normConcept(e.target.value); const prev = S.tx.slice().reverse().find(t => normConcept(t.concept) === v && t.type === form.type && t.cat !== PEND); if (prev) { form.cat = prev.cat; $('#fCats').innerHTML = catGrid(); } });
}
function readTxInputs() { if (!$('#fAmount')) return; form.amount = $('#fAmount').value ? parseAmount($('#fAmount').value) : ''; form.concept = $('#fConcept').value; form.date = $('#fDate').value || form.date; form.note = $('#fNote').value; }
function txSave() {
  const amount = parseAmount($('#fAmount').value);
  if (!(amount > 0)) { toast('Introduce un importe'); $('#fAmount').focus(); return; }
  const T = form.type === 'transfer';
  if (T && (!form.accTo || form.accTo === form.acc)) return toast('Elige dos cuentas distintas');
  if (!T && (form.cat === PEND || !form.cat)) return toast('Elige una categoría');
  const date = $('#fDate').value || todayISO();
  const data = T ? {type: 'transfer', cat: null, acc: form.acc, accTo: form.accTo, amount, concept: $('#fConcept').value.trim() || 'Traspaso', date, note: $('#fNote').value.trim()}
    : {type: form.type, cat: form.cat, acc: form.acc || defAcc().id, amount, concept: $('#fConcept').value.trim(), date, note: $('#fNote').value.trim()};
  if (!T) { const pv = $('#fPeriod')?.value; if (pv) data.period = pv; else data.period = undefined; }
  ui.lastAcc = data.acc;
  if (form.id) { const t = S.tx.find(t => t.id === form.id); Object.assign(t, data); if (!T) delete t.accTo; }
  else if ($('#fRepeat')?.checked) {
    if (T) { S.recurring.push({id: uid(), type: 'transfer', concept: data.concept, cat: null, acc: data.acc, accTo: data.accTo, amount, day: +date.slice(8), freq: 1, start: ymOf(date), end: null, active: true, sub: false, skips: []}); }
    else S.recurring.push({id: uid(), type: data.type, acc: data.acc, concept: data.concept || catById(data.cat).name, cat: data.cat, amount, day: +date.slice(8), freq: 1, start: ymOf(date), end: null, active: true, sub: /suscrip/i.test(catById(data.cat).name), skips: []});
    postDueRecurring();
  } else S.tx.push({id: uid(), ...data, ts: Date.now()});
  save(); closeSheet(); render();
  if (!form.id) { if (T) toast(`Traspaso de ${money(amount)} a ${accById(data.accTo).name}`); else checkBudgetAfter(data); }
}

/* ---------- Cuentas ---------- */
function accountsStrip() {
  const t = todayISO(), A = activeAccounts();
  return `<div class="acc-strip">${A.map(a => `<button class="acc-card" data-accopen="${a.id}" style="--ac:${a.color}"><div class="row between"><span class="ab ell">${esc(a.bank || 'Sin banco')}</span>${a.isDefault ? '<span class="pill" style="padding:1px 6px">Principal</span>' : ''}</div>
      <b class="ell">${esc(a.name)}</b><div class="num av">${money(accBalanceAt(a, t))}</div><small class="ell">${esc(a.purpose || '')}</small></button>`).join('')}
    <button class="acc-card add" data-act="accNew"><span>+</span><small>Añadir cuenta</small></button></div>`;
}
function accountMini(id) {
  const a = accById(id), f = accMonthFlows(id, ui.month);
  return `<div class="card acc-mini" style="--ac:${a.color}"><div class="row between"><div><div class="sub">${esc(a.bank || '')}${a.purpose ? ' · ' + esc(a.purpose) : ''}</div><b style="font-size:17px">${esc(a.name)}</b></div><div style="text-align:right"><div class="sub">Saldo hoy</div><b class="num" style="font-size:17px">${money(accBalanceAt(a, todayISO()))}</b></div></div>
    <div class="row sub" style="gap:16px;margin-top:8px"><span>Entradas ${monthShort(ui.month)}: <b class="pos">${money0(f.inn)}</b></span><span>Salidas: <b>${money0(f.out)}</b></span></div></div>`;
}
function accSheet(id) {
  const a = accById(id), t = todayISO(), f = accMonthFlows(id, curYM());
  const L = S.tx.filter(x => accOf(x) === id || x.accTo === id).sort((p, q) => q.date.localeCompare(p.date)).slice(0, 15);
  openSheet(`<div class="sheet-h"><span style="width:60px"></span><h3>${esc(a.name)}</h3><button data-close>Cerrar</button></div>
    <section class="hero" style="background:radial-gradient(120% 90% at 0% 0%,${a.color} 0%,#0B1A33 100%)"><div class="lab">${esc(a.bank || 'Cuenta')}${a.purpose ? ' · ' + esc(a.purpose) : ''}</div><div class="big num">${bigMoney(accBalanceAt(a, t))}</div>
      <div class="split"><div><span>Entradas mes</span><b class="num">${money0(f.inn)}</b></div><div><span>Salidas mes</span><b class="num">${money0(f.out)}</b></div><div><span>Movimientos</span><b class="num">${S.tx.filter(x => accOf(x) === id || x.accTo === id).length}</b></div></div></section>
    <div class="btns" style="margin-bottom:10px"><button class="btn gold" data-acctransfer="${id}">⇄ Traspaso</button><button class="btn ghost" data-act="adjust" data-id="${id}">Cuadrar saldo</button></div>
    <div class="btns" style="margin-bottom:14px"><button class="btn ghost" data-accmoves="${id}">Ver movimientos</button><button class="btn ghost" data-accedit="${id}">Editar cuenta</button></div>
    <div class="sec-title" style="margin-top:6px">Últimos movimientos</div><div class="list">${L.map(txRow).join('') || '<div class="empty">Sin movimientos en esta cuenta</div>'}</div>`);
}
function accForm(a) {
  const isNew = !a, x = a || {name: '', bank: '', purpose: '', color: accColors()[S.accounts.length % 10], initialBalance: '', initialDate: todayISO()};
  form = {accColor: x.color, accId: a?.id || null};
  const purposes = ['Día a día', 'Nómina', 'Ahorro', 'Gastos fijos', 'Tarjeta de crédito', 'Inversión', 'Efectivo', 'Cuenta compartida'];
  openSheet(`<div class="sheet-h"><button data-close style="color:var(--ink2);font-weight:500">Cancelar</button><h3>${isNew ? 'Nueva cuenta' : 'Editar cuenta'}</h3><button data-act="accSave">Guardar</button></div>
    <div class="form"><div class="field"><label>Nombre</label><input id="aName" value="${esc(x.name)}" placeholder="Cuenta nómina"></div>
      <div class="field"><label>Banco</label><input id="aBank" list="banks" value="${esc(x.bank)}" placeholder="ABANCA, BBVA…"></div>
      <div class="field"><label>Finalidad</label><input id="aPurpose" value="${esc(x.purpose)}" placeholder="Para qué la usas"></div>
      <div class="field"><label>IBAN</label><input id="aIban" value="${esc(x.iban || '')}" placeholder="Opcional · o últimos 4 dígitos" autocapitalize="characters"></div></div>
    <datalist id="banks">${bankList().map(b => `<option value="${b}">`).join('')}</datalist>
    <div class="chips" style="padding-top:0">${purposes.map(p => `<button class="chip" data-apurpose="${p}">${p}</button>`).join('')}</div>
    <div class="form">${isNew ? `<div class="field"><label>Saldo actual</label><input id="aBal" inputmode="decimal" placeholder="0,00 €"></div>`
      : `<div class="field"><label>Saldo inicial</label><input id="aBal" inputmode="decimal" value="${String(x.initialBalance).replace('.', ',')}"></div><div class="field"><label>A fecha de</label><input id="aDate" type="date" value="${x.initialDate}"></div>`}
      <div class="field"><label style="width:auto;flex:1">Es cuenta de ahorro</label><label class="switch"><input type="checkbox" id="aSav" ${(a ? isSavingsAcc(a) : false) ? 'checked' : ''}><i></i></label></div>
      <div class="field"><label style="width:auto;flex:1">Cuenta principal</label><label class="switch"><input type="checkbox" id="aDef" ${x.isDefault ? 'checked' : ''} ${x.isDefault ? 'disabled' : ''}><i></i></label></div></div>
    ${isNew ? '<p class="sub" style="margin:-6px 4px 14px">Pon lo que ves hoy en el banco. Los movimientos anteriores que importes en esta cuenta se usarán para el histórico sin alterar este saldo.</p>' : `<p class="sub" style="margin:-6px 4px 14px">Saldo de hoy calculado: <b>${money(accBalanceAt(a, todayISO()))}</b>. Para corregirlo es más fácil usar "Cuadrar saldo".</p>`}
    <div class="form"><div class="colors">${accColors().map(c => `<button data-acolor="${c}" class="${x.color === c ? 'on' : ''}" style="background:${c}"></button>`).join('')}</div></div>
    ${!isNew && !x.isDefault ? `<button class="btn danger" data-accdel="${a.id}">${S.tx.some(t => accOf(t) === a.id || t.accTo === a.id) ? (a.archived ? 'Reactivar cuenta' : 'Archivar cuenta') : 'Eliminar cuenta'}</button>` : ''}`);
}
function accSave() {
  const name = $('#aName').value.trim(); if (!name) return toast('Ponle un nombre a la cuenta');
  const ib = $('#aIban').value.trim(), data = {name, bank: $('#aBank').value.trim(), purpose: $('#aPurpose').value.trim(), color: form.accColor, savings: $('#aSav').checked, iban: /^\d{4}$/.test(ib) ? '···' + ib : ib.toUpperCase().replace(/\s+/g, '')};
  let a;
  if (form.accId) { a = accById(form.accId); Object.assign(a, data, {initialBalance: parseAmount($('#aBal').value), initialDate: $('#aDate').value || a.initialDate}); }
  else { a = {id: uid(), ...data, initialBalance: parseAmount($('#aBal').value), initialDate: todayISO()}; S.accounts.push(a); }
  if ($('#aDef').checked && !a.isDefault) { const da = defAcc().id; S.tx.forEach(x => { if (!x.acc) x.acc = da; }); S.recurring.forEach(r => { if (!r.acc) r.acc = da; }); S.accounts.forEach(o => o.isDefault = o.id === a.id); }
  save(); closeSheet(); render(); toast(form.accId ? 'Cuenta actualizada' : `Cuenta "${name}" creada`);
}
function adjustAccount(id) {
  const a = accById(id), cur = accBalanceAt(a, todayISO());
  const real = prompt(`Saldo real que ves hoy en ${a.name}${a.bank ? ' (' + a.bank + ')' : ''}:`, String(cur).replace('.', ',')); if (real === null) return;
  const diff = round2(parseAmount(real) - cur); if (!diff) return toast('Ya está cuadrado');
  a.initialBalance = round2((+a.initialBalance || 0) + diff); save(); closeSheet(); render(); toast(`${a.name}: saldo ajustado en ${diff > 0 ? '+' : ''}${money(diff)}`);
}

/* ---------- Ajustes (cuentas en lugar de saldo único) ---------- */
function settingsSheet() {
  const st = S.settings, lb = st.lastBackup, t = todayISO();
  openSheet(`<div class="sheet-h"><span></span><h3>Ajustes</h3><button data-act="settingsSave">Hecho</button></div>
    <div class="sub" style="margin:0 4px 6px">PERFIL</div>
    <div class="form"><div class="field"><label>Nombre</label><input id="stName" value="${esc(st.name)}" placeholder="Tu nombre"></div>
    <div class="field"><label>Moneda</label><select id="stCur">${['EUR', 'USD', 'GBP', 'CHF', 'MXN'].map(c => `<option ${st.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
    <div class="field"><label>Apariencia</label><select id="stTheme"><option value="auto" ${st.theme === 'auto' ? 'selected' : ''}>Automática</option><option value="light" ${st.theme === 'light' ? 'selected' : ''}>Clara</option><option value="dark" ${st.theme === 'dark' ? 'selected' : ''}>Oscura</option></select></div></div>
    <div class="sub" style="margin:0 4px 6px">CUENTAS Y BANCOS</div>
    <div class="list">${S.accounts.map(a => `<button class="item" data-accedit="${a.id}" style="${a.archived ? 'opacity:.5' : ''}"><i class="dot" style="background:${a.color}"></i><div class="grow"><div class="t">${esc(a.name)}${a.isDefault ? ' <span class="pill">Principal</span>' : ''}${a.archived ? ' <span class="pill">Archivada</span>' : ''}</div><div class="s ell">${esc(a.bank || 'Sin banco')}${a.purpose ? ' · ' + esc(a.purpose) : ''}</div></div><b class="num">${money0(accBalanceAt(a, t))}</b></button>`).join('')}</div>
    <button class="btn ghost" data-act="accNew" style="margin-bottom:18px">${IC.plus}Añadir cuenta</button>
    <div class="sub" style="margin:0 4px 6px">NÓMINA Y RETOS</div>
    <div class="btns" style="margin-bottom:18px"><button class="btn ghost sm" style="width:100%" data-act="paySet">Nómina y día de cobro</button><button class="btn ghost sm" style="width:100%" data-act="antSet">Gastos hormiga</button></div>
    <div class="sub" style="margin:0 4px 6px">CATEGORÍAS</div>
    <div class="list">${S.categories.map(c => `<button class="item" data-catedit="${c.id}"><i class="dot" style="background:${c.color}"></i><div class="grow"><div class="t">${esc(c.name)}</div><div class="s">${c.type === 'gasto' ? 'Gasto' : 'Ingreso'}${c.group ? ' · ' + GROUPS[c.group] : ''}${c.budget ? ' · tope ' + money0(c.budget) : ''}</div></div>${IC.chev}</button>`).join('')}</div>
    <div class="btns" style="margin-bottom:18px"><button class="btn ghost sm" style="width:100%" data-act="catNew">${IC.plus}Nueva categoría</button><button class="btn ghost sm" style="width:100%" data-act="dups">Revisar duplicados</button><button class="btn ghost sm" style="width:100%" data-act="rules">Lo aprendido (${Object.keys(S.rules || {}).length})</button></div>
    <div class="sub" style="margin:0 4px 6px">COPIA DE SEGURIDAD</div>
    <div class="card"><div class="row between"><div><b>Última copia</b><div class="sub">${lb ? fmtDateLong(lb.slice(0, 10)) + ' ' + lb.slice(0, 4) : 'Nunca'}</div></div><span class="pill ${!lb ? 'neg' : (Date.now() - new Date(lb)) / 864e5 > 14 ? 'warn' : 'pos'}">${!lb ? 'Pendiente' : (Date.now() - new Date(lb)) / 864e5 > 14 ? 'Antigua' : 'Al día'}</span></div>
    <p class="sub">${S.tx.length} movimientos · ${S.accounts.length} cuentas · ${S.recurring.length} recibos · ${S.goals.length} objetivos. Guarda la copia en iCloud Drive para protegerte si borras la app o cambias de iPhone.</p>
    <div class="btns"><button class="btn sm" style="width:100%" data-act="backup">Exportar copia</button><label class="btn sm ghost" style="width:100%;position:relative">Restaurar<input type="file" id="restoreIn" accept=".json,application/json" style="position:absolute;inset:0;opacity:0"></label></div></div>
    <div class="sub" style="margin:0 4px 6px">IMPORTAR</div>
    <button class="btn ghost" data-act="import" style="margin-bottom:6px">${IC.dl}Importar extracto bancario</button>
    <p class="sub" style="margin:0 4px 18px">Carga el Excel o CSV de tu banco en la cuenta que elijas. Detecta duplicados y categoriza solo.</p>
    <div class="sub" style="margin:0 4px 6px">DATOS</div>
    <div class="btns" style="margin-bottom:10px"><button class="btn ghost sm" style="width:100%" data-act="demo">Cargar datos de ejemplo</button><button class="btn ghost sm" style="width:100%;color:var(--neg)" data-act="wipe">Borrar todo</button></div>
    <p class="sub" style="text-align:center;margin-top:16px">Caudal 1.3.1 · Tus datos se guardan solo en este dispositivo.</p>`);
  $('#restoreIn').addEventListener('change', e => e.target.files[0] && importBackup(e.target.files[0]));
}

/* ---------- Lo aprendido (reglas de categorización) ---------- */
function rulesSheet() {
  const R = Object.entries(S.rules || {}).map(([k, cat]) => { const [type, ...c] = k.split('|'); return {k, type, concept: c.join('|'), cat}; }).sort((a, b) => a.concept.localeCompare(b.concept));
  openSheet(`<div class="sheet-h"><button data-act="settings" style="color:var(--ink2);font-weight:500">‹ Ajustes</button><h3>Lo aprendido</h3><span style="width:60px"></span></div>
    <p class="sub" style="margin:-4px 4px 12px">Categoría que la app asigna a cada concepto al importar extractos. Si cambias una, puedes aplicarlo también a los movimientos que ya tienes.</p>
    <div class="list">${R.length ? R.map((r, i) => `<div class="item pgroup"><div class="row between"><span class="t ell" style="text-transform:capitalize">${esc(r.concept)}</span><span class="pill">${r.type === 'gasto' ? 'Gasto' : 'Ingreso'} · ${S.tx.filter(x => x.type === r.type && normConcept(x.concept) === r.concept).length} mov.</span></div>
      <div class="row" style="gap:8px"><select class="impcat" data-rule="${esc(r.k)}" style="flex:1">${catsOf(r.type).map(c => `<option value="${c.id}" ${c.id === r.cat ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select><button class="btn sm ghost" data-ruledel="${esc(r.k)}" style="margin-top:8px;color:var(--neg)">Olvidar</button></div></div>`).join('') : '<div class="empty"><b>Aún no hay nada aprendido</b>Se irá llenando cuando importes extractos y elijas categorías.</div>'}</div>`);
}

/* ---------- Cierre de mes ---------- */
function maybeShowClosing() {
  const P = addMonths(curYM(), -1);
  if (!S.settings.onboarded || S.settings.closingSeen === P || txIn(P).length < 5 || !$('#sheetWrap').hidden) return;
  S.settings.closingSeen = P; save(); closingSheet(P);
}
function closingSheet(P) {
  const ms = monthStats(P, false), prev = monthStats(addMonths(P, -1), false), ly = addMonths(P, -12), lys = txIn(ly).length >= 5 ? monthStats(ly, false) : null;
  const hist = historyMonths(P, 3), mName = MONTHS[ymParts(P)[1] - 1];
  const d = (a, b, inv) => { if (!b) return ''; const r = a / b - 1; if (!isFinite(r)) return ''; const good = inv ? r < 0 : r > 0; return `<small class="${Math.abs(r) < .02 ? 'muted' : good ? 'pos' : 'neg'}">${r > 0 ? '▲' : '▼'} ${pct(Math.abs(r))}</small>`; };
  const topCats = ms.cats.slice(0, 3).map(c => { const avg = hist.length ? sum(hist, m => monthStats(m, false).byCat[c.cat]?.total || 0) / hist.length : 0; return {c, avg, r: avg ? c.total / avg - 1 : NaN}; });
  const budgets = catsOf('gasto').filter(c => c.budget), over = budgets.filter(c => (ms.byCat[c.id]?.total || 0) > c.budget);
  const rise = topCats.filter(t => t.r > .15).sort((a, b) => b.r - a.r)[0], fall = ms.cats.map(c => { const avg = hist.length ? sum(hist, m => monthStats(m, false).byCat[c.cat]?.total || 0) / hist.length : 0; return {c, avg, r: avg > 30 ? c.total / avg - 1 : 0}; }).sort((a, b) => a.r - b.r)[0];
  const tip = insights(curYM(), {short: true}).find(t => t.level !== 'gold');
  openSheet(`<div class="closing">
    <div class="cl-head"><div class="kicker">Cierre de mes</div><h3>Tu ${mName} en resumen</h3></div>
    <section class="hero"><div class="lab">Ahorro neto de ${mName}</div><div class="big num ${ms.net < 0 ? 'neg' : ''}">${bigMoney(ms.net)}</div><div class="note">${ms.income ? `Tasa de ahorro del ${pct(ms.rate)}` : 'Sin ingresos registrados'}${prev.count ? ` · ${ms.net >= prev.net ? 'mejor' : 'peor'} que ${MONTHS[ymParts(prev.ym)[1] - 1]} (${money0(prev.net)})` : ''}</div></section>
    <div class="kpis"><div class="kpi"><span>Ingresos</span><b class="num pos">${money0(ms.income)}</b>${d(ms.income, prev.income)}</div><div class="kpi"><span>Gastos</span><b class="num">${money0(ms.expense)}</b>${d(ms.expense, prev.expense, true)}</div>
    ${lys ? `<div class="kpi"><span>Gastos en ${monthShort(ly)}</span><b class="num">${money0(lys.expense)}</b>${d(ms.expense, lys.expense, true)}</div><div class="kpi"><span>Ahorro en ${monthShort(ly)}</span><b class="num">${money0(lys.net)}</b><small class="${ms.net >= lys.net ? 'pos' : 'neg'}">${ms.net >= lys.net ? '+' : ''}${money0(ms.net - lys.net)} este año</small></div>` : ''}</div>
    <div class="card"><h2>Dónde se fue el dinero</h2>${topCats.map(t => `<div class="mini-row"><span class="row" style="gap:7px"><i class="dot" style="background:${catById(t.c.cat).color}"></i>${esc(catById(t.c.cat).name)}</span><span class="num"><b>${money0(t.c.total)}</b> ${isFinite(t.r) ? `<small class="${t.r > .1 ? 'neg' : t.r < -.1 ? 'pos' : 'muted'}">${t.r > 0 ? '+' : ''}${pct(t.r)} vs media</small>` : ''}</span></div>`).join('')}</div>
    <div class="tips">
      ${budgets.length ? `<div class="tip ${over.length ? 'warn' : 'good'}"><div><b>Topes: ${budgets.length - over.length} de ${budgets.length} cumplidos</b><p>${over.length ? 'Te pasaste en ' + over.map(c => `${c.name} (${money0(ms.byCat[c.id].total)} de ${money0(c.budget)})`).join(', ') + '.' : 'Ninguna categoría superó su tope. Buen control.'}</p></div></div>` : ''}
      ${fall && fall.r < -.15 ? `<div class="tip good"><div><b>Lo mejor del mes: ${esc(catById(fall.c.cat).name)}</b><p>Gastaste ${money0(fall.c.total)}, un ${pct(-fall.r)} menos que tu media (${money0(fall.avg)}).</p></div></div>` : ''}
      ${rise ? `<div class="tip warn"><div><b>A vigilar: ${esc(catById(rise.c.cat).name)}</b><p>${money0(rise.c.total)} frente a ${money0(rise.avg)} de media. Mantenido un año serían ${money0((rise.c.total - rise.avg) * 12)} extra.</p></div></div>` : ''}
      ${ms.saveMoves ? `<div class="tip gold"><div><b>Apartaste ${money0(ms.saveMoves)} al ahorro</b><p>Tu ahorro apartado suma ${money0(savingsAt(monthEnd(P)))}.</p></div></div>` : ''}
      ${tip ? `<div class="tip ${tip.level}"><div><b>Para ${MONTHS[ymParts(curYM())[1] - 1]}: ${esc(tip.title)}</b><p>${esc(tip.text)}</p></div></div>` : ''}
    </div>
    <div class="btns" style="margin-top:14px"><button class="btn ghost" data-close>Cerrar</button><button class="btn gold" data-ymonth="${P}">Ver ${mName}</button></div></div>`);
}

/* ---------- Comparación con el mismo mes del año pasado ---------- */
function yoyCard(ym) {
  const L = addMonths(ym, -12); if (txIn(L).length < 5) return '';
  const isCur = ym === curYM(), cut = isCur ? +todayISO().slice(8) : 99;
  const part = m => { const l = txIn(m).filter(x => +x.date.slice(8) <= cut); const by = {}; let inc = 0, exp = 0; for (const x of l) { if (x.type === 'ingreso') inc += x.amount; else if (x.type === 'gasto') { exp += x.amount; by[x.cat] = (by[x.cat] || 0) + x.amount; } } return {inc, exp, net: inc - exp, by}; };
  const a = part(ym), b = part(L);
  const diffs = [...new Set([...Object.keys(a.by), ...Object.keys(b.by)])].map(c => ({c, d: (a.by[c] || 0) - (b.by[c] || 0)})).filter(x => Math.abs(x.d) >= 10).sort((p, q) => Math.abs(q.d) - Math.abs(p.d)).slice(0, 3);
  const r = (x, y) => y ? x / y - 1 : NaN, line = (lab, x, y, inv) => { const k = r(x, y), good = inv ? k < 0 : k > 0; return `<div><span>${lab}</span><b class="num">${money0(x)}</b><small class="num ${!isFinite(k) || Math.abs(k) < .02 ? 'muted' : good ? 'pos' : 'neg'}">${isFinite(k) ? (k > 0 ? '+' : '') + pct(k) : '—'} · ${money0(y)}</small></div>`; };
  return `<div class="card"><div class="row between" style="margin-bottom:10px"><h2 style="margin:0">Frente a ${monthName(L)}</h2>${isCur ? `<span class="sub">hasta el día ${cut}</span>` : ''}</div>
    <div class="tri yoy">${line('Gastos', a.exp, b.exp, true)}${line('Ingresos', a.inc, b.inc)}${line('Ahorro', a.net, b.net)}</div>
    ${diffs.length ? `<div style="margin-top:10px">${diffs.map(x => `<div class="mini-row"><span class="row" style="gap:7px"><i class="dot" style="background:${catById(x.c).color}"></i>${esc(catById(x.c).name)}</span><b class="num ${x.d > 0 ? 'neg' : 'pos'}">${x.d > 0 ? '+' : '−'}${money0(Math.abs(x.d))}</b></div>`).join('')}</div>` : ''}</div>`;
}
function yoyYearCard(y, months) {
  const prevMonths = months.map(m => addMonths(m, -12)).filter(m => txIn(m).length >= 5); if (prevMonths.length < 2) return '';
  const same = months.filter(m => prevMonths.includes(addMonths(m, -12)));
  const cur = same.map(m => monthStats(m, false)), old = same.map(m => monthStats(addMonths(m, -12), false));
  const ce = sum(cur, s => s.expense), oe = sum(old, s => s.expense), cn = sum(cur, s => s.net), on = sum(old, s => s.net), k = oe ? ce / oe - 1 : NaN;
  return `<div class="card"><h2>${y} frente a ${y - 1}</h2><p class="sub" style="margin:-6px 0 10px">Comparando los ${same.length} meses con datos en ambos años.</p>
    <div class="tri yoy"><div><span>Gastos</span><b class="num">${money0(ce)}</b><small class="num ${k > .02 ? 'neg' : k < -.02 ? 'pos' : 'muted'}">${isFinite(k) ? (k > 0 ? '+' : '') + pct(k) : '—'} · ${money0(oe)}</small></div>
    <div><span>Ahorro</span><b class="num">${money0(cn)}</b><small class="num ${cn >= on ? 'pos' : 'neg'}">${cn >= on ? '+' : '−'}${money0(Math.abs(cn - on))}</small></div>
    <div><span>Media/mes</span><b class="num">${money0(ce / same.length)}</b><small class="num muted">${money0(oe / same.length)} en ${y - 1}</small></div></div></div>`;
}

/* ---------- Simulador ¿Y si? ---------- */
function simBase() {
  const H = historyMonths(curYM(), 3); if (!H.length) return null;
  const st = H.map(m => monthStats(m, false)), n = H.length;
  const inc = sum(st, s => s.income) / n, exp = sum(st, s => s.expense) / n;
  const cats = catsOf('gasto').map(c => ({c, avg: sum(st, s => s.byCat[c.id]?.total || 0) / n})).filter(x => x.avg >= 5).sort((a, b) => b.avg - a.avg).slice(0, 9);
  return {n, inc, exp, cats, bank: balanceAt(todayISO()), saved: savingsAt(todayISO())};
}
function planSim() {
  const B = simBase();
  if (!B) return `<div class="card"><div class="empty"><b>Necesito al menos un mes completo</b>El simulador usa tus medias reales de ingresos y gastos. Importa extractos o espera al cierre de este mes.</div></div>`;
  const s = (ui.sim ||= {cats: {}, extra: 0, fixed: 0, subs: {}});
  const subs = subscriptionsAnalysis().items;
  return `<div class="card"><h2>¿Y si…?</h2><p class="sub" style="margin:-6px 0 0">Mueve los controles y mira el efecto en tu ahorro y tus objetivos. Parte de tu media de los últimos ${B.n} mes${B.n > 1 ? 'es' : ''}: ingresos ${money0(B.inc)} y gastos ${money0(B.exp)} al mes.</p></div>
    <div id="simOut">${simResults(B)}</div>
    <div class="sec-title">Ajusta tus gastos<button class="link" data-act="simReset">Restablecer</button></div>
    <div class="card">${B.cats.map(x => { const v = s.cats[x.c.id] || 0; return `<div class="sim-row"><div class="row between"><span class="row" style="gap:7px"><i class="dot" style="background:${x.c.color}"></i>${esc(x.c.name)} <span class="muted num">${money0(x.avg)}/mes</span></span><b class="num" id="simv-${x.c.id}">${simLabel(v, x.avg)}</b></div>
      <input type="range" min="-100" max="50" step="5" value="${v}" data-simcat="${x.c.id}"></div>`; }).join('')}</div>
    <div class="form"><div class="field"><label style="width:auto;flex:1">Ingreso extra al mes</label><input inputmode="decimal" data-simf="extra" value="${s.extra || ''}" placeholder="0 €"></div>
      <div class="field"><label style="width:auto;flex:1">Nuevo gasto fijo al mes</label><input inputmode="decimal" data-simf="fixed" value="${s.fixed || ''}" placeholder="p. ej. coche 300 €"></div></div>
    ${subs.length ? `<div class="sec-title">¿Y si cancelas…?</div><div class="list">${subs.map((i, k) => `<label class="item" style="cursor:pointer"><span class="chk" style="margin:0"><input type="checkbox" data-simsub="${k}" ${s.subs[k] ? 'checked' : ''}><i></i></span><div class="grow"><div class="t ell">${esc(i.concept)}</div><div class="s">${money0(i.annual)} al año</div></div><b class="num">${money(i.monthly)}</b></label>`).join('')}</div>` : ''}`;
}
function simLabel(v, avg) { return v ? `${v > 0 ? '+' : '−'}${Math.abs(v)} % · ${v > 0 ? '+' : '−'}${money0(Math.abs(avg * v / 100))}` : 'Sin cambio'; }
function simResults(B) {
  const s = ui.sim, subs = subscriptionsAnalysis().items;
  const catDelta = sum(B.cats, x => x.avg * (s.cats[x.c.id] || 0) / 100);
  const subSave = sum(subs.filter((_, k) => s.subs[k]), i => i.monthly);
  const newExp = B.exp + catDelta - subSave + (+s.fixed || 0), newInc = B.inc + (+s.extra || 0);
  const cap0 = B.inc - B.exp, cap1 = newInc - newExp, dm = cap1 - cap0;
  const goals = S.goals.map(g => ({g, left: Math.max(0, g.target - goalSaved(g.id))})).filter(x => x.left > 0);
  const share = c => goals.length ? c / goals.length : c;
  const reach = (left, c) => c > 0 ? Math.ceil(left / share(c)) : Infinity;
  const when = m => isFinite(m) ? monthName(addMonths(curYM(), m)) : 'no se alcanza';
  return `<div class="kpis"><div class="kpi"><span>Ahorro mensual</span><b class="num ${cap1 < 0 ? 'neg' : ''}">${money0(cap1)}</b><small class="${dm > 0 ? 'pos' : dm < 0 ? 'neg' : 'muted'}">${dm ? (dm > 0 ? '+' : '−') + money0(Math.abs(dm)) + ' vs ahora' : `ahora ${money0(cap0)}`}</small></div>
    <div class="kpi"><span>Tasa de ahorro</span><b class="num">${newInc ? pct(cap1 / newInc) : '—'}</b><small class="muted">ahora ${B.inc ? pct(cap0 / B.inc) : '—'}</small></div>
    <div class="kpi"><span>En 12 meses</span><b class="num ${cap1 < 0 ? 'neg' : ''}">${money0(cap1 * 12)}</b><small class="${dm > 0 ? 'pos' : dm < 0 ? 'neg' : 'muted'}">${dm ? (dm > 0 ? '+' : '−') + money0(Math.abs(dm * 12)) + ' más que ahora' : 'igual que ahora'}</small></div>
    <div class="kpi"><span>En 5 años</span><b class="num">${money0(cap1 * 60)}</b><small class="muted">${cap1 > 0 ? 'invertido al 4 %: ' + money0(fv(cap1, .04, 5)) : ''}</small></div>
    <div class="kpi"><span>Colchón</span><b class="num">${newExp > 0 ? (B.bank / newExp).toFixed(1).replace('.', ',') : '—'} meses</b><small class="muted">ahora ${B.exp > 0 ? (B.bank / B.exp).toFixed(1).replace('.', ',') : '—'}</small></div>
    <div class="kpi"><span>Gasto mensual</span><b class="num">${money0(newExp)}</b><small class="muted">ahora ${money0(B.exp)}</small></div></div>
    ${goals.length ? `<div class="card"><h2>Tus objetivos</h2>${goals.map(({g, left}) => { const m0 = reach(left, cap0), m1 = reach(left, cap1), gain = isFinite(m0) && isFinite(m1) ? m0 - m1 : null; const late = addMonths(curYM(), isFinite(m1) ? m1 : 999) > ymOf(g.deadline);
      return `<div class="mini-row" style="display:block"><div class="row between"><b>${esc(g.name)}</b><span class="pill ${late ? 'warn' : 'pos'}">${late ? 'Después del plazo' : 'En plazo'}</span></div>
      <div class="sub" style="margin-top:3px">Quedan ${money0(left)} · lo alcanzarías en <b>${when(m1)}</b>${gain ? ` (${gain > 0 ? gain + ' meses antes' : -gain + ' meses después'})` : ''} · plazo ${fmtDate(g.deadline)} ${g.deadline.slice(0, 4)}</div></div>`; }).join('')}
      <p class="sub" style="margin:8px 0 0">${goals.length > 1 ? `Suponiendo que repartes el ahorro a partes iguales entre tus ${goals.length} objetivos.` : 'Suponiendo que destinas todo el ahorro a este objetivo.'}</p></div>` : ''}`;
}

/* ---------- Eventos 1.2 ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-ttx],[data-faccsel],[data-accopen],[data-accedit],[data-accmoves],[data-acctransfer],[data-accdel],[data-acolor],[data-apurpose],[data-facc-filter],[data-ruledel],[data-act="privacy"],[data-act="accNew"],[data-act="accSave"],[data-act="rules"],[data-act="simReset"],[data-act="closing"]');
  if (!el) return; const d = el.dataset;
  if (d.ttx) { readTxInputs(); form.type = d.ttx; if (d.ttx === 'transfer') { form.cat = null; if (!form.accTo || form.accTo === form.acc) form.accTo = activeAccounts().find(a => a.id !== form.acc)?.id || null; } else if (!form.cat || catById(form.cat).type !== d.ttx) form.cat = catsOf(d.ttx)[0]?.id; return renderTxForm(); }
  if (d.faccsel) { const [k, id] = d.faccsel.split('|'); readTxInputs(); form[k] = id; if (form.type === 'transfer' && form.acc === form.accTo) form[k === 'acc' ? 'accTo' : 'acc'] = activeAccounts().find(a => a.id !== id)?.id || null; return renderTxForm(); }
  if (d.accopen) return accSheet(d.accopen);
  if (d.accedit) return accForm(accById(d.accedit));
  if (d.accmoves) { closeSheet(); ui.facc = d.accmoves; ui.fscope = 'all'; return go('moves'); }
  if (d.acctransfer) return txForm(null, {type: 'transfer', acc: d.acctransfer});
  if (d.acolor) { form.accColor = d.acolor; $$('[data-acolor]').forEach(b => b.classList.toggle('on', b === el)); return; }
  if (d.apurpose) { $('#aPurpose').value = d.apurpose; return; }
  if (d.accdel) {
    const a = accById(d.accdel), used = S.tx.some(t => accOf(t) === a.id || t.accTo === a.id);
    if (!used) { if (!confirm(`¿Eliminar la cuenta ${a.name}?`)) return; S.accounts = S.accounts.filter(o => o.id !== a.id); S.recurring.forEach(r => { if (r.acc === a.id) r.acc = defAcc().id; }); }
    else { a.archived = !a.archived; }
    save(); closeSheet(); render(); return toast(!used ? 'Cuenta eliminada' : a.archived ? 'Cuenta archivada: su saldo sigue contando en el total' : 'Cuenta reactivada');
  }
  if (d.faccFilter !== undefined) { ui.facc = d.faccFilter || null; return render(); }
  if (d.ruledel) { delete S.rules[d.ruledel]; save(); return rulesSheet(); }
  const A = {
    privacy: () => { S.settings.privacy = !S.settings.privacy; save(); ui._heroV = undefined; render(); toast(S.settings.privacy ? 'Modo privado: importes ocultos' : 'Importes visibles'); },
    accNew: () => accForm(null), accSave, rules: rulesSheet,
    simReset: () => { ui.sim = null; render(); },
    closing: () => closingSheet(addMonths(curYM(), -1)),
  };
  if (A[d.act]) A[d.act]();
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'impAcc') { IMP.acc = t.value; ui.lastAcc = t.value; return; }
  if (t.dataset.rule) {
    const k = t.dataset.rule, [type, ...c] = k.split('|'), nc = c.join('|'), old = S.rules[k]; S.rules[k] = t.value;
    const L = S.tx.filter(x => x.type === type && normConcept(x.concept) === nc && x.cat !== t.value);
    save();
    if (L.length) toast(`Regla guardada. ¿Aplicar a ${L.length} movimientos ya registrados?`, 'Aplicar', () => { L.forEach(x => x.cat = t.value); save(); render(); toast(`${L.length} movimientos recategorizados`); });
    else toast('Regla guardada');
  }
});
document.addEventListener('input', e => {
  const t = e.target; if (!ui.sim) return;
  if (t.dataset.simcat) { ui.sim.cats[t.dataset.simcat] = +t.value; const B = simBase(), x = B.cats.find(x => x.c.id === t.dataset.simcat); $('#simv-' + t.dataset.simcat).textContent = simLabel(+t.value, x.avg); $('#simOut').innerHTML = simResults(B); }
  else if (t.dataset.simf) { ui.sim[t.dataset.simf] = parseAmount(t.value); $('#simOut').innerHTML = simResults(simBase()); }
});
document.addEventListener('change', e => { const t = e.target; if (t.dataset.simsub !== undefined && ui.sim) { ui.sim.subs[t.dataset.simsub] = t.checked; $('#simOut').innerHTML = simResults(simBase()); } });
/* =========================================================
   Caudal 1.2.1 · Detección automática del banco y la cuenta
   al importar un extracto (IBAN, nombre del banco y formato).
   ========================================================= */
function bankFromEntity(code) {
  const M = {'0049': 'Santander', '0030': 'Santander', '0182': 'BBVA', '2100': 'CaixaBank', '2038': 'CaixaBank', '0081': 'Sabadell', '0128': 'Bankinter',
    '1465': 'ING', '2080': 'ABANCA', '2103': 'Unicaja', '2048': 'Unicaja', '2095': 'Kutxabank', '2085': 'Ibercaja', '3058': 'Cajamar', '0073': 'Openbank',
    '0239': 'EVO Banco', '0019': 'Deutsche Bank', '3025': "Caixa d'Enginyers", '1491': 'Triodos Bank', '0186': 'Mediolanum', '3035': 'Laboral Kutxa',
    '3085': 'Caja Rural de Zamora', '3187': 'Caja Rural del Sur', '3008': 'Caja Rural de Navarra', '3059': 'Caja Rural de Asturias', '3159': 'Caixa Popular',
    '3183': 'Caja de Arquitectos', '2045': 'Caixa Ontinyent', '0487': 'Banco Mare Nostrum', '0061': 'Banca March', '0216': 'Targobank', '0138': 'Bankoa'};
  if (M[code]) return M[code];
  if (/^3\d{3}$/.test(code)) return 'Caja Rural';
  return '';
}
const nb = s => ' ' + String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
const normIban = s => String(s || '').toUpperCase().replace(/[^A-Z0-9*]/g, '');
function detectSource(rows, fileName) {
  const head = rows.slice(0, 40).map(r => r.join(' ')).join(' \n ') + ' ' + fileName;
  const src = {iban: '', entity: '', last4: '', bank: '', sig: ''};
  let m = head.match(/\bES\d{2}[\s-]?(\d{4})[\s-]?(\d{4})[\s-]?(\d{2})[\s-]?(\d{10})\b/i);
  if (m) { src.iban = normIban(m[0]); src.entity = m[1]; src.last4 = m[4].slice(-4); }
  else if ((m = head.match(/\b(\d{4})[\s-](\d{4})[\s-](\d{2})[\s-](\d{10})\b/))) { src.entity = m[1]; src.last4 = m[4].slice(-4); }
  else if ((m = head.match(/\bES\d{2}[\s*xX-]*(\d{4})?[\s*xX-]+(\d{4})\b/i))) { src.entity = m[1] || ''; src.last4 = m[2]; }
  if (src.entity) src.bank = bankFromEntity(src.entity);
  if (!src.bank) { const t = nb(head); src.bank = bankList().find(b => b !== 'Efectivo' && t.includes(nb(b))) || ''; }
  const hi = IMP?.map?.header ?? -1;
  src.sig = hi >= 0 ? rows[hi].map(c => normConcept(String(c))).join('|') : '';
  return src;
}
function matchAccount(src) {
  const A = activeAccounts();
  if (src.last4) {
    const byIban = A.filter(a => { const n = normIban(a.iban); return n && (src.iban ? n === src.iban || n.endsWith(src.last4) : n.endsWith(src.last4)); });
    if (byIban.length === 1) return {acc: byIban[0].id, how: 'IBAN'};
  }
  if (src.sig) { const bySig = A.filter(a => (a.importSigs || []).includes(src.sig) && (!src.bank || !a.bank || nb(a.bank).includes(nb(src.bank)) || nb(src.bank).includes(nb(a.bank)))); if (bySig.length === 1) return {acc: bySig[0].id, how: 'formato'}; }
  if (src.bank) { const k = nb(src.bank); const byBank = A.filter(a => a.bank && (nb(a.bank).includes(k) || k.includes(nb(a.bank)))); if (byBank.length === 1) return {acc: byBank[0].id, how: 'banco'}; }
  return {acc: null, how: ''};
}
function importSourceCard() {
  const s = IMP.src || {}, found = s.bank || s.last4, acc = IMP.acc ? accById(IMP.acc) : null;
  if (!IMP.acc) IMP.acc = ui.lastAcc && S.accounts.some(a => a.id === ui.lastAcc) ? ui.lastAcc : defAcc().id;
  const what = found ? `${esc(s.bank || 'Banco no identificado')}${s.last4 ? ` · cuenta ···${s.last4}` : ''}` : 'No se ha encontrado el banco en el archivo';
  return `<div class="card src-card ${IMP.how ? 'ok' : found ? 'new' : ''}"><div class="sub" style="margin-bottom:4px">Origen del extracto</div><b>${what}</b>
    ${IMP.how ? `<div class="sub" style="margin-top:4px">Asignado a <b>${esc(accById(IMP.acc).name)}</b> (reconocido por ${IMP.how}).</div>` : found ? `<div class="sub" style="margin-top:4px">No coincide con ninguna de tus cuentas.</div>` : ''}
    <div class="form" style="margin:10px 0 0;box-shadow:none;background:var(--card2)"><div class="field"><label>Cuenta</label><select id="impAcc">${accOptions(IMP.acc)}</select></div></div>
    ${!IMP.how && found ? `<button class="btn sm gold" data-act="impNewAcc" style="width:100%;margin-top:10px">${IC.plus}Crear cuenta ${esc(s.bank || '')}${s.last4 ? ' ···' + s.last4 : ''}${isFinite(latestBalance()?.bal) ? ' con saldo ' + money(latestBalance().bal) : ''}</button>` : ''}</div>`;
}
/** Último saldo que trae el extracto (si tiene columna de saldo) */
function latestBalance() {
  const L = (IMP.items || []).filter(i => isFinite(i.bal)); if (!L.length) return null;
  const maxD = L.reduce((a, i) => i.date > a ? i.date : a, '');
  const sameDay = L.filter(i => i.date === maxD);
  const asc = IMP.items.length > 1 && IMP.items.find(i => i.ord === 0)?.date <= IMP.items.find(i => i.ord === IMP.items.length - 1)?.date;
  const pick = sameDay.sort((a, b) => asc ? b.ord - a.ord : a.ord - b.ord)[0];
  return {date: maxD, bal: pick.bal};
}
const nextDay = d => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() + 1); return iso(x); };
function importGo() {
  const sel = IMP.items.filter(i => i.on); if (!sel.length) return toast('No hay movimientos marcados');
  try { localStorage.setItem(KEY + '.before-import', JSON.stringify(S)); } catch (e) {}
  const acc = accById(IMP.acc || defAcc().id), now = Date.now();
  for (const m of sel) {
    S.tx.push({id: uid(), acc: acc.id, type: m.type, cat: m.cat, amount: m.amount, concept: m.concept, date: m.date, note: m.raw ? 'Importado · ' + m.raw.slice(0, 80) : 'Importado', ts: now, imported: true});
    if (m.cat !== PEND) (S.rules ||= {})[m.type + '|' + normConcept(m.concept)] = m.cat;
  }
  // Recordar cómo es este extracto para reconocerlo la próxima vez
  const s = IMP.src || {};
  if (s.iban && !acc.iban) acc.iban = s.iban; else if (s.last4 && !acc.iban) acc.iban = '···' + s.last4;
  if (s.bank && !acc.bank) acc.bank = s.bank;
  if (s.sig) { acc.importSigs = [...new Set([...(acc.importSigs || []), s.sig])].slice(-5); }
  ui.lastAcc = acc.id;
  save(); closeSheet();
  const first = sel.reduce((a, m) => m.date < a ? m.date : a, '9999');
  ui.tab = 'reports'; ui.repMode = 'year'; ui.year = +first.slice(0, 4); render(); $('#view').scrollTop = 0;
  const np = sel.filter(m => m.cat === PEND).length;
  if (np) { ui.tab = 'home'; ui.month = curYM(); render(); setTimeout(pendingSheet, 250); }
  // Comprobar el saldo del extracto contra el de la app
  const lb = latestBalance();
  if (lb && lb.date >= acc.initialDate) {
    const diff = round2(lb.bal - accBalanceAt(acc, lb.date));
    if (Math.abs(diff) >= 0.01) return toast(`${sel.length} importados. El saldo del extracto (${money(lb.bal)}) difiere ${money(diff)} del de ${acc.name}`, 'Cuadrar', () => { acc.initialBalance = round2((+acc.initialBalance || 0) + diff); save(); render(); toast(`${acc.name} cuadrada con el extracto`); });
  }
  toast(`${sel.length} movimientos importados en ${acc.name}${np ? ` · ${np} por categorizar` : ''}`, 'Deshacer', () => { try { S = migrate(JSON.parse(localStorage.getItem(KEY + '.before-import'))); save(); render(); } catch (e) {} });
}
document.addEventListener('click', e => {
  if (!e.target.closest('[data-act="impNewAcc"]')) return;
  const s = IMP.src || {}, lb = latestBalance();
  const a = {id: uid(), name: `${s.bank || 'Cuenta'}${s.last4 ? ' ···' + s.last4 : ''}`, bank: s.bank || '', purpose: '', iban: s.iban || (s.last4 ? '···' + s.last4 : ''), color: accColors()[S.accounts.length % 10],
    initialBalance: lb ? lb.bal : 0, initialDate: lb ? nextDay(lb.date) : todayISO(), importSigs: s.sig ? [s.sig] : []};
  S.accounts.push(a); IMP.acc = a.id; IMP.how = 'cuenta nueva'; save();
  const y = $('#sheet').scrollTop; importPreview(); $('#sheet').scrollTop = y;
  toast(lb ? `Cuenta creada con el saldo del extracto (${money(lb.bal)} a ${fmtDate(lb.date)})` : 'Cuenta creada. Pon su saldo actual desde la tarjeta de la cuenta');
});
/* =========================================================
   Caudal 1.2.2 · Revisión de duplicados y traspasos sin emparejar
   ========================================================= */
function txOrigin(x) { return x.imported ? 'Importado' : x.rec ? 'Recibo automático' : 'Manual'; }
function dupKey(a, b) { return [a, b].sort().join('~'); }
function findSuspects() {
  const ign = new Set(S.settings.dupIgnore || []), out = {dups: [], recs: [], transfers: []};
  const L = S.tx.filter(x => x.type === 'gasto' || x.type === 'ingreso').slice().sort((a, b) => a.date.localeCompare(b.date));
  const day = d => new Date(d + 'T12:00').getTime() / 864e5;
  const used = new Set();
  for (let i = 0; i < L.length; i++) {
    const a = L[i], da = day(a.date);
    for (let j = i + 1; j < L.length; j++) {
      const b = L[j], dd = day(b.date) - da; if (dd > 5) break;
      if (ign.has(dupKey(a.id, b.id)) || used.has(a.id) || used.has(b.id)) continue;
      const bankA = !!(a.imported || a.bk), bankB = !!(b.imported || b.bk);
      // 1) Mismo movimiento registrado dos veces (a mano + extracto, o extracto importado dos veces)
      if (a.type === b.type && accOf(a) === accOf(b) && !(bankA && bankB)) { // dos líneas del propio banco nunca son duplicado entre sí
        const diff = Math.abs(a.amount - b.amount), tol = Math.max(0.02, Math.max(a.amount, b.amount) * 0.02);
        const oa = a.imported ? 'i' : a.rec ? 'r' : 'm', ob = b.imported ? 'i' : b.rec ? 'r' : 'm';
        const mixed = bankA !== bankB && !(oa === 'r' && ob === 'r');
        const sameManual = !mixed && diff < 0.01 && dd === 0 && normConcept(a.concept) === normConcept(b.concept);
        const toks = x => normConcept(x.concept + ' ' + (x.note || '')).split(' ').filter(w => w.length > 3 && !['importado', 'cargo', 'automatico', 'compra', 'recibo'].includes(w));
        const ta = toks(a), tb = toks(b), similar = ta.some(w => tb.some(v => v.includes(w) || w.includes(v))) || (a.cat === b.cat && a.cat !== PEND) || a.cat === PEND || b.cat === PEND;
        if ((mixed && diff <= tol && similar) || sameManual) {
          out.dups.push({a, b, level: mixed ? 'alto' : 'bajo'}); used.add(a.id); used.add(b.id); continue;
        }
        // 2) Recibo automático + cargo real del banco con importe distinto (luz, agua…)
        const r = a.rec && b.imported ? [a, b] : b.rec && a.imported ? [b, a] : null;
        if (r && a.type === 'gasto') {
          const tA = normConcept(r[0].concept).split(' ').filter(w => w.length > 3), tB = normConcept(r[1].concept);
          const ratio = Math.min(a.amount, b.amount) / Math.max(a.amount, b.amount);
          if ((tA.some(w => tB.includes(w)) || r[0].cat === r[1].cat) && ratio > 0.6) { out.recs.push({a: r[0], b: r[1], level: 'alto'}); used.add(a.id); used.add(b.id); continue; }
        }
      }
      // 3) Traspaso entre tus cuentas importado como gasto en una e ingreso en otra
      const xw = x => /transfer|traspaso|ahorro|rubiera/i.test((x.concept || '') + ' ' + (x.note || ''));
      if (a.type !== b.type && accOf(a) !== accOf(b) && Math.abs(a.amount - b.amount) < 0.01 && dd <= 3 && xw(a) && xw(b)) {
        const g = a.type === 'gasto' ? a : b, inc = a.type === 'gasto' ? b : a;
        out.transfers.push({g, inc}); used.add(a.id); used.add(b.id);
      }
    }
  }
  return out;
}
function suspectsCount() { const s = findSuspects(); return s.dups.filter(p => p.level === 'alto').length + s.recs.length + s.transfers.length; }
function dupBanner() {
  const n = suspectsCount(); if (!n) return '';
  return `<button class="pend-banner warnb" data-act="dups"><span class="pb-n num">${n}</span><span class="grow"><b>Posibles duplicados por revisar</b><small>Movimientos que podrían estar contados dos veces. Revísalos para que los números sean fieles.</small></span>${IC.right}</button>`;
}
function dupRow(x, act) {
  const c = x.type === 'transfer' ? null : catById(x.cat);
  return `<div class="dup-row"><div class="grow"><div class="t ell">${esc(x.concept || c?.name || '—')}</div><div style="margin:3px 0 1px"><span class="pill ${x.imported ? '' : x.rec ? 'gold' : 'pos'}">${txOrigin(x)}</span></div><div class="s ell">${fmtDate(x.date)} ${x.date.slice(2, 4)} · ${esc(c?.name || '')}${S.accounts.length > 1 ? ' · ' + esc(accById(accOf(x)).name) : ''}</div>${x.note && x.imported ? `<div class="s ell">${esc(x.note.replace(/^Importado · /, ''))}</div>` : ''}</div>
    <div style="text-align:right"><b class="num ${x.type === 'ingreso' ? 'pos' : ''}">${signed(x.amount, x.type)}</b>${act ? `<button class="link" style="display:block;margin-top:4px;font-size:13px;color:var(--neg)" data-dupdel="${x.id}">Borrar este</button>` : ''}</div></div>`;
}
function dupSheet() {
  const s = findSuspects(), n = s.dups.length + s.recs.length + s.transfers.length;
  if (!n) { openSheet(`<div class="sheet-h"><span style="width:60px"></span><h3>Duplicados</h3><button data-close>Cerrar</button></div><div class="card"><div class="empty"><b>Todo en orden</b>No he encontrado movimientos contados dos veces ni traspasos sin emparejar.</div></div>
    <p class="sub" style="text-align:center">Para una comprobación final, compara el saldo de cada cuenta con el de tu banco (tarjeta de la cuenta → Cuadrar saldo).</p>`); return; }
  ui._dups = s;
  openSheet(`<div class="sheet-h"><span style="width:60px"></span><h3>Revisar duplicados</h3><button data-close>Hecho</button></div>
    <p class="sub" style="margin:-4px 4px 12px">He encontrado ${n} caso${n > 1 ? 's' : ''} que podría${n > 1 ? 'n' : ''} estar inflando tus gastos o ingresos. Decide en cada uno; si dos cargos iguales son reales (dos cafés el mismo día), pulsa "No es duplicado" y no volveré a preguntarte.</p>
    ${s.dups.length ? `<div class="sec-title">Mismo movimiento dos veces<small>${s.dups.length}</small></div>${s.dups.map((p, i) => `<div class="card dup-card"><span class="pill ${p.level === 'alto' ? 'warn' : ''}">Probabilidad ${p.level === 'alto' ? 'alta' : 'baja'}</span>${dupRow(p.a, true)}${dupRow(p.b, true)}
      <button class="btn sm ghost" style="width:100%;margin-top:8px" data-dupok="${p.a.id}~${p.b.id}">No es duplicado, son dos distintos</button></div>`).join('')}` : ''}
    ${s.recs.length ? `<div class="sec-title">Recibo automático + cargo real<small>${s.recs.length}</small></div><p class="sub" style="margin:-4px 4px 10px">El recibo se registró solo con su importe previsto y luego importaste el cargo real del banco. Lo normal es quedarse con el del banco.</p>
      ${s.recs.map(p => `<div class="card dup-card">${dupRow(p.a)}${dupRow(p.b)}<div class="btns" style="margin-top:8px"><button class="btn sm gold" style="width:100%" data-dupkeepreal="${p.a.id}~${p.b.id}">Quedarme con el del banco</button><button class="btn sm ghost" style="width:100%" data-dupok="${p.a.id}~${p.b.id}">Son distintos</button></div></div>`).join('')}` : ''}
    ${s.transfers.length ? `<div class="sec-title">Traspasos entre tus cuentas<small>${s.transfers.length}</small></div><p class="sub" style="margin:-4px 4px 10px">Sale de una cuenta tuya y entra en otra el mismo importe. Si es un traspaso, ahora cuenta como gasto y como ingreso a la vez.</p>
      ${s.transfers.map(p => `<div class="card dup-card">${dupRow(p.g)}${dupRow(p.inc)}<div class="btns" style="margin-top:8px"><button class="btn sm gold" style="width:100%" data-dupxfer="${p.g.id}~${p.inc.id}">Convertir en traspaso</button><button class="btn sm ghost" style="width:100%" data-dupok="${p.g.id}~${p.inc.id}">No es traspaso</button></div></div>`).join('')}` : ''}`);
}
function dupRefresh() { save(); render(); const y = $('#sheet').scrollTop; dupSheet(); $('#sheet').scrollTop = y; }
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act="dups"],[data-dupdel],[data-dupok],[data-dupkeepreal],[data-dupxfer]'); if (!el) return; const d = el.dataset;
  if (d.act === 'dups') return dupSheet();
  if (d.dupdel) {
    const x = S.tx.find(t => t.id === d.dupdel); if (!x) return;
    if (x.rec) { const r = S.recurring.find(r => r.id === x.rec); if (r && !r.skips.includes(ymOf(x.date))) r.skips.push(ymOf(x.date)); }
    S.tx = S.tx.filter(t => t.id !== x.id); dupRefresh();
    return toast('Duplicado eliminado', 'Deshacer', () => { S.tx.push(x); if (x.rec) { const r = S.recurring.find(r => r.id === x.rec); if (r) r.skips = r.skips.filter(m => m !== ymOf(x.date)); } dupRefresh(); });
  }
  if (d.dupok) { const [a, b] = d.dupok.split('~'); (S.settings.dupIgnore ||= []).push(dupKey(a, b)); return dupRefresh(); }
  if (d.dupkeepreal) {
    const [ri, bi] = d.dupkeepreal.split('~'), r = S.tx.find(t => t.id === ri), real = S.tx.find(t => t.id === bi);
    const rec = S.recurring.find(x => x.id === r.rec); if (rec && !rec.skips.includes(ymOf(r.date))) rec.skips.push(ymOf(r.date));
    real.rec = r.rec; real.recKey = r.recKey; if (real.cat === PEND) real.cat = r.cat;
    S.tx = S.tx.filter(t => t.id !== ri); dupRefresh(); return toast('Te quedas con el cargo real del banco');
  }
  if (d.dupxfer) {
    const [gi, ii] = d.dupxfer.split('~'), g = S.tx.find(t => t.id === gi), inc = S.tx.find(t => t.id === ii);
    S.tx = S.tx.filter(t => t.id !== gi && t.id !== ii);
    S.tx.push({id: uid(), type: 'transfer', cat: null, acc: accOf(g), accTo: accOf(inc), amount: g.amount, concept: 'Traspaso', date: g.date, note: g.note || '', ts: Date.now(), imported: g.imported || inc.imported});
    dupRefresh(); return toast(`Traspaso ${accById(accOf(g)).name} → ${accById(accOf(inc)).name}`);
  }
});
/* =========================================================
   Caudal 1.3 · Hasta la nómina, ahorro neto real, gastos hormiga
   y nómina de fin de mes contada en el mes que financia.
   (Solo funciones y listeners: se cargan al final.)
   ========================================================= */

/* ---------- Mes al que cuenta cada movimiento ---------- */
function payShiftCfg() {
  const s = S.settings;
  if (!s.payShift) {
    // Primera vez: activado, desde el día 25, ingresos de 300 € o más de Nómina
    // y de cualquier categoría de ingreso que se repita casi todos los meses.
    const byCat = {};
    for (const x of S.tx) if (x.type === 'ingreso' && x.amount >= 300) (byCat[x.cat] ||= new Set()).add(ymOf(x.date));
    const cats = catsOf('ingreso').filter(c => /n[oó]mina/i.test(c.name) || (byCat[c.id]?.size || 0) >= 4).map(c => c.id);
    s.payShift = {on: true, day: 25, min: 300, cats};
  }
  return s.payShift;
}
function isPayroll(x) { const c = payShiftCfg(); return x.type === 'ingreso' && c.cats.includes(x.cat) && x.amount >= c.min; }
function periodOf(x) {
  if (x.period) return x.period;
  const ym = ymOf(x.date);
  if (S.settings.payShift?.on !== false && isPayroll(x) && +x.date.slice(8) >= payShiftCfg().day) return addMonths(ym, 1);
  return ym;
}

/* ---------- Cuentas de ahorro ---------- */
function isSavingsAcc(a) { return a.savings !== undefined ? !!a.savings : /ahorro|inversi/i.test(a.purpose || ''); }
function savingsAccs() { return S.accounts.filter(isSavingsAcc); }
function spendAccs() { return S.accounts.filter(a => !isSavingsAcc(a)); }

/* ---------- 1 · Hasta la nómina ---------- */
function nextPayday() {
  const pays = S.tx.filter(isPayroll).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  if (S.settings.payDayManual) {
    const t = todayISO(); let ym = curYM(), d = `${ym}-${pad(Math.min(S.settings.payDayManual, daysIn(ym)))}`;
    if (d <= t || pays.some(p => periodOf(p) === addMonths(curYM(), 1))) { ym = addMonths(ym, 1); d = `${ym}-${pad(Math.min(S.settings.payDayManual, daysIn(ym)))}`; }
    return {date: d, est: false};
  }
  if (!pays.length) return null;
  const off = pays.map(p => Math.round((new Date(p.date + 'T12:00') - new Date(periodOf(p) + '-01T12:00')) / 864e5)).sort((a, b) => a - b);
  const med = off[Math.floor(off.length / 2)];
  const paidThis = pays.some(p => periodOf(p) === curYM()), paidNext = pays.some(p => periodOf(p) === addMonths(curYM(), 1));
  let per = paidNext ? addMonths(curYM(), 2) : paidThis ? addMonths(curYM(), 1) : curYM();
  let d = new Date(per + '-01T12:00'); d.setDate(d.getDate() + med);
  let ds = iso(d);
  if (ds < todayISO()) { d = new Date(addMonths(per, 1) + '-01T12:00'); d.setDate(d.getDate() + med); ds = iso(d); }
  const wd = (new Date(ds + 'T12:00').getDay() + 6) % 7; // fin de semana → viernes anterior
  if (wd >= 5) { const x = new Date(ds + 'T12:00'); x.setDate(x.getDate() - (wd - 4)); ds = iso(x); }
  return {date: ds, est: true, amount: pays[0].amount};
}
function untilPayday() {
  const np = nextPayday(); if (!np) return null;
  const t = todayISO(), days = Math.max(1, Math.round((new Date(np.date + 'T12:00') - new Date(t + 'T12:00')) / 864e5));
  const spend = sum(spendAccs(), a => accBalanceAt(a, t));
  const apart = savingsAt(t);
  // recibos que se cobrarán antes de la nómina en tus cuentas de gasto
  let committed = 0;
  for (const ym of [curYM(), addMonths(curYM(), 1)]) for (const p of pendingRecurring(ym)) if (p.date > t && p.date < np.date && p.type === 'gasto' && !isSavingsAcc(accById(p.r.acc || defAcc().id))) committed += p.amount;
  const free = round2(spend - apart - committed);
  const spentToday = sum(S.tx.filter(x => x.date === t && x.type === 'gasto' && !isSavingsAcc(accById(accOf(x)))), x => x.amount);
  // El cupo diario se calcula con lo que tenías al empezar el día (lo gastado hoy ya ha salido del saldo)
  return {np, days, spend: round2(spend), apart, committed: round2(committed), free, perDay: (free + spentToday) / days, spentToday, savBal: sum(savingsAccs(), a => accBalanceAt(a, t))};
}
function paydayCard() {
  const u = untilPayday();
  if (!u) return `<div class="card pay-card"><div class="row between"><h2 style="margin:0">Hasta la nómina</h2></div><p class="sub" style="margin:8px 0 10px">Indica el día en que sueles cobrar para calcular cuánto puedes gastar cada día.</p><button class="btn sm ghost" data-act="paySet" style="width:100%">Configurar día de cobro</button></div>`;
  const neg = u.free < 0, ok = !neg && u.spentToday <= u.perDay;
  return `<div class="card pay-card ${neg ? 'bad' : ''}"><div class="row between"><h2 style="margin:0">Hasta la nómina</h2><button class="pill" data-act="paySet">${fmtDate(u.np.date)} · ${u.days} día${u.days > 1 ? 's' : ''}</button></div>
    <div class="row" style="align-items:flex-end;gap:14px;margin:12px 0 6px"><div><div class="sub">${neg ? 'Te faltan' : 'Puedes gastar'}</div><div class="forecast-num num ${neg ? 'neg' : ''}">${money(Math.abs(neg ? u.free : u.perDay))}${neg ? '' : '<span class="sub" style="font-size:15px"> /día</span>'}</div></div>
    <div class="grow"></div><div style="text-align:right"><div class="sub">Hoy llevas</div><b class="num ${ok ? 'pos' : 'warn'}" style="font-size:18px">${money(u.spentToday)}</b></div></div>
    ${!neg ? `<div class="bar" style="height:8px"><i class="${u.spentToday > u.perDay ? 'warn' : 'pos'}" style="width:${clamp(u.perDay ? u.spentToday / u.perDay : 1, 0, 1) * 100}%"></i></div>` : ''}
    <p class="sub" style="margin:8px 0 0;line-height:1.45">${neg ? `Para llegar a la nómina sin números rojos tendrías que sacar ${money0(-u.free)} del ahorro (tienes ${money0(u.savBal)}). Recorta lo posible estos ${u.days} días.` : `${money0(u.free)} libres ahora en tus cuentas de gasto${u.committed ? ` tras ${money0(u.committed)} de recibos pendientes` : ''}${u.apart ? ` y ${money0(u.apart)} apartados` : ''}. ${u.spentToday > u.perDay ? 'Hoy vas por encima: mañana te tocará algo menos.' : 'Si sigues así, llegas sin tocar el ahorro.'}`}</p></div>`;
}

/* ---------- 2 · Ahorro neto real ---------- */
function savingsFlow(ym) {
  const ids = new Set(savingsAccs().map(a => a.id)); let inn = 0, out = 0, spent = 0, interest = 0;
  for (const x of S.tx) {
    if (ymOf(x.date) !== ym) continue;
    if (x.type === 'transfer') { const f = ids.has(accOf(x)), t = ids.has(x.accTo); if (t && !f) inn += x.amount; else if (f && !t) out += x.amount; }
    else if (ids.has(accOf(x))) { if (x.type === 'ingreso') interest += x.amount; else spent += x.amount; }
  }
  return {inn: round2(inn), out: round2(out), spent: round2(spent), interest: round2(interest), net: round2(inn + interest - out - spent)};
}
function savingsCard(full) {
  if (!savingsAccs().length) return full ? `<div class="card"><h2>Ahorro neto real</h2><p class="sub">Marca tu cuenta de ahorro (Ajustes → Cuentas → "Es cuenta de ahorro") para ver cuánto ahorras de verdad cada mes.</p></div>` : '';
  const ym = curYM(), f = savingsFlow(ym), months = rangeMonths(12).filter(m => m >= firstDataYM()), flows = months.map(m => ({m, ...savingsFlow(m)}));
  const y = curYM().slice(0, 4), ytd = sum(flows.filter(x => x.m.startsWith(y)), x => x.net);
  const max = Math.max(1, ...flows.map(x => Math.abs(x.net)));
  const bars = flows.map(x => `<div class="sb"><div class="sb-col"><i class="${x.net < 0 ? 'neg' : ''}" style="height:${Math.abs(x.net) / max * 100}%;${x.net < 0 ? 'top:50%' : 'bottom:50%'}"></i></div><span>${MONTHS_S[ymParts(x.m)[1] - 1][0]}</span></div>`).join('');
  const back = f.out + f.spent;
  return `<div class="card"><div class="row between"><h2 style="margin:0">Ahorro neto real</h2><span class="pill ${f.net < 0 ? 'neg' : 'pos'}">${monthShort(ym)}: ${f.net >= 0 ? '+' : '−'}${money0(Math.abs(f.net))}</span></div>
    <div class="tri" style="margin-top:12px"><div><span>Metido</span><b class="num pos">${money0(f.inn + f.interest)}</b></div><div><span>Sacado / gastado</span><b class="num ${back ? 'neg' : ''}">${money0(back)}</b></div><div><span>En ${y}</span><b class="num ${ytd < 0 ? 'neg' : ''}">${money0(ytd)}</b></div></div>
    <div class="sbars">${bars}</div>
    <p class="sub" style="margin:8px 0 0;line-height:1.45">${back > 0 ? `Este mes has metido ${money0(f.inn)} pero ${f.out ? `has sacado ${money0(f.out)}` : ''}${f.out && f.spent ? ' y ' : ''}${f.spent ? `has pagado ${money0(f.spent)} con la tarjeta de la cuenta de ahorro` : ''}. Lo que de verdad se queda es ${money0(f.net)}.` : f.inn ? 'Este mes no has tocado el ahorro. Así sí.' : 'Este mes aún no has metido nada en el ahorro.'}${full ? ' Cuenta como ahorro: traspasos a tus cuentas de ahorro + intereses − lo que sacas − lo que gastas desde ellas.' : ''}</p></div>`;
}

/* ---------- 4 · Reto gastos hormiga ---------- */
function antCfg() { return Object.assign({limit: 5, goal: 20}, S.settings.ant || {}); }
function weekStart(d) { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() - weekday(d)); return iso(x); }
function antWeek(ws) {
  const c = antCfg(), we = iso(new Date(new Date(ws + 'T12:00').getTime() + 6 * 864e5));
  const L = S.tx.filter(x => x.type === 'gasto' && !x.rec && x.amount < c.limit && x.date >= ws && x.date <= we);
  return {ws, we, n: L.length, total: round2(sum(L, x => x.amount))};
}
function antCard() {
  const c = antCfg(), ws = weekStart(todayISO()), w = antWeek(ws);
  const prev = []; for (let i = 1; i <= 8; i++) { const d = new Date(ws + 'T12:00'); d.setDate(d.getDate() - 7 * i); prev.push(antWeek(iso(d))); }
  const withData = prev.filter(p => p.ws >= firstDataYM() + '-01'), avg = withData.length ? sum(withData, p => p.total) / withData.length : w.total;
  let streak = 0; for (const p of withData) { if (p.total <= c.goal) streak++; else break; }
  const r = w.total / c.goal, left = c.goal - w.total, daysLeft = 7 - weekday(todayISO());
  return `<div class="card ant"><div class="row between"><h2 style="margin:0">Reto gastos hormiga</h2><button class="pill" data-act="antSet">&lt; ${money0(c.limit)} · máx. ${money0(c.goal)}/sem</button></div>
    <div class="row" style="align-items:flex-end;margin:12px 0 6px"><div><div class="sub">Esta semana</div><div class="forecast-num num ${r > 1 ? 'neg' : ''}">${money(w.total)}<span class="sub" style="font-size:15px"> / ${money0(c.goal)}</span></div></div><div class="grow"></div>
    <div style="text-align:right"><div class="sub">${w.n} compras</div><b class="${left >= 0 ? 'pos' : 'neg'}">${left >= 0 ? `Te quedan ${money(left)}` : `Te pasas ${money(-left)}`}</b></div></div>
    <div class="bar" style="height:8px"><i class="${r > 1 ? 'neg' : r > .8 ? 'warn' : 'gold'}" style="width:${clamp(r, 0, 1) * 100}%"></i></div>
    <p class="sub" style="margin:8px 0 0;line-height:1.45">${streak ? `${streak} semana${streak > 1 ? 's' : ''} seguida${streak > 1 ? 's' : ''} cumpliendo el reto. ` : ''}Tu media es ${money0(avg)}/semana: ${money0(avg * 52)} al año en compras de menos de ${money0(c.limit)}.${left > 0 && daysLeft > 0 ? ` Margen: ${money(left / daysLeft)}/día hasta el domingo.` : ''}</p></div>`;
}

/* ---------- Ajustes rápidos ---------- */
function paySetSheet() {
  const c = payShiftCfg(), np = nextPayday();
  openSheet(`<div class="sheet-h"><button data-close style="color:var(--ink2);font-weight:500">Cancelar</button><h3>Nómina</h3><button data-act="paySave">Guardar</button></div>
    <div class="sub" style="margin:0 4px 6px">DÍA DE COBRO</div>
    <div class="form"><div class="field"><label style="width:auto;flex:1">Día fijo de cobro</label><input id="pDay" type="number" min="1" max="31" inputmode="numeric" placeholder="Automático" value="${S.settings.payDayManual || ''}" style="max-width:110px"></div></div>
    <p class="sub" style="margin:-6px 4px 16px">Déjalo vacío para que la app lo deduzca de tus nóminas${np ? ` (próxima estimada: ${fmtDateLong(np.date)})` : ''}. Si cae en fin de semana, se adelanta al viernes.</p>
    <div class="sub" style="margin:0 4px 6px">NÓMINA COBRADA A FINAL DE MES</div>
    <div class="form"><div class="field"><label style="width:auto;flex:1">Contarla en el mes siguiente</label><label class="switch"><input type="checkbox" id="pOn" ${c.on ? 'checked' : ''}><i></i></label></div>
      <div class="field"><label style="width:auto;flex:1">Si llega a partir del día</label><input id="pFrom" type="number" min="15" max="31" inputmode="numeric" value="${c.day}" style="max-width:90px"></div>
      <div class="field"><label style="width:auto;flex:1">Y es de al menos</label><input id="pMin" inputmode="decimal" value="${c.min}" style="max-width:110px"></div></div>
    <div class="sub" style="margin:0 4px 8px">Categorías que cuentan como nómina</div>
    <div class="list">${catsOf('ingreso').map(k => `<label class="item" style="cursor:pointer"><span class="chk" style="margin:0"><input type="checkbox" data-pcat="${k.id}" ${c.cats.includes(k.id) ? 'checked' : ''}><i></i></span><div class="grow"><div class="t">${esc(k.name)}</div></div></label>`).join('')}</div>
    <p class="sub" style="margin:0 4px">Así, si cobras el 30 de septiembre y el 1 de noviembre, octubre tiene una nómina y no dos (y septiembre no se queda sin ella). La fecha real del movimiento y los saldos no cambian. Un movimiento concreto también se puede mover de mes desde su ficha.</p>`);
}
function antSetSheet() {
  const c = antCfg();
  openSheet(`<div class="sheet-h"><button data-close style="color:var(--ink2);font-weight:500">Cancelar</button><h3>Gastos hormiga</h3><button data-act="antSave">Guardar</button></div>
    <div class="form"><div class="field"><label style="width:auto;flex:1">Cuenta como hormiga si es menor de</label><input id="aLim" inputmode="decimal" value="${c.limit}" style="max-width:90px"></div>
    <div class="field"><label style="width:auto;flex:1">Máximo por semana</label><input id="aGoal" inputmode="decimal" value="${c.goal}" style="max-width:90px"></div></div>
    <p class="sub" style="margin:-6px 4px">La semana va de lunes a domingo. No cuentan los recibos.</p>`);
}

/* ---------- Ficha del movimiento: elegir el mes en que cuenta ---------- */
function periodField() {
  if (form.type === 'transfer') return '';
  const base = ymOf(form.date), auto = periodOf({...form, period: undefined, amount: +form.amount || 0});
  const opts = [['', `Automático (${monthName(auto)})`], [addMonths(base, -1), monthName(addMonths(base, -1))], [base, monthName(base)], [addMonths(base, 1), monthName(addMonths(base, 1))]];
  return `<div class="field"><label>Cuenta en</label><select id="fPeriod">${opts.map(([v, l]) => `<option value="${v}" ${(form.period || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
}

/* ---------- Eventos 1.3 ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act="paySet"],[data-act="paySave"],[data-act="antSet"],[data-act="antSave"]'); if (!el) return;
  const a = el.dataset.act;
  if (a === 'paySet') return paySetSheet();
  if (a === 'antSet') return antSetSheet();
  if (a === 'paySave') {
    const c = payShiftCfg(), d = +$('#pDay').value;
    S.settings.payDayManual = d >= 1 && d <= 31 ? d : null;
    c.on = $('#pOn').checked; c.day = clamp(+$('#pFrom').value || 25, 15, 31); c.min = parseAmount($('#pMin').value) || 0;
    c.cats = $$('[data-pcat]').filter(i => i.checked).map(i => i.dataset.pcat);
    save(); closeSheet(); render(); return toast('Nómina configurada');
  }
  if (a === 'antSave') { S.settings.ant = {limit: parseAmount($('#aLim').value) || 5, goal: parseAmount($('#aGoal').value) || 20}; save(); closeSheet(); render(); }
});
