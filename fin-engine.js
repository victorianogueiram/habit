/* Finanças — leitores de extrato/fatura, leitura de prints e motor de regras (vem do Fintrack). */
/* Fintrack — leitores de extrato/fatura (Itaú). Funciona no navegador e no Node (testes). */
(function (root) {
  'use strict';

  const brNum = (s) => {
    if (s == null) return NaN;
    if (typeof s === 'number') return s;
    const t = String(s).replace(/R\$/g, '').replace(/\s/g, '').replace(/\./g, '').replace(',', '.');
    return parseFloat(t);
  };
  const iso = (d, m, y) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const cleanName = (s) => s.replace(/\s+/g, ' ').trim();

  /* ---------- Categoria do cartão Itaú -> categoria Fintrack ---------- */
  const CARD_CAT = {
    'transporte': 'Transporte', 'supermercado': 'Alimentação', 'restaurante': 'Alimentação',
    'serviços': 'Assinaturas', 'saúde': 'Saúde', 'lazer': 'Lazer', 'casa': 'Moradia',
    'vestuário': 'Vestuário', 'educação': 'Educação', 'viagem': 'Lazer', 'eletronicos': 'Compras',
    'outros': null
  };

  /* ---------- PDF de fatura do cartão Itaú ----------
     Entrada: lista de páginas, cada uma com items {str,x,y}. (gerado por pdf.js)
     Saída: {lancamentos[], parcelasFuturas[], resumo{}} */
  function groupLines(items, pageWidth) {
    // acha as âncoras de coluna pela posição X das datas "DD/MM"
    const dateX = items.filter(i => /^\d{2}\/\d{2}$/.test(i.str.trim())).map(i => Math.round(i.x));
    const uniq = [...new Set(dateX)].sort((a, b) => a - b);
    const left = uniq.length ? uniq[0] : 0;
    const rightC = uniq.find(x => x - left > 120);
    const splitX = rightC != null ? rightC - 6 : Infinity;
    const cols = { L: [], R: [] };
    items.forEach(it => { if (it.str.trim()) (it.x >= splitX ? cols.R : cols.L).push(it); });
    const out = [];
    ['L', 'R'].forEach(c => {
      const rows = [];
      cols[c].sort((a, b) => b.y - a.y || a.x - b.x).forEach(it => {
        const r = rows.find(r => Math.abs(r.y - it.y) < 2.5);
        if (r) r.items.push(it); else rows.push({ y: it.y, items: [it] });
      });
      rows.sort((a, b) => b.y - a.y).forEach(r => {
        r.items.sort((a, b) => a.x - b.x);
        let txt = '', prevEnd = null;
        r.items.forEach(i => {
          const gap = prevEnd == null ? 0 : i.x - prevEnd;
          if (prevEnd != null && gap > 1.2) txt += ' ';
          txt += i.str.trim(); prevEnd = i.x + (i.w || 0);
        });
        out.push({ col: c, y: r.y, text: cleanName(txt), cells: r.items });
      });
    });
    return out;
  }

  function parseItauCardPages(pages) {
    const lines = [];
    pages.forEach((p, pi) => groupLines(p.items, p.width).forEach(l => lines.push({ ...l, page: pi })));
    const full = lines.map(l => l.text).join('\n');

    const resumo = {};
    const m = (re) => { const r = full.match(re); return r ? r[1] : null; };
    resumo.total = brNum(m(/Total desta fatura\s+([\d.]+,\d{2})/));
    resumo.vencimento = m(/Vencimento:\s*(\d{2}\/\d{2}\/\d{4})/);
    resumo.fechamento = m(/Postagem:\s*(\d{2}\/\d{2}\/\d{4})/);
    resumo.proxFechamento = m(/pr[óo]x\.? Fechamento:\s*(\d{2}\/\d{2}\/\d{4})/i);
    resumo.limite = brNum(m(/Limite total de cr[ée]dito\s+([\d.]+,\d{2})/));
    resumo.limiteDisponivel = brNum(m(/Limite dispon[ií]vel\s+([\d.]+,\d{2})/));
    resumo.faturaAnterior = brNum(m(/Total da fatura anterior\s+([\d.]+,\d{2})/));
    const pag = full.match(/Pagamento efetuado em (\d{2}\/\d{2}\/\d{4})\s+-?([\d.]+,\d{2})/);
    if (pag) { resumo.pagamentoData = pag[1]; resumo.pagamentoValor = brNum(pag[2]); }

    // ano de referência: vencimento (fatura que vence em out/2026 tem compras de ago-out/2026)
    const refYear = resumo.vencimento ? +resumo.vencimento.slice(6) : new Date().getFullYear();
    const refMonth = resumo.vencimento ? +resumo.vencimento.slice(3, 5) : 12;
    const yearFor = (mm) => (mm > refMonth ? refYear - 1 : refYear);

    const lancamentos = [], parcelasFuturas = [];
    let section = null; // 'compras' | 'inter' | 'prodserv' | 'futuras' | 'pagamentos' | null
    const reItem = /^(\d{2})\/(\d{2})\s+(.+?)\s+(-?[\d.]+,\d{2})$/;
    const reItemInter = /^(\d{2})\/(\d{2})\s+(.+?)\s+(-?[\d.]+,\d{2})$/;
    const reInst = /\s(\d{2})\/(\d{2})$/;

    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].text;
      if (/^Pagamentos efetuados/i.test(t)) { section = 'pagamentos'; continue; }
      if (/^Lançamentos: compras e saques/i.test(t)) { section = 'compras'; continue; }
      if (/^Lançamentos internacionais/i.test(t)) { section = 'inter'; continue; }
      if (/^Lançamentos: produtos e serviços/i.test(t)) { section = 'prodserv'; continue; }
      if (/^Compras parceladas - próximas faturas/i.test(t)) { section = 'futuras'; continue; }
      if (/^(Limites de cr[ée]dito|Encargos cobrados)/i.test(t)) { section = null; continue; }
      if (/^(Total dos pagamentos|Lançamentos no cartão|Total transações inter|Total dos lançamentos|Próxima fatura|Demais faturas|Total para próximas)/i.test(t)) continue;
      if (section === 'pagamentos') continue;

      if (section === 'compras' || section === 'prodserv') {
        const mm = t.match(reItem);
        if (!mm || /^(DATA)/.test(t)) continue;
        const dia = +mm[1], mes = +mm[2];
        let nome = mm[3], valor = brNum(mm[4]);
        // linha seguinte: "categoria CIDADE"
        let cat = null;
        const next = lines[i + 1];
        if (next && next.col === lines[i].col && !/^\d{2}\/\d{2}\s/.test(next.text) && !/\d,\d{2}$/.test(next.text)) {
          cat = next.text.split(' ')[0].toLowerCase();
        } else if (next && next.col === lines[i].col && /^[a-zçãéíóúâêô]+\s/.test(next.text) && !/^\d{2}\/\d{2}\s/.test(next.text)) {
          cat = next.text.split(' ')[0].toLowerCase();
        }
        let parcela = null;
        const pi = nome.match(reInst);
        if (pi && +pi[2] > 1 && +pi[1] <= +pi[2]) { parcela = { n: +pi[1], de: +pi[2] }; nome = nome.replace(reInst, ''); }
        if (section === 'prodserv') cat = 'tarifa';
        lancamentos.push({
          data: iso(dia, mes, yearFor(mes)), nome: cleanName(nome), valor: -valor,
          cartaoCat: cat, categoriaSugerida: CARD_CAT[cat] || null, parcela, origem: 'cartao'
        });
      } else if (section === 'inter') {
        // "07/09 ANTHROPIC* CLAUDE SUBAN   116,91" + linha "110,00 BRL 21,57"
        const mm = t.match(/^(\d{2})\/(\d{2})\s+(.+?)\s+([\d.]+,\d{2})$/);
        if (mm && !/^DATA/.test(t)) {
          lancamentos.push({
            data: iso(+mm[1], +mm[2], yearFor(+mm[2])), nome: cleanName(mm[3]), valor: -brNum(mm[4]),
            cartaoCat: 'internacional', categoriaSugerida: null, parcela: null, origem: 'cartao', internacional: true
          });
        } else if (/^Repasse de IOF em R\$\s+([\d.]+,\d{2})/.test(t)) {
          const v = brNum(t.match(/([\d.]+,\d{2})$/)[1]);
          lancamentos.push({
            data: iso(+resumo.fechamento.slice(0, 2), +resumo.fechamento.slice(3, 5), +resumo.fechamento.slice(6)),
            nome: 'IOF compra internacional', valor: -v, cartaoCat: 'tarifa', categoriaSugerida: null, parcela: null, origem: 'cartao'
          });
        }
      } else if (section === 'futuras') {
        const mm = t.match(reItem);
        if (!mm || /^DATA/.test(t)) continue;
        const pi = mm[3].match(reInst);
        if (!pi) continue;
        parcelasFuturas.push({
          dataCompra: iso(+mm[1], +mm[2], yearFor(+mm[2])), nome: cleanName(mm[3].replace(reInst, '')),
          n: +pi[1], de: +pi[2], valor: brNum(mm[4])
        });
      }
    }
    // "Demais faturas" / "Próxima fatura"
    resumo.proximaFatura = brNum((full.match(/Próxima fatura\s+([\d.]+,\d{2})/) || [])[1]);
    resumo.demaisFaturas = brNum((full.match(/Demais faturas\s+([\d.]+,\d{2})/) || [])[1]);
    resumo.somaLancamentos = Math.round(lancamentos.reduce((s, l) => s - l.valor, 0) * 100) / 100;
    return { lancamentos, parcelasFuturas, resumo };
  }

  /* ---------- Extrato conta corrente Itaú (.xls via SheetJS) ---------- */
  function parseItauXLS(rows, today) {
    // extrato de conta: cabeçalho "data | lançamento | ... | valor | saldos" em qualquer coluna
    const out = []; let saldoInicial = null; const cell = (x) => (x == null ? '' : x);
    const hi = rows.findIndex(r => (r || []).some(x => /^data$/i.test(String(cell(x)).trim())) && (r || []).some(x => /^(lan[cç]amento|hist)/i.test(String(cell(x)).trim())));
    if (hi < 0) return { transacoes: [], saldoInicial: null, erro: 'cabeçalho não encontrado' };
    const H = rows[hi].map(x => String(cell(x)).trim().toLowerCase());
    const iD = H.indexOf('data'), iN = H.findIndex(h => /^(lan[cç]amento|hist)/.test(h)), iV = H.findIndex(h => /^valor/.test(h)), iS = H.findIndex(h => /saldo/.test(h));
    const toISO = (x) => {
      if (x instanceof Date) return x.toISOString().slice(0, 10);
      if (typeof x === 'number') return new Date(Math.round((x - 25569) * 864e5)).toISOString().slice(0, 10);
      const m = String(x).match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? m[3] + '-' + m[2] + '-' + m[1] : null;
    };
    const hoje = (today || new Date()).toISOString().slice(0, 10);
    for (let i = hi + 1; i < rows.length; i++) {
      const r = rows[i]; if (!r) continue; const data = toISO(r[iD]); if (!data) continue;
      const nome = String(cell(r[iN])).trim();
      if (/^SALDO ANTERIOR/i.test(nome)) { saldoInicial = brNum(r[iS >= 0 ? iS : iV]); continue; }
      if (/^SALDO/i.test(nome)) continue;
      if (data > hoje) continue; // sem lançamentos futuros
      const valor = typeof r[iV] === 'number' ? r[iV] : brNum(r[iV]); if (isNaN(valor)) continue;
      out.push({
        data, nome: cleanName(nome.replace(/\s*\d{2}\/\d{2}$/, '')),
        valor, origem: 'conta', transferenciaFatura: /FATURA PAGA|PAGTO.*FATURA|PAGAMENTO.*CART/i.test(nome)
      });
    }
    return { transacoes: out, saldoInicial };
  }

  /* ---------- fatura aberta do Itaú (xlsx novo: "Fatura Aberta - Mês/Ano") ---------- */
  function parseItauFaturaXLS(rows) {
    const cell = (x) => (x == null ? '' : x);
    const hi = rows.findIndex(r => (r || []).some(x => /^lan[cç]amento$/i.test(String(cell(x)).trim())) && (r || []).some(x => /^data$/i.test(String(cell(x)).trim())));
    if (hi < 0) return null;
    const H = rows[hi].map(x => String(cell(x)).trim().toLowerCase());
    const titulo = rows.slice(0, hi).some(r => (r || []).some(x => /fatura/i.test(String(cell(x)))));
    if (H.some(h => /saldo/.test(h)) || !(H.some(h => /parcela/.test(h)) || titulo)) return null; // extrato de conta não é fatura
    const iD = H.indexOf('data'), iN = H.findIndex(h => /^lan[cç]amento$/.test(h)), iP = H.findIndex(h => /parcela/.test(h)), iV = H.findIndex(h => /^valor/.test(h));
    const toISO = (x) => {
      if (x instanceof Date) return x.toISOString().slice(0, 10);
      if (typeof x === 'number') return new Date(Math.round((x - 25569) * 864e5)).toISOString().slice(0, 10);
      const m = String(x).match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? m[3] + '-' + m[2] + '-' + m[1] : null;
    };
    const lancamentos = [];
    for (let i = hi + 1; i < rows.length; i++) {
      const r = rows[i] || []; const data = toISO(r[iD]); if (!data) { if (lancamentos.length) break; continue; }
      const valor = typeof r[iV] === 'number' ? r[iV] : brNum(r[iV]); if (isNaN(valor)) continue;
      const nome = cleanName(String(cell(r[iN]))); const pm = String(cell(r[iP])).match(/(\d+)\s*de\s*(\d+)/i);
      lancamentos.push({ data, nome, valor: -valor, origem: 'cartao', parcela: pm ? { n: +pm[1], de: +pm[2] } : null, transferenciaFatura: /pagamento com saldo|pagamento (efetuado|de fatura|fatura)|pgto fatura/i.test(nome) });
    }
    let total = null, venc = null;
    rows.slice(0, hi).forEach((r, i, a) => { (r || []).forEach((x, j) => { if (/valor \(parcial\)|valor da fatura|total da fatura/i.test(String(cell(x)))) { const nx = (a[i + 1] || [])[j]; if (typeof nx === 'number') total = nx; } if (/^vencimento$/i.test(String(cell(x)).trim())) { const d = toISO((a[i + 1] || [])[j]); if (d) venc = d; } }); });
    let meta = null;
    if (venc) { const f = new Date(venc + 'T12:00:00'); f.setDate(f.getDate() - 7); meta = { vencimento: venc.slice(8) + '/' + venc.slice(5, 7) + '/' + venc.slice(0, 4), vencimentoISO: venc, fechamentoISO: f.toISOString().slice(0, 10), total: total != null ? total : r2s(lancamentos), limite: null }; }
    return { lancamentos, meta };
  }
  const r2s = (L) => Math.round(-L.reduce((s, l) => s + l.valor, 0) * 100) / 100;

  /* ---------- OFX e CSV genéricos ---------- */
  function parseOFX(text) {
    const out = [];
    const blocks = text.split(/<STMTTRN>/i).slice(1);
    blocks.forEach(b => {
      const g = (tag) => { const m = b.match(new RegExp('<' + tag + '>([^<\\r\\n]+)', 'i')); return m ? m[1].trim() : ''; };
      const dt = g('DTPOSTED'); const amt = parseFloat(g('TRNAMT').replace(',', '.'));
      if (!dt || isNaN(amt)) return;
      out.push({ data: iso(+dt.slice(6, 8), +dt.slice(4, 6), +dt.slice(0, 4)), nome: cleanName(g('MEMO') || g('NAME')), valor: amt, origem: 'conta',
        transferenciaFatura: /FATURA PAGA|PAGTO.*FATURA/i.test(g('MEMO')) });
    });
    return out;
  }
  function parseCSV(text, hint) {
    hint = hint || {}; text = text.replace(/^﻿/, '');
    const lines = text.split(/\r?\n/).filter(l => l.trim()); if (!lines.length) return [];
    const sample = lines.slice(0, 30), cnt = (c) => sample.reduce((s, l) => s + (l.split(c).length - 1), 0);
    const sep = cnt(';') > 0 ? ';' : cnt('\t') > 0 ? '\t' : ',';
    const split = (l) => { const r = []; let c = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { r.push(c.trim()); c = ''; } else c += ch; } r.push(c.trim()); return r; };
    const DATE = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/, PARC = /^(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})$/i, MONEY = /^[-−–]?\s*(?:R\$)?\s*[-−–]?\s*(\d{1,3}(?:\.\d{3})*|\d+),\d{2}$/;
    const rows = lines.map(split);
    const hdr = rows.find(c => !c.some(x => DATE.test(x)) && c.some(x => /valor/i.test(x)));
    const lower = hdr ? hdr.map(h => h.toLowerCase()) : [];
    const iV0 = lower.findIndex(h => /valor/.test(h) && !/us\$|d[oó]lar/.test(h)), iN0 = lower.findIndex(h => /(estabelec|descri|lan[cç]amento|hist|local|compra)/.test(h));
    const card = !!hint.card || lower.some(h => /portador|parcela|cart[aã]o/.test(h));
    const now = hint.today ? new Date(hint.today) : new Date(), ty = now.getFullYear(), tm = now.getMonth() + 1;
    const out = [];
    rows.forEach(c => {
      const iD = c.findIndex(x => DATE.test(x)); if (iD < 0) return;
      const dm = c[iD].match(DATE); let y = dm[3] ? +dm[3] : (+dm[2] > tm ? ty - 1 : ty); if (y < 100) y += 2000;
      let iV = -1; if (iV0 >= 0 && MONEY.test(c[iV0] || '')) iV = iV0; else for (let i = c.length - 1; i > iD; i--) if (MONEY.test(c[i])) { iV = i; break; }
      if (iV < 0) return; const v = brNum(c[iV].replace(/[−–]/g, '-')); if (isNaN(v)) return;
      let parcela = null, iP = -1; c.forEach((x, i) => { if (i !== iD && i !== iV && !parcela) { const m = x.match(PARC); if (m && +m[2] >= 2 && +m[1] <= +m[2]) { parcela = { n: +m[1], de: +m[2] }; iP = i; } } });
      let nome = iN0 >= 0 && c[iN0] && iN0 !== iD && iN0 !== iV ? c[iN0] : c.map((x, i) => ({ x, i })).filter(o => o.i !== iD && o.i !== iV && o.i !== iP && (o.x.match(/[A-Za-zÀ-ú]/g) || []).length >= 3).sort((a, b) => b.x.length - a.x.length).map(o => o.x)[0] || '';
      nome = cleanName(nome);
      if (!parcela) { const m = nome.match(/\s(\d{1,2})\/(\d{1,2})$/); if (m && +m[2] >= 2 && +m[1] <= +m[2]) { parcela = { n: +m[1], de: +m[2] }; nome = nome.replace(/\s\d{1,2}\/\d{1,2}$/, ''); } }
      out.push({ data: iso(+dm[1], +dm[2], y), nome, valor: v, parcela, origem: card ? 'cartao' : 'conta', transferenciaFatura: card && /pagamento (efetuado|de fatura|fatura|recebido)|pgto fatura|fatura paga/i.test(nome) });
    });
    if (card && out.length) { const pos = out.filter(o => o.valor > 0).length; if (pos >= out.length / 2) out.forEach(o => { o.valor = -o.valor; }); }
    return out;
  }

  const api = { brNum, parseItauCardPages, parseItauXLS, parseItauFaturaXLS, parseOFX, parseCSV, CARD_CAT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.FTParsers = api;
})(typeof window !== 'undefined' ? window : globalThis);
/* Leitura de prints (OCR) -> lançamentos candidatos */
(function (root) {
  const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const NOISE = /compartilhe|opini|extrato esta|atendendo|expectativa|limite foi|linha do tempo|recentes|futuros|ver mais|filtrar|buscar|entradas e saidas|seu limite|exibir|detalhes/;
  const VAL = /(?:^|[^\d])([-−–—]\s*)?R\s?[\$S5]\s*(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})\s*$/i;
  function iso(y, m, d) { return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'); }
  function parseDateHeader(line, todayISO) {
    const n = norm(line); const ty = +todayISO.slice(0, 4), tm = +todayISO.slice(5, 7);
    let m = n.match(/(\d{1,2})\s*de\s*([a-z]+)(?:\s*de\s*(\d{4}))?/);
    if (m) {
      const mi = MESES.findIndex((x) => x.slice(0, 3) === m[2].slice(0, 3));
      if (mi >= 0) { const mo = mi + 1; const y = m[3] ? +m[3] : (mo > tm ? ty - 1 : ty); return iso(y, mo, +m[1]); }
    }
    m = n.match(/^\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*$/);
    if (m && +m[1] <= 31 && +m[2] <= 12) { let y = m[3] ? +m[3] : (+m[2] > tm ? ty - 1 : ty); if (y < 100) y += 2000; return iso(y, +m[2], +m[1]); }
    if (/^\s*hoje\s*$/.test(n)) return todayISO;
    if (/^\s*ontem\s*$/.test(n)) { const d = new Date(todayISO + 'T12:00:00'); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10); }
    return null;
  }
  function cleanName(s) {
    let t = String(s || '').replace(/[|\\_]+/g, ' ').replace(/\s+/g, ' ').trim();
    t = t.replace(/[\s?>›»<:;.,]+$/, '').trim();
    let w = t.split(' ');
    while (w.length > 1 && (w[0].length <= 2 || (w[0].length <= 4 && /[^A-Za-zÀ-ú]/.test(w[0])))) w.shift();
    return w.join(' ').replace(/^[^A-Za-zÀ-ú0-9]+/, '').trim();
  }
  const letters = (s) => (String(s).match(/[A-Za-zÀ-ú]/g) || []).length;
  function detectTipo(text) {
    const n = norm(text);
    if (/linha do tempo do cart|cartao virtual|cartao fisico/.test(n)) return 'cartao';
    if (/recentes|futuros|entradas e saidas|pix recebido|pix qr|salario|pagamento de fatura/.test(n)) return 'cc';
    return null;
  }
  function parsePrint(text, todayISO, tipoForcado) {
    const tipo = tipoForcado || detectTipo(text);
    const out = []; let data = null, buf = [];
    String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((line) => {
      const dd = parseDateHeader(line.replace(/^(hoje|ontem)\s*,?\s*/i, '') || line, todayISO) || parseDateHeader(line, todayISO);
      const isHdr = dd && letters(line.replace(/\d+|de|hoje|ontem|janeiro|fevereiro|março|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro/gi, '')) <= 8 && !VAL.test(line);
      if (isHdr) { data = dd; buf = []; return; }
      if (NOISE.test(norm(line))) { return; }
      const m = line.match(VAL);
      if (m) {
        const valor = parseFloat(m[2].replace(/\./g, '').replace(',', '.')); if (!(valor > 0) || !data) { buf = []; return; }
        const pre = line.slice(0, m.index + (m[0].length - m[0].replace(/^[^\d-−–—R]*/i, '').length));
        const parts = buf.slice(-2); if (letters(pre) >= 3) parts.push(pre);
        let label = '', name = '';
        if (parts.length >= 2) { label = parts[parts.length - 2]; name = parts[parts.length - 1]; } else if (parts.length === 1) { name = parts[0]; }
        const all = norm(label + ' ' + name);
        const fatura = /fatura\s*paga|faturapaga|pagamento de fatura|pgto fatura/.test(all);
        let nm = cleanName(name); if (!letters(nm)) nm = cleanName(label);
        if (fatura && !/fatura/i.test(nm)) nm = 'Pagamento de fatura';
        if (fatura && /faturapaga/i.test(nm.replace(/\s/g, ''))) nm = 'Pagamento de fatura';
        const neg = !!m[1];
        const invest = /aplica|resgate|cofrinho|cdb|poupan|investiment/.test(all);
        const hintCartao = /cartao (virtual|fisico)/.test(all);
        const conta = tipo === 'cartao' || (!tipo && hintCartao) ? 'cartao' : 'cc';
        const receita = conta === 'cc' && !neg && !fatura && !invest;
        const transfer = fatura || invest;
        out.push({ data, nome: nm || 'Lançamento', valorAbs: valor, neg, conta, receita, transfer, fatura, label: cleanName(label), incluir: !(fatura && conta === 'cartao') });
        buf = []; return;
      }
      if (letters(line) >= 3) { buf.push(line); if (buf.length > 3) buf.shift(); }
    });
    return { tipo, itens: out };
  }
  root.OCRP = { parsePrint, detectTipo, parseDateHeader, cleanName };
  if (typeof module !== 'undefined') module.exports = root.OCRP;
})(typeof window !== 'undefined' ? window : globalThis);
/* Fintrack — motor de regras e cálculos (sem DOM). */
(function (root) {
  'use strict';

  const DEFAULT_CATS = [
    ['Alimentação', '#e8833a'], ['Transporte', '#3b82c4'], ['Assinaturas', '#8b5cf6'], ['Saúde', '#d9485f'],
    ['Lazer', '#e0a21b'], ['Moradia', '#2f9e8f'], ['Educação', '#4f6bd8'], ['Vestuário', '#c2569c'],
    ['PIX', '#64748b'], ['Receita', '#2e9e5b'], ['Coleção', '#b07a3a'], ['Pet', '#7a9e2e'], ['Telefone', '#3aa3b0'],
    ['Feira', '#6fa03c'], ['MEI', '#9a6bd1'], ['Empréstimo', '#a14a4a'], ['Compras', '#d9778a'],
    ['Impostos', '#7a6fd0'], ['Viagens', '#2aa6b8'], ['Investimentos', '#3f8f5a'], ['Cartão de Crédito', '#7b6df0'], ['Transferência', '#a8a8b3'], ['A conferir', '#b3a6ab'], ['Outros', '#9a9aa5']
  ].map(([name, color], i) => ({ id: 'c' + i, name, color }));

  const GUESS = [
    [/UBER|99\b|99\*|TAXI|CABIFY/i, 'Transporte'], [/IFOOD|IFD\*|RESTAURANTE|LANCH|CAFE|PADARIA|CONFEITARIA|SUPERMERC|ZAFFARI|BOURBON|MERCADO|FEIRA/i, 'Alimentação'],
    [/NETFLIX|SPOTIFY|DEEZER|YOUTUBE|APPLE\.COM|MUBI|DISNEY|AMAZON PRIME|CLAUDE|ANTHROPIC|HBO|GOOGLE/i, 'Assinaturas'],
    [/PANVEL|FARMAC|DROGA|ZENKLUB|CLINICA|HOSPITAL|UNIMED|DENTIST/i, 'Saúde'], [/PETLOVE|PETZ|COBASI|VETERIN/i, 'Pet'],
    [/SHEIN|RENNER|C&A|ZARA|VESTU/i, 'Vestuário'], [/SYMPLA|CINEMA|INGRESSO|MUSEU|BRINQUEDO/i, 'Lazer'],
    [/CLARO|VIVO|TIM\b|OI\b/i, 'Telefone'], [/ALUGUEL|CONDOM|LUZ|CEEE|RGE|CORSAN|NET\b|ENERGIA/i, 'Moradia'], [/FATURA PAGA/i, 'Cartão de Crédito'], [/PIX|TED\b|DOC\b|TRANSF/i, 'PIX'], [/BOLETO/i, 'Outros']
  ];

  const r2 = (n) => Math.round(n * 100) / 100;
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const ym = (d) => d.slice(0, 7);
  const addMonths = (ymStr, k) => { const [y, m] = ymStr.split('-').map(Number); const d = new Date(y, m - 1 + k, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  const monthLabel = (ymStr) => { const [y, m] = ymStr.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); };

  function newState() {
    return {
      v: 2, cats: JSON.parse(JSON.stringify(DEFAULT_CATS)), rules: {}, tx: [], budget: {}, metas: [], decisoes: [],
      faturas: [], assinaturas: [], contas: [], contasMes: {}, settings: { renda: 0, limitePct: 90, saldoConta: null, saldoData: null, reservaAlvo: 0, reservaAtual: 0, reservaMeses: 6, tema: 'auto' }, dismissed: {}
    };
  }

  /* chave de aprendizado de um estabelecimento */
  function ruleKey(nome) {
    const toks = String(nome).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
    if (!toks.length) return '';
    let k = toks[0];
    if (k.length <= 3 && !/^(99|UBER)$/.test(k) && toks[1]) k += ' ' + toks[1];
    return k;
  }
  function guessCat(S, nome, cartaoCatSugerida) {
    const k = ruleKey(nome);
    if (S.rules[k]) return S.rules[k];
    for (const [re, c] of GUESS) if (re.test(nome)) return c;
    return cartaoCatSugerida || null;
  }

  /* importa linhas de extrato/fatura: mescla com lançamentos manuais e evita duplicidade */
  function importLines(S, lines, source, meta) {
    const res = { novos: 0, duplicados: 0, mesclados: 0, perguntar: [], ids: [], snaps: [], fat: null };
    lines.forEach(l0 => {
      const l = Object.assign({}, l0);
      if (meta && meta.fechamentoISO && l.parcela && l.parcela.n > 1) { l.dataCompra = l.data; l.data = meta.fechamentoISO; }
      const conta = l.origem === 'cartao' ? 'cartao' : 'cc';
      // duplicado exato (mesma data, valor e nome, já veio de arquivo)
      const dup = S.tx.find(t => t.origem !== 'manual' && t.conta === conta && (t.data === l.data || t.dataCompra === l.data) && Math.abs(t.valor - l.valor) < 0.005 && t.nomeOrig === l.nome && !t._m);
      if (dup && S._seen && S._seen.has(dup.id)) { /* linha idêntica legítima no mesmo arquivo */ }
      else if (dup) { res.duplicados++; return; }
      // manual correspondente (mesmo valor, data até 4 dias de distância)
      const man = S.tx.find(t => t.origem === 'manual' && !t.casado && Math.abs(t.valor - l.valor) < 0.005 &&
        Math.abs((new Date(t.data) - new Date(l.data)) / 864e5) <= 4 && (t.conta === conta || !t.conta));
      if (man) {
        res.snaps.push(JSON.parse(JSON.stringify(man))); man.casado = true; man.origem = source; man.data = l.data; man.nomeOrig = l.nome; man.conta = conta;
        man.parcela = l.parcela || man.parcela; res.mesclados++; markSeen(S, man.id); return;
      }
      const invest = !!l.investimento || /APLICA[CÇ]|RES\.? ?APLIC|RESGATE|CDB|POUPAN|COFRINHO/i.test(l.nome);
      const faturaPaga = !!l.transferenciaFatura || /FATURA PAGA|PAGAMENTO (DE )?FATURA|PGTO FATURA|PAGTO.*FATURA|PAGAMENTO COM SALDO/i.test(l.nome);
      const transfer = faturaPaga || invest;
      const k0 = ruleKey(l.nome);
      let cat = transfer ? (invest && !faturaPaga ? 'Transferência' : 'Cartão de Crédito') : S.rules[k0] || (l.valor > 0 && conta === 'cc' ? 'Receita' : guessCat(S, l.nome, l.categoriaSugerida));
      const t = { id: uid(), data: l.data, nome: l.nome, nomeOrig: l.nome, valor: l.valor, conta, cat, origem: source, parcela: l.parcela || null, transfer, internacional: !!l.internacional, dataCompra: l.dataCompra || null, fat: meta && meta.fechamentoISO ? meta.fechamentoISO.slice(0, 7) : null };
      S.tx.push(t); markSeen(S, t.id); res.novos++; res.ids.push(t.id);
      if (!cat) res.perguntar.push(t.id);
    });
    S._seen = null;
    if (meta) { const ant = S.faturas.find(f => f.vencimento === meta.vencimento); res.fat = { venc: meta.vencimento, ant: ant ? JSON.parse(JSON.stringify(ant)) : null }; S.faturas = S.faturas.filter(f => f.vencimento !== meta.vencimento).concat([ant && ant.paga ? { ...meta, paga: true } : meta]); }
    return res;
  }
  function markSeen(S, id) { (S._seen = S._seen || new Set()).add(id); }

  function addManual(S, { data, nome, valor, cat, conta, receita }) {
    const t = { id: uid(), data, nome, nomeOrig: nome, valor: receita ? Math.abs(valor) : -Math.abs(valor), conta: receita ? 'cc' : conta || 'cartao', cat: receita ? 'Receita' : cat || guessCat(S, nome) || 'Outros', origem: 'manual', parcela: null, transfer: false };
    S.tx.push(t); return t;
  }
  function learn(S, tx, cat) {
    tx.cat = cat; const k = ruleKey(tx.nomeOrig || tx.nome); if (k) S.rules[k] = cat;
    S.tx.forEach(o => { if ((!o.cat || o.cat === 'A conferir') && ruleKey(o.nomeOrig || o.nome) === k) o.cat = cat; });
  }

  /* ---------- agregações ---------- */
  const isExpense = (t) => !t.transfer && t.cat !== 'Receita' && !(t.valor > 0 && t.conta === 'cc');
  const isIncome = (t) => !t.transfer && (t.cat === 'Receita' || (t.valor > 0 && t.conta === 'cc'));
  function monthStats(S, month) {
    const tx = S.tx.filter(t => ym(t.data) === month);
    const gasto = r2(-tx.filter(isExpense).reduce((s, t) => s + t.valor, 0));
    const receita = r2(tx.filter(isIncome).reduce((s, t) => s + t.valor, 0));
    const porCat = {};
    tx.filter(isExpense).forEach(t => { const c = t.cat || 'Sem categoria'; porCat[c] = r2((porCat[c] || 0) - t.valor); });
    return { gasto, receita, porCat, n: tx.length };
  }
  function monthsWithData(S) { return [...new Set(S.tx.map(t => ym(t.data)))].sort(); }

  /* ---------- parcelamentos ---------- */
  function parcelamentos(S, today) {
    const series = {};
    S.tx.filter(t => t.parcela && t.conta === 'cartao').forEach(t => {
      const k = String(t.nomeOrig || t.nome).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) + '|' + t.parcela.de + '|' + r2(Math.abs(t.valor)).toFixed(0); // nomes de faturas diferentes variam no final
      const cur = series[k];
      if (!cur || t.parcela.n > cur.n) series[k] = { key: k, manual: false, nome: t.nome, n: t.parcela.n, de: t.parcela.de, valor: Math.abs(t.valor), proximo: addMonths(t.fat || ym(t.data), 1), cat: t.cat };
    });
    const ov = S.parcOv || {};
    const list = Object.values(series).map(s => { const o = ov[s.key]; return o ? (o.del ? null : { ...s, ...o }) : s; }).filter(Boolean);
    (S.parcManual || []).forEach(m => list.push({ key: m.id, manual: true, nome: m.nome, n: m.n, de: m.de, valor: m.valor, proximo: m.proximo, cat: 'Outros' }));
    return list.map(s => {
      const restantes = Math.max(0, s.de - s.n);
      const meses = []; for (let i = 0; i < restantes; i++) meses.push(addMonths(s.proximo, i));
      return { ...s, restantes, restanteTotal: r2(restantes * s.valor), meses };
    }).filter(s => s.restantes > 0).sort((a, b) => a.meses[0] < b.meses[0] ? -1 : 1);
  }
  function compromissosPorMes(P, from, count) {
    const out = {}; for (let i = 0; i < count; i++) out[addMonths(from, i)] = 0;
    P.forEach(p => p.meses.forEach(m => { if (m in out) out[m] = r2(out[m] + p.valor); }));
    return out;
  }

  /* ---------- despesas / contas do mês (manuais) ---------- */
  // cada conta vale a partir do mês em que foi criada; o valor pode ser diferente em cada mês (S.contasMes[mês][id])
  function contasDoMes(S, month) {
    const rows = []; let total = 0, pago = 0, pendente = 0;
    (S.contas || []).forEach(c => {
      if (c.desde && c.desde > month) return;
      const o = ((S.contasMes || {})[month] || {})[c.id] || {};
      const valor = o.valor != null ? +o.valor : +c.valor || 0, ok = !!o.pago;
      rows.push({ ...c, valor, pago: ok });
      if (c.saida === 'outra') return; // benefício/auxílio: não sai do seu bolso
      total += valor; if (ok) pago += valor;
      pendente += valor; // conta sempre pesa no orçamento; o "pago" é só controle
    });
    return { rows, total: r2(total), pago: r2(pago), falta: r2(total - pago), pendente: r2(pendente) };
  }

  /* ---------- assinaturas (manuais) ---------- */
  // pendente = assinaturas do mês que ainda não aparecem nos lançamentos (evita contar duas vezes)
  function assinaturasMes(S, month) {
    const list = S.assinaturas || []; let total = 0, pendente = 0;
    list.forEach(a => {
      total += +a.valor || 0;
      const k = ruleKey(a.nome);
      const jaTem = S.tx.some(t => ym(t.data) === month && t.valor < 0 && ruleKey(t.nomeOrig || t.nome) === k);
      if (!jaTem) pendente += +a.valor || 0;
    });
    return { total: r2(total), pendente: r2(pendente) };
  }

  /* ---------- recorrentes ---------- */
  function recorrentes(S) {
    const meses = monthsWithData(S);
    if (meses.length < 3) return { pronto: false, faltam: 3 - meses.length, itens: [] };
    const g = {};
    S.tx.filter(t => isExpense(t) && t.valor < 0 && !t.parcela).forEach(t => {
      const k = ruleKey(t.nomeOrig || t.nome) + '|' + (t.cat || '');
      (g[k] = g[k] || { nome: t.nome, cat: t.cat, itens: [] }).itens.push(t);
    });
    const itens = [];
    Object.values(g).forEach(x => {
      const porMes = {}; x.itens.forEach(t => { (porMes[ym(t.data)] = porMes[ym(t.data)] || []).push(Math.abs(t.valor)); });
      const ms = Object.keys(porMes).sort(); if (ms.length < 3) return;
      const vals = ms.map(m => porMes[m].reduce((a, b) => a + b, 0) / (porMes[m].length));
      if (porMes[ms[0]].length > 1 && ms.every(m => porMes[m].length > 2)) return; // muito frequente (ex.: transporte) não é recorrente fixo
      const med = [...vals].sort((a, b) => a - b)[Math.floor(vals.length / 2)];
      if (!vals.every(v => Math.abs(v - med) / med <= 0.25)) return;
      itens.push({ nome: x.nome, cat: x.cat, mensal: r2(med), anual: r2(med * 12), meses: ms.length });
    });
    return { pronto: true, itens: itens.sort((a, b) => b.anual - a.anual) };
  }

  /* ---------- plano / livre ---------- */
  function planoMes(S) {
    const lim = Object.values(S.budget).reduce((s, v) => s + (+v || 0), 0);
    const teto = S.settings.renda ? r2(S.settings.renda * S.settings.limitePct / 100) : 0;
    return { teto, somaLimites: r2(lim), plano: lim > 0 ? r2(lim) : teto };
  }
  function visaoMes(S, today) {
    const month = ym(today); const st = monthStats({ ...S, tx: S.tx.filter(t => t.conta !== 'cartao') }, month); const P = parcelamentos(S, today); // orçamento: só conta corrente
    const pl = planoMes(S);
    // parcelas que ainda vão cair neste mês (série cuja última cobrança foi antes do mês)
    const pend = r2(P.filter(p => p.meses[0] === month).reduce((s, p) => s + p.valor, 0));
    const ass = assinaturasMes(S, month);
    const cts = contasDoMes(S, month);
    const posso = pl.plano ? r2(pl.plano - st.gasto) : null;
    return { month, ...st, plano: pl, parcelasPendentes: 0, assPend: 0, assTotal: ass.total, contasPend: 0, posso };
  }

  /* sugestão de limites após >=2 meses completos: média por categoria */
  function sugerirLimites(S, today) {
    const ms = monthsWithData(S).filter(m => m < ym(today));
    if (ms.length < 2) return null;
    const soma = {}; ms.forEach(m => { const st = monthStats(S, m); Object.entries(st.porCat).forEach(([c, v]) => soma[c] = (soma[c] || 0) + v); });
    const out = {}; Object.entries(soma).forEach(([c, v]) => { if (c !== 'Sem categoria') out[c] = Math.ceil(v / ms.length / 10) * 10; });
    return out;
  }

  /* ---------- Decidir ---------- */
  const JUROS_AM = 0.0599;
  function pmt(pv, i, n) { return i === 0 ? pv / n : pv * i / (1 - Math.pow(1 + i, -n)); }
  function decidir(S, today, { necessidade, preco, forma, parcelas, juros }) {
    const v = visaoMes(S, today); const renda = S.settings.renda; const teto = renda * S.settings.limitePct / 100;
    if (!renda) return { veredito: 'sem-renda', titulo: 'Informe sua renda', texto: 'Preciso da sua renda mensal (em Mais > Ajustes) para avaliar se cabe.' };
    const P = parcelamentos(S, today);
    const base = v.gasto + v.parcelasPendentes + v.assPend + v.contasPend;
    const opcoes = [];
    opcoes.push({ forma: 'avista', n: 1, mensal: preco, total: preco });
    for (const n of [2, 3, 4, 5, 6, 8, 10, 12]) opcoes.push({ forma: 'parcelado', n, mensal: r2(preco / n), total: preco, semJuros: true });
    let escolha;
    if (forma === 'avista') escolha = opcoes[0];
    else if (forma === 'parcelado') {
      const n = Math.max(2, +parcelas || 2);
      if (juros === 'nao') escolha = { forma: 'parcelado', n, mensal: r2(preco / n), total: preco };
      else { const m = pmt(preco, JUROS_AM, n); escolha = { forma: 'parcelado', n, mensal: r2(m), total: r2(m * n), estimado: juros === 'nao-sei', comJuros: true }; }
    } else { // sistema decide: menor impacto no mês que ainda caiba, preferindo menos parcelas
      escolha = opcoes.find(o => (base + o.mensal) <= teto) || opcoes[opcoes.length - 1];
    }
    const projetado = base + escolha.mensal;
    const ratio = teto ? projetado / teto : 9;
    // impacto nos meses seguintes
    const comp = compromissosPorMes(P, addMonths(v.month, 1), 3);
    const sobra = r2(teto - projetado);
    let veredito, titulo, texto, passaRegra = false;
    if (ratio <= 0.85) { veredito = 'pode'; titulo = 'Pode ir'; texto = 'Cabe no mês com folga.'; }
    else if (ratio <= 1) { veredito = 'cabe'; titulo = 'Cabe, mas'; texto = 'Cabe dentro do limite, mas deixa pouca folga no mês.'; }
    else if (renda && projetado <= renda) { veredito = 'cabe'; titulo = 'Cabe, mas'; texto = 'Passa da regra que você definiu para o mês.'; passaRegra = true; }
    else { veredito = 'nao'; titulo = 'Melhor não agora'; texto = 'Passa da sua renda do mês.'; }
    if (necessidade === 'impulso') { texto = 'Compra por impulso: espere até amanhã antes de decidir. ' + texto; if (veredito === 'pode') { titulo = 'Espere até amanhã'; veredito = 'espere'; } }
    else if (necessidade === 'quero' && veredito === 'pode') { texto = 'Não é urgente, mas cabe. ' + texto; }
    if (necessidade === 'preciso' && veredito === 'nao') texto += ' Como é necessário, vale parcelar em mais vezes ou esperar a próxima fatura.';
    const alternativa = (veredito === 'nao' || veredito === 'cabe') && forma !== 'avista' ? null : null;
    return { veredito, titulo, texto, passaRegra, renda, limitePct: S.settings.limitePct, pctHoje: r2(base / renda * 100), pctCom: r2(projetado / renda * 100), escolha, projetado: r2(projetado), teto: r2(teto), sobra, ratio, base: r2(base), proximos: comp, usouJurosEstimado: !!escolha.estimado || !!escolha.comJuros, alternativa };
  }

  /* ---------- reserva e metas ---------- */
  function reserva(S, today) {
    const ms = monthsWithData(S).filter(m => m < ym(today)); const usar = ms.length ? ms : monthsWithData(S);
    const media = usar.length ? usar.reduce((s, m) => s + monthStats(S, m).gasto, 0) / usar.length : 0;
    const alvo = r2(media * S.settings.reservaMeses);
    return { mediaMensal: r2(media), alvo, meses: S.settings.reservaMeses, base: usar.length };
  }
  function metaMensal(meta, today) {
    const falta = Math.max(0, meta.alvo - (meta.atual || 0));
    const [y, m] = meta.data.split('-').map(Number); const t = new Date(today);
    const n = Math.max(1, (y - t.getFullYear()) * 12 + (m - 1 - t.getMonth()) + 1);
    return { falta: r2(falta), meses: n, mensal: r2(falta / n) };
  }

  /* status da meta: compara o guardado com onde deveria estar hoje, em linha reta entre o início e o prazo */
  function metaStatus(m, todayISO) {
    const atual = +m.atual || 0;
    if (atual >= m.alvo) return { key: 'done', label: 'Atingida', esperado: m.alvo };
    const [y, mo] = m.data.split('-').map(Number); const fim = new Date(y, mo, 0, 23, 59);
    const t = new Date(todayISO + 'T12:00:00'); const ini = new Date((m.inicio || todayISO) + 'T12:00:00');
    if (t > fim) return { key: 'bad', label: 'Prazo vencido', esperado: m.alvo };
    const total = Math.max(1, fim - ini), dec = Math.min(1, Math.max(0, (t - ini) / total));
    const a0 = m.atual0 != null ? +m.atual0 : atual;
    const esperado = r2(a0 + (m.alvo - a0) * dec);
    const falta = esperado - atual;
    if (falta <= m.alvo * 0.01) return { key: 'ok', label: 'No ritmo', esperado };
    if (atual >= a0 + (esperado - a0) * 0.75) return { key: 'warn', label: 'Quase no ritmo', esperado, falta: r2(falta) };
    return { key: 'bad', label: 'Atrasada', esperado, falta: r2(falta) };
  }

  /* ---------- atenção / indo bem ---------- */
  function alertas(S, today) {
    const v = visaoMes(S, today); const out = { atencao: [], bem: [] };
    const sem = S.tx.filter(t => !t.cat || t.cat === 'A conferir').length; if (sem) out.atencao.push({ tipo: 'sem-cat', texto: sem + (sem === 1 ? ' lançamento para conferir' : ' lançamentos para conferir'), acao: 'categorizar' });
    if (v.plano.plano) {
      if (v.gasto > v.plano.plano) out.atencao.push({ tipo: 'estouro', texto: 'Você passou do plano do mês em R$ ' + r2(v.gasto - v.plano.plano).toFixed(2).replace('.', ',') });
      else if (v.gasto > v.plano.plano * 0.85) out.atencao.push({ tipo: 'perto', texto: 'Você já usou mais de 85% do plano do mês' });
      else if (v.gasto > 0) out.bem.push({ texto: 'Gastos dentro do plano até agora' });
    }
    Object.entries(S.budget).forEach(([c, lim]) => { const g = v.porCat[c] || 0; if (lim > 0 && g > lim) out.atencao.push({ tipo: 'cat', texto: c + ' passou do limite (' + g.toFixed(0) + ' de ' + lim + ')' }); });
    S.decisoes.filter(d => d.seguir && d.status === 'pendente' && d.seguir <= today).forEach(d => out.atencao.push({ tipo: 'decisao', texto: 'Ontem você ficou em dúvida sobre: ' + d.item, id: d.id }));
    const f = S.faturas.filter(x => !x.paga).sort((a, b) => a.vencimento < b.vencimento ? 1 : -1)[0];
    if (f) { const dias = Math.round((new Date(f.vencimentoISO) - new Date(today)) / 864e5); if (dias >= 0 && dias <= 5) out.atencao.push({ tipo: 'fatura', texto: 'Fatura de R$ ' + f.total.toFixed(2).replace('.', ',') + ' vence em ' + dias + ' dia(s)' }); }
    return out;
  }

  const api = { DEFAULT_CATS, newState, ruleKey, guessCat, importLines, addManual, learn, monthStats, assinaturasMes, contasDoMes, monthsWithData, parcelamentos, compromissosPorMes, recorrentes, planoMes, visaoMes, sugerirLimites, decidir, reserva, metaMensal, metaStatus, alertas, isExpense, isIncome, addMonths, monthLabel, ym, r2, uid };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.FTEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
