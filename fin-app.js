/* Finanças (do Fintrack v2) — roda dentro do painel da vida. Tudo declarado no topo (evita erros de inicialização). */
(function () {
  'use strict';
  const E = window.FTEngine, P = window.FTParsers;
  let CTX = null, ROOT = null, loaded = false, loadedAt = 0;
  const LS = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }, del: (k) => { try { localStorage.removeItem(k); } catch (e) {} } };

  /* ---------- estado global ---------- */
  let S = E.newState();
  let nick = null;
  let view = { name: 'resumo', sub: null, month: null, periodo: 'mes', tipo: 'todas', cat: '', conta: '', q: '', selMode: false, sel: new Set() };
  let decSkip = [];
  let dec = { step: 0, item: '', nec: '', preco: '', forma: '', parcelas: '6', juros: '', res: null };
    let askQueue = [];
  let pushTimer = null, dirty = false, syncState = 'ok';
  let editingId = null;

  const $ = (id) => (ROOT ? ROOT.getElementById(id) : null);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = (n) => (n < 0 ? '-' : '') + 'R$ ' + Math.abs(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const brl0 = (n) => 'R$ ' + (Math.round(n) || 0).toLocaleString('pt-BR');
  const pad = (n) => String(n).padStart(2, '0');
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const dm = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7);
  const parseBR = (s) => { const t = String(s || '').replace(/[^\d,.-]/g, ''); if (!t) return NaN; return t.includes(',') ? parseFloat(t.replace(/\./g, '').replace(',', '.')) : parseFloat(t); };
  const fmtIn = (n) => { n = +n; if (!n) return ''; return (n < 0 ? '-' : '') + 'R$ ' + Math.abs(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  const maskMoney = (str, neg) => { const isNeg = neg && /-/.test(str); const d = String(str).replace(/\D/g, '').slice(0, 11); const c = parseInt(d || '0', 10); if (!c) return isNeg ? '-' : ''; return (isNeg ? '-' : '') + 'R$ ' + (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  const catObj = (name) => S.cats.find((c) => c.name === name) || { name: name || 'Sem categoria', color: '#9a9aa5' };

  /* ---------- ícones (Phosphor light, embutidos em js/icons.js) ---------- */
  const PHI = window.FT_ICONS || {};
  const PH = { home: 'house', pie: 'chart-pie-slice', list: 'list-bullets', spark: 'sparkle', more: 'dots-three', menu: 'equals', alert: 'warning', back: 'caret-left', help: 'question' };
  const ic = (n) => '<svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">' + (PHI[PH[n] || n] || PHI.shapes || '') + '</svg>';
  const CAT_IC = { 'Alimentação': 'fork-knife', 'Transporte': 'car', 'Assinaturas': 'repeat', 'Saúde': 'heartbeat', 'Lazer': 'confetti', 'Moradia': 'house', 'Educação': 'book-open', 'Vestuário': 't-shirt', 'PIX': 'paper-plane-tilt', 'Receita': 'arrow-line-down', 'Pet': 'paw-print', 'Telefone': 'device-mobile', 'Cartão de Crédito': 'credit-card', 'Transferência': 'arrows-left-right', 'Compras': 'shopping-bag', 'Feira': 'basket', 'MEI': 'briefcase', 'Empréstimo': 'hand-coins', 'Coleção': 'books', 'Impostos': 'bank', 'Viagens': 'airplane-tilt', 'Investimentos': 'chart-line-up', 'A conferir': 'question', 'Outros': 'shapes' };
  const catIc = (cat) => ic(CAT_IC[cat] || 'shapes');
  const bigMoney = (n) => '<span class="big ' + (n < 0 ? 'orange' : '') + '">' + (n < 0 ? '-' : '') + '<span class="cur">R$</span>' + (Math.abs(n) % 1 >= 0.005 && Math.abs(n) % 1 <= 0.995 ? Math.abs(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : Math.abs(Math.round(n)).toLocaleString('pt-BR')) + '</span>';

  /* ---------- ilustrações (sempre em tons claros) ---------- */
  const sp = (x, y, r, f) => '<path d="M' + x + ' ' + (y - r) + 'Q' + x + ' ' + y + ' ' + (x + r) + ' ' + y + 'Q' + x + ' ' + y + ' ' + x + ' ' + (y + r) + 'Q' + x + ' ' + y + ' ' + (x - r) + ' ' + y + 'Q' + x + ' ' + y + ' ' + x + ' ' + (y - r) + 'Z" fill="' + f + '"/>';
  const coinSvg = (cx, cy, rx, ry, h, top, side) => '<rect x="' + (cx - rx) + '" y="' + cy + '" width="' + rx * 2 + '" height="' + h + '" fill="' + side + '"/><ellipse cx="' + cx + '" cy="' + (cy + h) + '" rx="' + rx + '" ry="' + ry + '" fill="' + side + '"/><ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="' + top + '"/>';
  const svgW = (inner) => '<svg viewBox="0 0 200 140" role="img" aria-hidden="true">' + inner + '</svg>';
  const ILLO = {
    coins: svgW('<circle cx="100" cy="72" r="56" fill="#eadff3"/><circle cx="152" cy="30" r="13" fill="#d9c8ea"/><circle cx="46" cy="108" r="8" fill="#f3e3d3"/>' + coinSvg(100, 96, 36, 10, 12, '#fdeccd', '#f6d9a6') + coinSvg(100, 78, 36, 10, 12, '#fff1d6', '#f6d9a6') + coinSvg(100, 60, 36, 10, 12, '#fff6e2', '#f6d9a6') + sp(150, 64, 9, '#d9c8ea') + sp(48, 52, 7, '#f1dcd6') + sp(128, 24, 5, '#f3e3d3')),
    doc: svgW('<circle cx="100" cy="72" r="56" fill="#eadff3"/><rect x="66" y="22" width="68" height="94" rx="12" fill="#fff" stroke="#e3d6e8" stroke-width="2"/><rect x="78" y="40" width="44" height="6" rx="3" fill="#d9c8ea"/><rect x="78" y="54" width="34" height="6" rx="3" fill="#f1dcd6"/><rect x="78" y="68" width="40" height="6" rx="3" fill="#f3e3d3"/><circle cx="128" cy="98" r="15" fill="#fff" stroke="#c4b0d6" stroke-width="5"/><path d="M139 109l12 12" stroke="#c4b0d6" stroke-width="6" stroke-linecap="round"/>' + sp(48, 40, 7, '#d9c8ea') + sp(158, 44, 5, '#f3e3d3')),
    target: svgW('<circle cx="100" cy="72" r="58" fill="#eadff3"/><circle cx="100" cy="72" r="42" fill="#fff"/><circle cx="100" cy="72" r="30" fill="#f3e3d3"/><circle cx="100" cy="72" r="18" fill="#fff"/><circle cx="100" cy="72" r="8" fill="#d9c8ea"/><path d="M100 72L146 28" stroke="#b9a3cc" stroke-width="4" stroke-linecap="round"/><path d="M146 28l2-12M146 28l12-2" stroke="#b9a3cc" stroke-width="4" stroke-linecap="round"/>' + sp(40, 40, 7, '#d9c8ea') + sp(160, 108, 6, '#f3e3d3')),
    calendar: svgW('<circle cx="100" cy="72" r="56" fill="#eadff3"/><rect x="50" y="30" width="100" height="84" rx="14" fill="#fff" stroke="#e3d6e8" stroke-width="2"/><path d="M50 52h100V44a14 14 0 0 0-14-14H64a14 14 0 0 0-14 14z" fill="#f1dcd6"/><rect x="72" y="22" width="6" height="16" rx="3" fill="#b9a3cc"/><rect x="122" y="22" width="6" height="16" rx="3" fill="#b9a3cc"/>' + [0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => '<circle cx="' + (68 + c * 21) + '" cy="' + (70 + r * 11) + '" r="3.4" fill="' + (r === 1 && c === 2 ? '#efc8a8' : '#e8dff0') + '"/>').join('')).join('') + sp(160, 36, 7, '#d9c8ea')),
    bag: svgW('<circle cx="100" cy="72" r="56" fill="#eadff3"/><path d="M76 54a24 24 0 0 1 48 0" fill="none" stroke="#b9a3cc" stroke-width="5" stroke-linecap="round"/><rect x="62" y="52" width="76" height="66" rx="14" fill="#fff" stroke="#e3d6e8" stroke-width="2"/><rect x="62" y="52" width="76" height="22" rx="11" fill="#d9c8ea"/>' + sp(100, 98, 9, '#efc8a8') + sp(48, 44, 6, '#f3e3d3') + sp(156, 100, 6, '#d9c8ea')),
    leaf: svgW('<circle cx="100" cy="72" r="56" fill="#eadff3"/><path d="M70 108c-8-34 10-60 60-66 4 40-14 66-60 66z" fill="#fff" stroke="#e3d6e8" stroke-width="2"/><path d="M72 106c14-22 30-36 50-50" stroke="#cdb9dc" stroke-width="3" fill="none" stroke-linecap="round"/>' + sp(40, 50, 7, '#d9c8ea') + sp(158, 104, 6, '#f3e3d3'))
  };
  const illo = (n, cls) => '<div class="illo ' + (cls || '') + '">' + ILLO[n] + '</div>';

  /* ---------- persistência e sincronização ---------- */
  const LSK = () => 'fin_cache_' + nick;
  const stripImgs = (o) => ({ ...o, metas: (o.metas || []).map((m) => { const { img, ...r } = m; return r; }) });
  const fixMoji = (s) => { s = String(s == null ? '' : s); if (!/Ã[\u0080-\u00BF]/.test(s)) return s; try { return decodeURIComponent(escape(s)); } catch (e) { return s; } };
  const FATURA_RE = /FATURA PAGA|PAGAMENTO (DE )?FATURA|PGTO FATURA|PAGTO.*FATURA|PAGAMENTO COM SALDO/i;
  function repairTx(o) {
    o.tx.forEach((t) => {
      if (t.origem === 'manual') return;
      const n = fixMoji(t.nome); if (n !== t.nome) { if (t.nomeOrig === t.nome) t.nomeOrig = n; t.nome = n; }
      if (FATURA_RE.test(t.nome) && !t.transfer) { t.transfer = true; t.cat = 'Cartão de Crédito'; }
      if (t.conta === 'cartao' && !t.fat && !t.parcela && /^(PIX|PAG BOLETO|FATURA PAGA|APLICACAO|PAY |TED|DOC)/i.test(t.nome)) { t.conta = 'cc'; if (t.valor > 0 && !t.transfer) t.valor = -t.valor; if (t.transfer && t.valor > 0) t.valor = -t.valor; }
    });
  }
  function normalize(d) {
    const base = E.newState();
    const o = Object.assign(base, d || {});
    o.settings = Object.assign(base.settings, (d && d.settings) || {});
    ['cats', 'tx', 'metas', 'decisoes', 'faturas', 'assinaturas', 'contas'].forEach((k) => { if (!Array.isArray(o[k])) o[k] = base[k]; });
    E.DEFAULT_CATS.filter((c) => ['Impostos', 'A conferir', 'Viagens', 'Investimentos'].includes(c.name)).forEach((c) => { if (!o.cats.some((x) => x.name === c.name)) o.cats.push({ id: E.uid(), name: c.name, color: c.color }); });
    o.cats.forEach((c) => { if (c.name === 'Cartão de Crédito' && c.color === '#8a8a93') c.color = '#7b6df0'; });
    ['rules', 'budget', 'dismissed', 'contasMes'].forEach((k) => { if (!o[k] || typeof o[k] !== 'object') o[k] = {}; });
    o.metas.forEach((m) => { if (!m.inicio) m.inicio = today(); if (m.atual0 == null) m.atual0 = +m.atual || 0; });
    repairTx(o);
    return o;
  }
  function persistLocal() { try { const { _seen, ...clean } = S; LS.set(LSK(), JSON.stringify({ S: dirty ? clean : stripImgs(clean), dirty })); } catch (e) {} }
  function loadLocal() { try { const j = JSON.parse(LS.get(LSK()) || 'null'); if (j && j.S) { S = normalize(j.S); dirty = !!j.dirty; } } catch (e) {} }
  function setSync(st) { syncState = st; const d = $('syncDot'); if (!d) return; d.className = 'sync ' + (st === 'busy' ? 'busy' : st === 'off' ? 'off' : ''); d.title = st === 'ok' ? 'Sincronizado' : st === 'busy' ? 'Salvando…' : 'Sem conexão — salvo neste aparelho'; $('banner').hidden = st !== 'off'; if (st === 'off') $('banner').textContent = 'Sem conexão com o servidor. Suas alterações estão salvas neste aparelho e vão sincronizar quando a conexão voltar.'; }
  function save() { dirty = true; persistLocal(); setSync('busy'); clearTimeout(pushTimer); pushTimer = setTimeout(pushNow, 900); }
  /* ---------- servidor (tabela fin_state: main, imgs e um registro por mês de lançamentos) ---------- */
  const Store = {
    ready: false, sig: {},
    async fetchCore() {
      const { data, error } = await CTX.sb.from('fin_state').select('kind,data').eq('user_id', nick).neq('kind', 'imgs').range(0, 999);
      if (error) throw error;
      const main = data.find((r) => r.kind === 'main');
      this.sig = {}; data.forEach((r) => { this.sig[r.kind] = JSON.stringify(r.data); });
      this.ready = true;
      if (!main) return null;
      const tx = data.filter((r) => r.kind.startsWith('tx:')).sort((a, b) => (a.kind < b.kind ? -1 : 1)).flatMap((r) => r.data);
      return { ...main.data, tx };
    },
    async fetchImgs() {
      const { data, error } = await CTX.sb.from('fin_state').select('data').eq('user_id', nick).eq('kind', 'imgs');
      if (error) throw error;
      const map = data[0] ? data[0].data : {}; this.sig.imgs = data[0] ? JSON.stringify(map) : undefined;
      return map;
    },
    async save(clean) {
      const imgs = {}; (clean.metas || []).forEach((m) => { if (m.img) imgs[m.id] = m.img; });
      const { tx, ...rest } = clean; const main = { ...rest, metas: (clean.metas || []).map((m) => { const { img, ...r } = m; return r; }) };
      const next = { main: JSON.stringify(main) };
      const by = {}; tx.forEach((t) => { (by[E.ym(t.data)] = by[E.ym(t.data)] || []).push(t); });
      Object.keys(by).forEach((m) => { next['tx:' + m] = JSON.stringify(by[m]); });
      if (Object.keys(imgs).length) next.imgs = JSON.stringify(imgs);
      const up = Object.keys(next).filter((k) => this.sig[k] !== next[k]).map((k) => ({ user_id: nick, kind: k, data: JSON.parse(next[k]), updated_at: new Date().toISOString() }));
      const del = Object.keys(this.sig).filter((k) => this.sig[k] !== undefined && !(k in next));
      if (up.length) { const { error } = await CTX.sb.from('fin_state').upsert(up, { onConflict: 'user_id,kind' }); if (error) throw error; }
      if (del.length) { const { error } = await CTX.sb.from('fin_state').delete().eq('user_id', nick).in('kind', del); if (error) throw error; }
      this.sig = next;
    }
  };
  async function pushNow() {
    try {
      if (!Store.ready) await Store.fetchCore();
      const { _seen, ...clean } = S; await Store.save(clean); dirty = false; persistLocal(); setSync('ok');
    } catch (e) { setSync('off'); }
  }
  window.addEventListener('online', () => { if (dirty && nick) pushNow(); });

  /* ---------- novidades (aparece 1x por atualização) ---------- */
  const VERSAO = '2026-12-31a';
  const NOVIDADES = [
    ['Finanças', 'O Fintrack agora vive dentro do painel da vida: mesmo login, mesma identidade visual e carregamento só quando você abre a seção. Para trazer seus dados antigos, exporte o backup no Fintrack antigo e importe em Ajustes.', '2026-12-31a'],
    ['Início', 'Resumo virou Início, com atalhos coloridos para as outras telas. O card Gastos deu lugar ao Saldo da conta corrente. O aviso de plano estourado agora mostra onde o dinheiro foi e opções. Categorias têm limite editável. "Para onde foi o dinheiro" mostra o pagamento da fatura do cartão.', '2026-12-04g'],
    ['Resumo', '"Cartão até agora" agora mostra o valor da fatura em aberto do banco (a do último arquivo enviado) somado às compras que você lançou depois.', '2026-12-04f'],
    ['Parcelas', 'Parcelas da mesma compra que vinham de faturas diferentes com nomes levemente diferentes não aparecem mais duplicadas.', '2026-12-04e'],
    ['Arquivos', 'Pagamento de fatura vindo do extrato agora é tratado como transferência (não conta como gasto). Corrigi lançamentos do extrato que tinham ficado como cartão e nomes com acento quebrado. Excluir lançamentos também pede um segundo toque.', '2026-12-04d'],
    ['Editar lançamento', 'Agora dá para trocar entre Despesa, Receita e Transferência ao editar. O valor aparece sempre positivo e o tipo define o sinal. O desfazer de envios pede um segundo toque para confirmar.', '2026-12-04c'],
    ['Arquivos', 'Agora há "Extrato da conta corrente" e "Fatura do cartão" separados no botão +, e "Arquivos enviados" (no + e em Ajustes) para desfazer qualquer envio.', '2026-12-04b'],
    ['Mês corrente', 'O app sempre abre no mês atual (Resumo, Transações e Despesas), mesmo que ele ainda não tenha lançamentos.', '2026-12-04'],
    ['Parcelas', 'Agora dá para adicionar parcelamentos na mão e editar ou remover qualquer um, inclusive os que vieram da fatura.', '2026-12-04'],
    ['Resumo', 'Removidos, por enquanto, a aba Orçamento e os cards "Quanto posso gastar no mês" e "Para gastar hoje".', '2026-11-28'],
    ['Prints', 'Novo: botão + > "Print do celular". Envie prints do app do banco (cartão ou conta) e eu leio os lançamentos. Você confere de onde é cada um (conta corrente ou cartão) antes de importar.', '2026-11-06b'],
    ['Conta corrente', 'Agora você lança receitas e gastos da conta na mão (botão +), sem precisar de extrato. A fatura do cartão continua funcionando, só que opcional.', '2026-11-04d'],
    ['Resumo', 'O orçamento (quanto posso gastar, barra e "para gastar hoje") agora conta só a conta corrente. O cartão fica no card "Cartão até agora".', '2026-11-06'],
    ['Categorias', 'Novas categorias: Viagens, Investimentos e Cartão de crédito, com cores e ícones.', '2026-11-05c'],
    ['Despesas', 'Agora são só um checklist de contas a pagar e não entram na conta do orçamento (o que você lança como gasto já conta lá).', '2026-11-05b'],
    ['Resumo', 'Novo card "Cartão até agora" (só compras no cartão) e "Gastos" só da conta corrente. A fatura do cartão some quando você toca em "Já paguei".', '2026-11-05'],
    ['Assinaturas', 'Agora são só para o seu controle e não descontam do orçamento.', '2026-11-04e'],
    ['Transações', 'Gráfico de gastos por categoria antes da lista. Toque numa categoria para filtrar.', '2026-11-04'],
    ['Resumo', 'Novo card "Para gastar hoje", com quanto sobra por dia e até domingo.', '2026-11-04'],
    ['Assinaturas', 'Cadastro manual com cartão ou PIX, dia da cobrança, importância de 1 a 3 estrelas e valor por ano.', '2026-11-04'],
    ['Decidir', 'Resultado novo, com "Mudar a compra" e "Virar meta". Decisões para amanhã viram a fila "Para decidir hoje".', '2026-11-04'],
    ['Metas', 'Imagem em cada meta e status de ritmo (no ritmo, atrasada) pelo valor guardado e pelo prazo.', '2026-11-04'],
    ['Categorias', 'Telas de conferência e novo gasto com quadradinhos e ícones suaves.', '2026-11-04']
  ];
  function novidadesHtml(desde) { const L = NOVIDADES.filter((n) => !desde || n[2] > desde); return sheetHead('O que tem de novo', null) + '<p class="muted small" style="margin:2px 0 12px">Atualização de ' + VERSAO.slice(0, 10).split('-').reverse().join('/') + '</p><div class="card" style="padding:4px 16px">' + L.map(([t, d]) => '<div style="padding:12px 0;border-bottom:1px solid var(--line)"><b>' + esc(t) + '</b><p class="muted small" style="margin-top:2px">' + esc(d) + '</p></div>').join('') + '</div><div style="height:14px"></div><button class="btn" data-act="closeSheet">Entendi</button>'; }
  /* ---------- boot ---------- */
  async function firstLoad() {
    S = E.newState(); dirty = false; loadLocal(); loaded = true; render();
    try {
      const core = await Store.fetchCore();
      if (dirty) await pushNow();
      else if (core && core.v) { S = normalize(core); persistLocal(); setSync('ok'); }
      else setSync('ok');
      loadedAt = Date.now(); render(); maybeAsk(false);
      loadImgs();
    } catch (e) { setSync('off'); }
  }
  async function loadImgs() {
    try { const map = await Store.fetchImgs(); let any = false; S.metas.forEach((m) => { if (map[m.id] && !m.img) { m.img = map[m.id]; any = true; } }); if (any && view.name === 'metas') render(); } catch (e) {}
  }
  async function refreshIfStale() {
    if (dirty || Date.now() - loadedAt < 120000) return;
    try { const core = await Store.fetchCore(); loadedAt = Date.now(); if (!dirty && core && core.v) { const imgs = {}; S.metas.forEach((m) => { if (m.img) imgs[m.id] = m.img; }); S = normalize(core); S.metas.forEach((m) => { if (imgs[m.id]) m.img = imgs[m.id]; }); persistLocal(); render(); } } catch (e) {}
  }

  /* ---------- helpers de dados ---------- */
  function currentMonth() {
    return view.month || E.ym(today());
  }
  const refDate = () => (currentMonth() === E.ym(today()) ? today() : currentMonth() + '-15');
  function filteredTx() {
    const m = currentMonth(); const q = view.q.trim().toLowerCase();
    return S.tx.filter((t) => {
      if (view.periodo === 'mes' && E.ym(t.data) !== m) return false;
      if (view.tipo === 'despesas' && !(t.valor < 0 && !t.transfer)) return false;
      if (view.tipo === 'receitas' && !(t.valor > 0 && !t.transfer)) return false;
      if (view.cat && (t.cat || 'Sem categoria') !== view.cat) return false;
      if (view.conta && t.conta !== view.conta) return false;
      if (q && !(t.nome + ' ' + (t.cat || '')).toLowerCase().includes(q)) return false;
      return true;
    }).sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));
  }

  /* ---------- renderização ---------- */
  const TABS = [['resumo', 'Visão geral'], ['transacoes', 'Transações'], ['despesas', 'Despesas'], ['parcelas', 'Parcelas'], ['recorrentes', 'Assinaturas'], ['metas', 'Metas'], ['reserva', 'Reserva']];
  const TITLES = { resumo: 'Visão geral', orcamento: 'Orçamento', transacoes: 'Transações', despesas: 'Despesas', decidir: 'Decidir', parcelas: 'Parcelamentos', recorrentes: 'Assinaturas', metas: 'Metas', reserva: 'Reserva de emergência', ajustes: 'Ajustes' };
  const selbarHtml = () => (view.selMode && view.name === 'transacoes') ? '<div class="selbar" id="selbar"><button class="btn small" data-act="bulkCat">Categoria (' + view.sel.size + ')</button><button class="btn small danger" data-act="bulkDel">Excluir</button><button class="btn small ghost" data-act="selAll">Todos</button></div>' : '';
  function render() {
    const w = $('wrap'); if (!w) return;
    if (CTX && CTX.embed) { w.classList.add('embed'); w.innerHTML = '<main id="view" class="v-ajustes">' + vAjustes() + '</main>'; return; }
    if (view.name === 'decidir' || view.name === 'ajustes' || !TITLES[view.name]) view.name = 'resumo';
    const fn = { resumo: vResumo, orcamento: vOrcamento, transacoes: vTransacoes, despesas: vDespesas, decidir: vDecidir, parcelas: vParcelas, recorrentes: vRecorrentes, metas: vMetas, reserva: vReserva, ajustes: vAjustes }[view.name];
    const fab = ['resumo', 'transacoes'].includes(view.name) && !view.selMode ? '<button id="fab" class="fab" data-act="plus" aria-label="Adicionar">+</button>' : '';
    const y = window.scrollY;
    const mesTxt = new Date().toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    w.innerHTML = '<div class="fhero"><div><p class="eyebrow">finanças · ' + esc(mesTxt) + '</p><h1>' + esc(TITLES[view.name]) + '</h1></div><div class="hbtns"><span id="syncDot" class="sync" title=""></span><button class="icon-btn d-only" data-act="plus" aria-label="adicionar">' + ic('plus') + '</button></div></div>' +
      '<nav class="ptabs" id="tabs" aria-label="Seções">' + TABS.map(([k, l]) => '<button class="ptab' + (view.name === k ? ' on' : '') + '" data-act="go" data-v="' + k + '">' + l + '</button>').join('') + '</nav>' +
      '<div id="banner" class="banner" hidden></div><main id="view" class="v-' + view.name + '">' + fn() + '</main>' + fab + selbarHtml();
    setSync(syncState);
    const tabs = $('tabs'), on = tabs.querySelector('.ptab.on'); if (on) tabs.scrollLeft = on.offsetLeft - (tabs.clientWidth - on.offsetWidth) / 2;
    window.scrollTo(0, y);
  }
  const monthNav = () => {
    const m = currentMonth(), nowM = E.ym(today()), y = +m.slice(0, 4), mo = +m.slice(5);
    const lim = m === nowM ? new Date().getDate() : new Date(y, mo, 0).getDate();
    const mon = new Date(y, mo - 1, 1).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
    return '<div class="mnav"><button class="arrow" data-act="mprev" aria-label="Mês anterior">‹</button><button class="mid-lbl" data-act="mnow"><b>' + esc(m === nowM ? 'Esse mês' : E.monthLabel(m)) + '</b><span>1 a ' + lim + ' ' + esc(mon) + '</span></button><button class="arrow" data-act="mnext" aria-label="Próximo mês">›</button></div>';
  };

  /* ----- Resumo ----- */
  function diaCard(v) {
    if (v.posso == null || v.month !== E.ym(today())) return '';
    const now = new Date(), fim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(), dias = Math.max(1, fim - now.getDate() + 1);
    const hoje = today(), gHoje = S.tx.filter((t) => t.data === hoje && E.isExpense(t)).reduce((s, t) => s - t.valor, 0);
    const porDia = Math.max(0, (v.posso + gHoje) / dias), resta = Math.max(0, porDia - gHoje);
    const dow = now.getDay(), dDom = Math.min(dias, dow === 0 ? 1 : 8 - dow), semana = Math.max(0, porDia * dDom - gHoje);
    const sub = v.posso <= 0 ? 'Você já usou o plano do mês' : dDom > 1 ? 'Até domingo restam ' + brl0(semana) + ' · média de ' + brl0(porDia) + ' por dia' : 'Hoje é o último dia da semana · média de ' + brl0(porDia) + ' por dia';
    return '<div class="card day-c"><div><b>Para gastar hoje</b><p class="muted small">' + esc(sub) + '</p></div><div class="day-v">' + brl0(v.posso <= 0 ? 0 : resta) + '</div></div>';
  }
  /* ----- Visão geral (dashboard) ----- */
  const cHead = (icn, title, to, link) => '<div class="chead"><span class="ci">' + ic(icn) + '</span><b>' + title + '</b>' + (to ? '<button class="lk" data-act="go" data-v="' + to + '">' + (link || 'ver tudo') + '</button>' : '') + '</div>';
  const kpi = (label, val, sub, cls, act) => '<div class="card kpi' + (act ? ' tap' : '') + '"' + (act ? ' data-act="' + act + '"' : '') + '><h4>' + label + '</h4><div class="num ' + (cls || '') + '">' + val + '</div>' + (sub ? '<p class="s">' + sub + '</p>' : '') + '</div>';
  const quickBtn = (act, icn, t, d) => '<button data-act="' + act + '"><span class="qi">' + ic(icn) + '</span><span class="qt"><b>' + t + '</b>' + (d ? '<small>' + d + '</small>' : '') + '</span></button>';
  const miniTx = (t) => { const co = catObj(t.cat); return '<div class="mrow" data-act="txTap" data-id="' + t.id + '"><span class="mi" style="background:' + co.color + '22;color:' + co.color + '">' + catIc(t.cat) + '</span><span class="mt"><b>' + esc(t.nome) + '</b><small>' + dm(t.data) + ' · ' + esc(t.cat || 'sem categoria') + '</small></span><span class="amt ' + (t.valor > 0 && !t.transfer ? 'pos' : '') + '">' + brl(t.valor) + '</span></div>'; };
  const dotC = (c) => '<span class="dot" style="background:' + c + '"></span>';
  const kshort = (n) => n >= 1000 ? (n / 1000).toFixed(1).replace('.', ',').replace(',0', '') + 'k' : String(Math.round(n));
  function diaData(v) {
    if (v.posso == null || v.month !== E.ym(today())) return null;
    const now = new Date(), fim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(), dias = Math.max(1, fim - now.getDate() + 1);
    const hoje = today(), gHoje = S.tx.filter((t) => t.data === hoje && E.isExpense(t)).reduce((s, t) => s - t.valor, 0);
    const porDia = Math.max(0, (v.posso + gHoje) / dias), resta = Math.max(0, porDia - gHoje);
    return { valor: v.posso <= 0 ? 0 : resta, sub: v.posso <= 0 ? 'você já usou o plano do mês' : 'média de ' + brl0(porDia) + ' por dia' };
  }
  function vResumo() {
    const m = currentMonth(), ref = refDate(); const v = E.visaoMes(S, ref); const al = E.alertas(S, today());
    const iso = (f) => f.vencimentoISO || (f.vencimento ? f.vencimento.slice(6) + '-' + f.vencimento.slice(3, 5) + '-' + f.vencimento.slice(0, 2) : '');
    const cartaoAberto = () => {
      if (m !== E.ym(today())) return null;
      const f = S.faturas.filter((x) => !x.paga && x.total != null).sort((x, y) => (iso(x) < iso(y) ? 1 : -1))[0]; if (!f) return null;
      const fm = iso(f).slice(0, 7), doBanco = S.tx.filter((t) => t.conta === 'cartao' && t.fat === fm);
      const ult = doBanco.filter((t) => !t.parcela).reduce((mx, t) => (t.data > mx ? t.data : mx), ''); if (!ult) return null;
      const depois = S.tx.filter((t) => t.conta === 'cartao' && !t.fat && E.isExpense(t) && t.data > ult).reduce((s, t) => s - t.valor, 0);
      return { valor: f.total + depois, venc: f.vencimento };
    };
    const ca = cartaoAberto(), st = S.settings;
    const somaConta = (cc) => S.tx.filter((t) => E.ym(t.data) === m && E.isExpense(t) && (t.conta === 'cartao') === cc).reduce((s, t) => s - t.valor, 0);
    const dia = diaData(v), vazio = !S.tx.length && !S.contas.length && !S.assinaturas.length && !st.renda;
    let h = monthNav();
    if (vazio) h += '<div class="note okrow hint"><span class="qi">' + ic('plus') + '</span><span>Comece pelo <b>+</b>: importe o backup do Fintrack, informe o saldo da conta, lance um gasto ou envie um extrato.</span></div>';

    /* indicadores do mês */
    h += '<p class="lbl">este mês</p><div class="grid g-auto g-kpi">' +
      kpi('Saldo na conta', st.saldoConta != null ? brl(st.saldoConta) : 'informar', st.saldoConta != null ? (st.saldoData ? 'atualizado em ' + dm(st.saldoData) : 'conta corrente') : 'toque para informar', '', 'saldoEdit') +
      kpi('Cartão até agora', brl(ca ? ca.valor : somaConta(true)), ca ? 'fatura aberta · vence ' + esc(ca.venc.slice(0, 5)) : 'compras do mês') +
      kpi('Receitas', brl(v.receita), 'entradas no mês', 'pos') +
      kpi('Gastos na conta', brl(v.gasto), v.plano.plano ? 'plano de ' + brl0(v.plano.plano) : 'conta corrente') +
      (dia ? kpi('Para gastar hoje', brl0(dia.valor), dia.sub) : kpi('Plano do mês', v.plano.plano ? brl0(v.posso) : 'sem renda', v.plano.plano ? (v.posso < 0 ? 'acima do plano' : 'ainda livres') : 'toque para informar a renda', v.posso != null && v.posso < 0 ? 'neg' : '', v.plano.plano ? '' : 'rendaEdit')) +
      '</div>';

    /* atenção */
    const f = S.faturas.filter((x) => !x.paga && iso(x).slice(0, 7) === m).sort((x, y) => (x.vencimentoISO < y.vencimentoISO ? 1 : -1))[0];
    const att = [];
    if (f) att.push('<div class="card">' + cHead('credit-card', 'fatura do cartão') + '<div class="row between"><div class="num orange">' + brl(f.total) + '</div><div class="s">vence ' + esc(f.vencimento.slice(0, 5)) + '</div></div><button class="btn small ghost" style="margin-top:10px" data-act="fatPaga" data-v="' + esc(f.vencimento) + '">Já paguei</button></div>');
    al.atencao.forEach((a) => att.push(a.tipo === 'estouro' || a.tipo === 'perto' ? estouroCard(a, v) : alertItem(a)));
    if (att.length) h += '<p class="lbl">precisa da sua atenção</p><div class="grid g-2 g-att">' + att.join('') + '</div>';
    if (al.bem.length) h += '<div class="note ok okrow okline"><span class="qi" style="color:var(--ok)">' + ic('check') + '</span>' + al.bem.map((b) => esc(b.texto)).join(' · ') + '</div>';

    /* despesas (como o "hoje" do painel) e parcelas (como a grade de hábitos) */
    const cm = E.contasDoMes(S, m), nomeMes = E.monthLabel(m).split(' de ')[0];
    const rowsD = cm.rows.slice().sort((x, y) => (x.dia || 99) - (y.dia || 99) || y.valor - x.valor), nPag = rowsD.filter((r) => r.pago).length;
    const despCard = '<div class="card">' + cHead('receipt', 'despesas de ' + esc(nomeMes.toLowerCase()) + (rowsD.length ? ' · ' + nPag + ' de ' + rowsD.length : ''), 'despesas') +
      (rowsD.length ? rowsD.slice(0, 8).map((r) => '<div class="mini-h' + (r.pago ? ' done' : '') + '"><button class="chk' + (r.pago ? ' on' : '') + '" data-act="ctPago" data-id="' + r.id + '" aria-label="Marcar como pago">' + (r.pago ? ic('check') : '') + '</button><span class="mt" data-act="ctEdit" data-id="' + r.id + '"><span class="nm">' + esc(r.nome) + '</span><small>' + (r.dia ? 'dia ' + r.dia : 'sem dia') + '</small></span><b>' + brl(r.valor) + '</b></div>').join('') + (rowsD.length > 8 ? '<p class="s" style="margin-top:6px">+ ' + (rowsD.length - 8) + ' despesas</p>' : '') + '<div class="mfoot"><span>pago ' + brl0(cm.pago) + ' de ' + brl0(cm.total) + '</span><b>falta ' + brl0(cm.falta) + '</b></div>' : '<p class="empty">cadastre aluguel, luz, internet e mensalidades para marcar o que já pagou.</p><button class="btn small ghost" data-act="ctNew">+ nova despesa</button>') + '</div>';
    const Pp = E.parcelamentos(S, today()), pTot = Pp.reduce((a, p) => a + p.restanteTotal, 0), meses6 = [...Array(6)].map((_, i) => E.addMonths(E.ym(today()), i));
    const mAbr = (mo) => new Date(+mo.slice(0, 4), +mo.slice(5) - 1, 1).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
    const parcCard = '<div class="card">' + cHead('calendar-blank', 'parcelas · próximos meses', 'parcelas') + (Pp.length ? '<p class="s" style="margin:-2px 0 10px">ainda a pagar ' + brl0(pTot) + ' em ' + Pp.length + ' parcelamento' + (Pp.length > 1 ? 's' : '') + '</p><div class="pgrid"><span></span>' + meses6.map((mo, i) => '<span class="dh' + (i === 0 ? ' t' : '') + '">' + esc(mAbr(mo)) + '</span>').join('') + Pp.slice(0, 7).map((p) => '<span class="hn" data-act="parcEdit" data-k="' + esc(p.key) + '">' + esc(p.nome) + '</span>' + meses6.map((mo) => '<i class="' + (p.meses.includes(mo) ? 'on' : '') + '"></i>').join('')).join('') + '<span class="tl">total</span>' + meses6.map((mo) => { const t = Pp.reduce((a, p) => a + (p.meses.includes(mo) ? p.valor : 0), 0); return '<span class="tv">' + (t ? kshort(t) : '–') + '</span>'; }).join('') + '</div>' + (Pp.length > 7 ? '<p class="s" style="margin-top:8px">+ ' + (Pp.length - 7) + ' parcelamentos</p>' : '') : '<p class="empty">nenhum parcelamento em andamento. adicione na mão ou envie a fatura do cartão.</p><button class="btn small ghost" data-act="parcNew">+ nova parcela</button>') + '</div>';
    h += '<p class="lbl">contas e parcelas</p><div class="grid g-2 g-dp">' + despCard + parcCard + '</div>';

    /* para onde foi o dinheiro: cards por categoria (como "como estou indo" das áreas) */
    const porCat2 = { ...v.porCat }; const pagCartao = S.tx.filter((t) => E.ym(t.data) === m && t.transfer && t.cat === 'Cartão de Crédito' && t.conta === 'cc' && t.valor < 0).reduce((s, t) => s - t.valor, 0);
    if (pagCartao > 0) porCat2['Cartão de Crédito'] = Math.round(pagCartao * 100) / 100;
    const cats = Object.entries(porCat2).sort((a, b) => b[1] - a[1]);
    if (cats.length) {
      const maxC = cats[0][1], totC = cats.reduce((a, [, x]) => a + x, 0);
      h += '<p class="lbl">como estou indo · para onde foi o dinheiro</p><div class="grid g-auto g-cat">' + cats.slice(0, 8).map(([c, val]) => { const co = catObj(c), lim = +S.budget[c] || 0, pct = lim ? Math.min(100, val / lim * 100) : val / maxC * 100; return '<div class="card tap" data-act="goCat" data-c="' + esc(c) + '"><h4>' + dotC(co.color) + ' ' + esc(c) + '</h4><div class="num">' + brl0(val) + '</div><div class="bar"><i style="width:' + pct + '%;background:' + (lim && val > lim ? 'var(--bad)' : co.color) + '"></i></div><p class="s">' + (lim ? Math.round(val / lim * 100) + '% do limite de ' + brl0(lim) : Math.round(val / totC * 100) + '% dos gastos') + '</p></div>'; }).join('') + '</div>';
    }

    /* demais blocos */
    const cards = [];
    const ult = (S.imports || []).slice(-1)[0];
    cards.push('<div class="card">' + cHead('file-arrow-up', 'enviar informações', null) + '<div class="quick">' + quickBtn('pickExtrato', 'wallet', 'extrato da conta', 'excel, csv ou ofx') + quickBtn('pickFile', 'credit-card', 'fatura do cartão', 'excel, csv, ofx ou pdf') + quickBtn('pickPrint', 'image', 'print do celular', 'eu leio os lançamentos') + '<div class="two">' + quickBtn('newExpense', 'receipt', 'lançar gasto') + quickBtn('newIncome', 'coins', 'lançar receita') + '</div></div><p class="s" style="margin-top:10px">' + (ult ? 'último envio: ' + esc(ult.nome) + ' · ' + new Date(ult.em).toLocaleDateString('pt-BR').slice(0, 5) + ' · ' : '') + '<button class="lk" data-act="importsMgr">arquivos enviados</button></p></div>');

    const rec = S.tx.filter((t) => E.ym(t.data) === m && !t.transfer).sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0)).slice(0, 6);
    cards.push('<div class="card">' + cHead('list-bullets', 'transações recentes', 'transacoes') + (rec.length ? rec.map(miniTx).join('') : '<p class="empty">nenhum lançamento neste mês.</p>') + '</div>');

    const L = (S.assinaturas || []).slice().sort((x, y) => (+y.valor || 0) - (+x.valor || 0)), tot = L.reduce((a, i) => a + (+i.valor || 0), 0);
    cards.push('<div class="card">' + cHead('repeat', 'assinaturas', 'recorrentes') + (L.length ? '<div class="num">' + brl(tot) + ' <small>/ mês</small></div><p class="s">' + L.length + ' assinatura' + (L.length > 1 ? 's' : '') + ' · ' + brl0(tot * 12) + ' por ano</p><div class="mlist">' + L.slice(0, 4).map((i) => '<div class="mrow" data-act="subEdit" data-id="' + i.id + '"><span class="mt"><b>' + esc(i.nome) + '</b><small>todo dia ' + i.dia + '</small></span><span class="amt">' + brl(i.valor) + '</span></div>').join('') + '</div>' : '<p class="empty">adicione streaming, apps e planos para ver quanto custam por ano.</p><button class="btn small ghost" data-act="subNew">+ nova assinatura</button>') + '</div>');

    const rAlvo = +st.reservaAlvo || 0, rTem = +st.reservaAtual || 0, rPct = rAlvo ? Math.min(100, rTem / rAlvo * 100) : 0;
    cards.push('<div class="card">' + cHead('piggy-bank', 'reserva de emergência', 'reserva', 'detalhes') + '<div class="num">' + brl0(rTem) + '</div>' + (rAlvo ? '<div class="bar"><i style="width:' + rPct + '%;background:var(--ok)"></i></div><p class="s">' + Math.round(rPct) + '% de ' + brl0(rAlvo) + (rTem >= rAlvo ? ' · meta atingida' : ' · faltam ' + brl0(rAlvo - rTem)) + '</p>' : '<p class="s">defina uma meta para acompanhar o quanto falta.</p><button class="btn small ghost" data-act="go" data-v="reserva">definir meta</button>') + '</div>');

    const M = S.metas || [];
    cards.push('<div class="card">' + cHead('target', 'metas', 'metas') + (M.length ? M.slice(0, 3).map((x) => { const p = Math.min(100, (x.atual || 0) / x.alvo * 100); return '<div class="mgoal" data-act="metaEdit" data-id="' + x.id + '"><div class="row between"><b>' + esc(x.nome) + '</b><span class="s">' + Math.round(p) + '%</span></div><div class="bar"><i style="width:' + p + '%"></i></div><p class="s">' + brl0(x.atual || 0) + ' de ' + brl0(x.alvo) + '</p></div>'; }).join('') : '<p class="empty">crie uma meta com valor, prazo e uma foto.</p><button class="btn small ghost" data-act="metaNew">+ nova meta</button>') + '</div>');

    cards.push('<div class="dec-cell">' + vDecidir() + '</div>');
    h += '<p class="lbl">acompanhar</p><div class="grid g-2 g-cards">' + cards.join('') + '</div>';
    return h;
  }
  function saldoCard() {
    const st = S.settings, has = st.saldoConta != null;
    return '<div class="card" data-act="saldoEdit"><div class="row between"><div><h2 style="margin-bottom:4px">O que tenho na conta</h2><div class="mid">' + (has ? brl(st.saldoConta) : 'Informar saldo') + '</div></div><span class="link">' + (has ? 'Atualizar' : 'Adicionar') + '</span></div>' + (has && st.saldoData ? '<p class="muted small" style="margin-top:6px">Atualizado em ' + dm(st.saldoData) + '</p>' : '') + '</div>';
  }
  function estouroCard(a, v) {
    const pl = v.plano, fonte = pl.somaLimites > 0 ? 'soma dos limites das categorias' : 'renda × ' + S.settings.limitePct + '%';
    const top = Object.entries(v.porCat).sort((x, y) => y[1] - x[1]).slice(0, 3);
    return '<div class="note warn"><div style="margin-bottom:6px"><b>' + esc(a.texto) + '</b></div><div class="small muted" style="margin-bottom:10px">Plano de ' + brl0(pl.plano) + ' (' + fonte + ') · gasto na conta corrente: ' + brl0(v.gasto) + '</div>' +
      (top.length ? '<div class="small" style="margin-bottom:4px"><b>Onde foi o dinheiro</b></div>' + top.map(([c, val]) => '<div class="row between small" data-act="goCat" data-c="' + esc(c) + '" style="padding:5px 0;cursor:pointer"><span>' + esc(c) + ' · ' + Math.round(val / (v.gasto || 1) * 100) + '%</span><b>' + brl0(val) + '</b></div>').join('') : '') +
      '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px">' + (top[0] ? '<button class="btn small" data-act="goCat" data-c="' + esc(top[0][0]) + '">Ver ' + esc(top[0][0]) + '</button>' : '') + '<button class="btn small ghost" data-act="catsMgr">Definir limites por categoria</button><button class="btn small ghost" data-act="goAjustes">Ajustar renda e plano</button></div></div>';
  }
  function alertItem(a) {
    if (a.tipo === 'decisao') return '<div class="note warn"><div style="margin-bottom:10px">' + esc(a.texto) + '</div><div class="row"><button class="btn small" data-act="decStill" data-id="' + a.id + '">Ainda quero</button><button class="btn small ghost" data-act="decDrop" data-id="' + a.id + '">Desisti</button></div></div>';
    return '<div class="alert" style="margin:0"><span class="ai">' + ic('alert') + '</span><b>' + esc(a.texto) + '</b>' + (a.tipo === 'sem-cat' ? '<button class="btn small dark" data-act="startAsk">Categorizar</button>' : '') + '</div>';
  }

  /* ----- Orçamento ----- */
  const ORC_SKIP = ['Receita', 'Cartão de Crédito', 'Transferência'];
  function orcData() {
    const v = E.visaoMes(S, refDate());
    const rows = S.cats.filter((c) => !ORC_SKIP.includes(c.name)).map((c) => ({ c, lim: +S.budget[c.name] || 0, g: v.porCat[c.name] || 0 })).filter((r) => r.lim > 0 || r.g > 0);
    return { v, rows };
  }
  function vOrcamento() {
    const { v, rows } = orcData(); const sug = E.sugerirLimites(S, today()); const meses = E.monthsWithData(S).length;
    const nomeMes = E.monthLabel(currentMonth()).split(' de ')[0];
    let h = monthNav();
    if (v.posso == null) {
      h += '<div class="card hero"><h2>Plano do mês</h2><p class="muted" style="margin-bottom:12px">Informe sua renda mensal para eu montar o plano e mostrar quanto está livre.</p><div class="row"><input class="input" id="rendaIn" inputmode="numeric" data-mask="money" placeholder="R$ 0,00"><button class="btn small" data-act="saveRenda">Salvar</button></div></div>';
    } else {
      const usado = v.gasto + v.parcelasPendentes + v.assPend + v.contasPend, pct = v.plano.plano ? usado / v.plano.plano * 100 : 0, cls = pct > 100 ? 'bad' : pct > 85 ? 'warn' : 'ok';
      h += '<div class="card hero"><div class="row between small muted"><span>Plano de ' + esc(nomeMes) + '</span><span>' + brl0(v.plano.plano) + '</span></div><div style="margin:8px 0 14px">' + bigMoney(v.posso) + ' <span class="muted">' + (v.posso < 0 ? 'acima do plano' : 'livres') + '</span></div><div class="bar ' + cls + '"><i style="width:' + Math.min(100, pct) + '%"></i></div><div class="row between small muted" style="margin-top:8px"><span>Gastou ' + brl0(v.gasto) + (v.parcelasPendentes ? ' + ' + brl0(v.parcelasPendentes) + ' em parcelas a cair' : '') + (v.assPend ? ' + ' + brl0(v.assPend) + ' em assinaturas' : '') + (v.contasPend ? ' + ' + brl0(v.contasPend) + ' em despesas' : '') + '</span><span>' + Math.round(pct) + '%</span></div></div>';
    }
    const over = rows.filter((r) => r.lim > 0 && r.g > r.lim).sort((a, b) => (b.g - b.lim) - (a.g - a.lim))[0];
    if (over) h += '<div class="alert"><span class="ai">' + ic('alert') + '</span><b>' + esc(over.c.name) + ' passou ' + brl0(over.g - over.lim) + '</b><button class="btn small dark" data-act="orcFix" data-c="' + esc(over.c.name) + '">O que fazer?</button></div>';
    if (sug) h += '<div class="note ok row between" style="margin-bottom:12px"><span>Tenho sugestões de limite baseadas nos seus últimos meses.</span><button class="link" data-act="applySug">Usar</button></div>';
    else if (!rows.some((r) => r.lim)) h += '<div class="note warn" style="margin-bottom:12px">As sugestões de limite aparecem depois de 2–3 meses de extratos (você tem ' + meses + '). Por enquanto, defina limites nas categorias abaixo.</div>';
    const modo = view.orc || 'plano';
    const vals = rows.map((r) => ({ c: r.c, x: modo === 'plano' ? r.lim : r.g })).filter((r) => r.x > 0); const tot = vals.reduce((s, r) => s + r.x, 0);
    h += '<div class="card"><div class="row between"><b style="font-size:17px">Seu plano</b><div class="seg" style="margin:0;width:150px"><button class="' + (modo === 'plano' ? 'on' : '') + '" data-act="orcView" data-v="plano">Plano</button><button class="' + (modo === 'feito' ? 'on' : '') + '" data-act="orcView" data-v="feito">Feito</button></div></div><p class="muted small" style="margin:10px 0">' + brl0(tot) + (modo === 'plano' ? ' por mês' : ' gastos até agora') + '</p>';
    if (tot) h += '<div style="display:flex;height:12px;border-radius:99px;overflow:hidden;gap:2px">' + vals.sort((a, b) => b.x - a.x).map((r) => '<i style="flex:' + r.x + ';background:' + r.c.color + '"></i>').join('') + '</div><div class="grid2" style="gap:6px 16px;margin-top:14px">' + vals.map((r) => '<div class="row between small"><span class="row" style="gap:8px"><span class="dot" style="width:10px;height:10px;border-radius:50%;background:' + r.c.color + ';display:inline-block"></span>' + esc(r.c.name) + '</span><span class="muted">' + Math.round(r.x / tot * 100) + '%</span></div>').join('') + '</div>';
    else h += '<p class="muted small">' + (modo === 'plano' ? 'Defina limites por categoria para ver seu plano.' : 'Sem gastos neste mês.') + '</p>';
    h += '</div>';
    h += '<div class="row between" style="padding:6px 4px 8px"><b style="font-size:17px">Categorias</b><button class="link" data-act="limAdd">+ Limite</button></div>';
    h += rows.length ? rows.sort((a, b) => b.g - a.g).map((r) => {
      const dif = r.lim - r.g, pct = r.lim ? Math.min(100, r.g / r.lim * 100) : 0, cls = !r.lim ? '' : r.g > r.lim ? 'bad' : pct > 85 ? 'warn' : 'ok';
      return '<div class="card" data-act="limEdit" data-c="' + esc(r.c.name) + '"><div class="row"><div class="tx" style="padding:0;border:0;flex:none"><div class="ic" style="background:' + r.c.color + '22;color:' + r.c.color + '">' + catIc(r.c.name) + '</div></div><div style="flex:1;min-width:0"><b>' + esc(r.c.name) + '</b><div class="bar' + (r.lim ? ' grad' : '') + '" style="margin:8px 0 6px"><i style="width:' + pct + '%;' + (r.lim ? 'background-size:' + (pct ? (10000 / pct).toFixed(1) : 100) + '% 100%' : 'background:' + r.c.color) + '"></i></div><div class="row between small"><span class="muted">' + brl0(r.g) + (r.lim ? ' de ' + brl0(r.lim) : ' · sem limite') + '</span>' + (r.lim ? '<b class="' + (dif < 0 ? 'orange' : 'pos') + '">' + (dif < 0 ? 'passou ' + brl0(-dif) : 'sobram ' + brl0(dif)) + '</b>' : '<span class="link">definir</span>') + '</div></div></div></div>';
    }).join('') : '<div class="empty">' + illo('leaf') + 'Nenhum gasto neste mês.</div>';
    if (v.posso != null) h += '<p class="muted small" style="padding:4px 6px 10px;text-align:center">Renda ' + brl0(S.settings.renda) + ' · teto de ' + S.settings.limitePct + '%. <button class="link" data-act="rendaEdit">Ajustar</button></p>';
    return h;
  }

  /* ----- Transações ----- */
  function txRow(t) {
    const co = catObj(t.cat), sel = view.sel.has(t.id);
    return '<div class="tx" data-act="txTap" data-id="' + t.id + '">' + (view.selMode ? '<span class="check' + (sel ? ' on' : '') + '"></span>' : '') +
      '<div class="ic" style="background:' + co.color + '22;color:' + co.color + '">' + catIc(t.cat) + '</div><div class="mid-col"><div class="nm">' + esc(t.nome) + '</div><div class="sub"><span class="badge" style="background:' + co.color + '22;color:' + co.color + '">' + esc(t.cat || 'Sem categoria') + '</span><span class="acc">' + (t.conta === 'cartao' ? 'Cartão' : 'Conta') + (t.parcela ? ' · ' + t.parcela.n + '/' + t.parcela.de : '') + (t.transfer ? ' · transferência' : '') + '</span></div></div>' +
      '<div class="money ' + (t.valor > 0 && !t.transfer ? 'pos' : '') + '">' + brl(t.valor) + '</div></div>';
  }
  function txListHtml() {
    const list = filteredTx(); if (!list.length) return '<div class="empty">' + illo('doc') + 'Nenhum lançamento por aqui.</div>';
    const tot = list.filter((t) => !t.transfer).reduce((s, t) => s + t.valor, 0);
    let h = '<div class="muted small" style="padding:0 2px 4px">' + list.length + ' lançamentos · saldo do filtro <b class="' + (tot >= 0 ? 'pos' : '') + '">' + brl(tot) + '</b></div><div class="card" style="padding:4px 16px">'; let last = '';
    list.forEach((t) => { if (t.data !== last) { last = t.data; h += '<div class="day"><span>' + dm(t.data) + '</span></div>'; } h += txRow(t); });
    return h + '</div>';
  }
  function catChart() {
    const m = currentMonth(), q = view.q.trim().toLowerCase(), por = {};
    S.tx.forEach((t) => {
      if (view.periodo === 'mes' && E.ym(t.data) !== m) return;
      if (!E.isExpense(t) || (view.conta && t.conta !== view.conta)) return;
      if (q && !(t.nome + ' ' + (t.cat || '')).toLowerCase().includes(q)) return;
      const c = t.cat || 'Sem categoria'; por[c] = (por[c] || 0) - t.valor;
    });
    const rows = Object.entries(por).filter(([, v]) => v > 0.004).sort((x, y) => y[1] - x[1]);
    if (!rows.length) return '';
    const total = rows.reduce((s, [, v]) => s + v, 0), max = rows[0][1], shown = view.catAll ? rows : rows.slice(0, 5);
    const nm = view.periodo === 'mes' ? new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).toLocaleDateString('pt-BR', { month: 'long' }) : 'Todo o período';
    return '<div class="card cchart"><div class="row between" style="margin-bottom:6px"><b>' + esc(view.periodo === 'mes' ? nm.charAt(0).toUpperCase() + nm.slice(1) + '' : nm) + '</b><span class="muted small">por categoria</span></div>' +
      shown.map(([c, v]) => { const o = catObj(c), on = view.cat === c; return '<button class="cc-row' + (on ? ' on' : '') + '" data-act="catf" data-c="' + (on ? '' : esc(c)) + '"><span class="cc-ic" style="background:' + o.color + '">' + catIc(c) + '</span><span class="cc-b"><span class="cc-t"><b>' + esc(c) + '</b><b>' + brl(v) + '</b></span><span class="cc-bar"><i style="width:' + Math.max(2, v / max * 100).toFixed(1) + '%;background:' + o.color + '"></i></span></span></button>'; }).join('') +
      (rows.length > 5 ? '<button class="link" data-act="catAll" style="display:block;margin:8px auto 0">' + (view.catAll ? 'Mostrar menos' : 'Ver todas (' + rows.length + ')') + '</button>' : '') +
      '<div class="cc-tot"><span class="muted small">' + (view.periodo === 'mes' ? 'Saiu no mês' : 'Saiu no período') + '</span><b>' + brl(total) + '</b></div></div>';
  }
  function vTransacoes() {
    const usedCats = [...new Set(S.tx.map((t) => t.cat || 'Sem categoria'))].sort();
    if (!S.tx.length) return '<div class="card">' + cHead('list-bullets', 'transações') + '<p class="empty">nenhum lançamento ainda. envie um extrato, uma fatura ou um print, ou lance um gasto na mão.</p><div class="quick qgrid">' + quickBtn('pickExtrato', 'wallet', 'extrato da conta', 'excel, csv ou ofx') + quickBtn('pickFile', 'credit-card', 'fatura do cartão', 'excel, csv, ofx ou pdf') + quickBtn('pickPrint', 'image', 'print do celular', 'eu leio os lançamentos') + quickBtn('newExpense', 'receipt', 'lançar gasto') + '</div></div>';
    let h = '<div class="tbar"><input class="input" id="qIn" placeholder="Buscar lançamento" value="' + esc(view.q) + '">';
    h += '<div class="seg"><button class="' + (view.periodo === 'mes' ? 'on' : '') + '" data-act="periodo" data-v="mes">Mês</button><button class="' + (view.periodo === 'tudo' ? 'on' : '') + '" data-act="periodo" data-v="tudo">Tudo</button></div>';
    if (view.periodo === 'mes') h += monthNav();
    h += '</div>';
    h += '<div class="split sp-r"><div class="aside">' + catChart() + '</div><div class="mainc">';
    h += '<div class="chips">' + [['todas', 'Todas'], ['despesas', 'Despesas'], ['receitas', 'Receitas']].map(([k, l]) => '<button class="chip' + (view.tipo === k ? ' on' : '') + '" data-act="tipo" data-v="' + k + '">' + l + '</button>').join('') + '<button class="chip' + (view.conta === 'cc' ? ' on' : '') + '" data-act="conta" data-v="cc">Conta corrente</button><button class="chip' + (view.conta === 'cartao' ? ' on' : '') + '" data-act="conta" data-v="cartao">Cartão</button></div>';
    h += '<div class="chips"><button class="chip' + (!view.cat ? ' on' : '') + '" data-act="catf" data-c="">Todas as categorias</button>' + usedCats.map((c) => '<button class="chip' + (view.cat === c ? ' on' : '') + '" data-act="catf" data-c="' + esc(c) + '"><span class="dot" style="background:' + catObj(c).color + '"></span>' + esc(c) + '</button>').join('') + '</div>';
    h += '<div class="row between" style="padding:4px 2px 8px"><span></span><button class="link" data-act="selMode">' + (view.selMode ? 'Cancelar seleção' : 'Selecionar') + '</button></div>';
    return h + '<div id="txlist">' + txListHtml() + '</div></div></div>';
  }
  /* ----- Decidir ----- */
  function vDecidir() {
    const d = dec; let h = '';
    const pend = S.decisoes.filter((x) => x.status === 'pendente');
    if (d.step === 0) {
      const due = pend.filter((x) => x.seguir <= today()).sort((x, y) => decSkip.indexOf(x.id) - decSkip.indexOf(y.id) || (x.criada < y.criada ? -1 : 1));
      const later = pend.filter((x) => x.seguir > today());
      if (due.length) {
        const x = due[0], nm = { preciso: 'preciso mesmo', quero: 'quero muito', impulso: 'foi impulso' }[x.nec] || '';
        h += '<div class="row between" style="margin:4px 0 8px"><b style="font-size:19px">Para decidir hoje</b><span class="muted small">1 de ' + due.length + '</span></div><div class="segs">' + due.map((_, i) => '<i class="' + (i === 0 ? 'on' : '') + '"></i>').join('') + '</div>' +
          '<div class="card dq"><div class="row" style="gap:12px;margin-bottom:14px"><div class="dq-ic">' + ic('shopping-bag') + '</div><span class="muted">' + esc(x.item) + '</span></div><div class="dq-v"><small>R$</small> ' + esc(brl(x.preco).replace('R$', '').trim()) + '</div><p class="muted small" style="margin:6px 0 16px">você pediu para pensar em ' + dm(x.criada) + (nm ? ' · ' + nm : '') + '</p><b style="display:block;margin-bottom:10px">E agora?</b>' +
          '<button class="dq-opt dark" data-act="decStill" data-id="' + x.id + '"><span>Ainda quero</span><em>ver se cabe</em></button><button class="dq-opt" data-act="decBought" data-id="' + x.id + '"><span>Já comprei</span></button><button class="dq-opt" data-act="decDrop" data-id="' + x.id + '"><span>Desisti</span><em>boa decisão</em></button></div>' +
          '<div class="row between small muted" style="margin:4px 2px 10px"><span>' + (due.length > 1 ? 'Depois: ' + due.slice(1, 3).map((y) => esc(y.item)).join(' e ') : '') + '</span>' + (due.length > 1 ? '<button class="ul-l small" data-act="decSkip" data-id="' + x.id + '">Pular este</button>' : '') + '</div>';
      }
      if (later.length) h += '<p class="small muted" style="margin:0 2px 18px">Mais ' + later.length + ' pode esperar: <b style="color:var(--ink)">' + later.map((y) => esc(y.item) + ' (' + dm(y.seguir) + ')').join(', ') + '</b></p>';
      h += '<div class="card">' + cHead('sparkle', 'decidir · antes de comprar') + '<p class="muted small" style="margin-bottom:12px">Vou olhar seu mês, as parcelas que já estão por vir e dizer se cabe.</p><label class="f" style="margin-top:0">O que você quer comprar?</label><input class="input" id="dItem" placeholder="Ex.: tênis, fone, jaqueta" value="' + esc(d.item) + '"><div style="height:14px"></div><button class="btn" data-act="dNext">Continuar</button></div>';
    } else if (d.step === 1) {
      h += '<div class="card"><h2>' + esc(d.item) + '</h2><p class="mid" style="margin-bottom:12px">Quanto você precisa disso?</p>' +
        [['preciso', 'Preciso muito', 'Melhora meu dia a dia'], ['quero', 'Quero muito', 'Mas não é necessário nem urgente'], ['impulso', 'Compra impulsiva', 'Deu vontade agora']].map(([k, a, b]) => '<button class="opt' + (d.nec === k ? ' on' : '') + '" data-act="dNec" data-v="' + k + '"><b>' + a + '</b><span>' + b + '</span></button>').join('') + '</div>';
    } else if (d.step === 2) {
      h += '<div class="card"><h2>' + esc(d.item) + '</h2><label class="f" style="margin-top:0">Quanto custa?</label><input class="input" id="dPreco" inputmode="numeric" data-mask="money" placeholder="R$ 0,00" value="' + esc(d.preco) + '"><div style="height:14px"></div><button class="btn" data-act="dNext">Continuar</button></div>';
    } else if (d.step === 3) {
      h += '<div class="card"><h2>Como você vai pagar?</h2>' + [['avista', 'À vista', 'Sai tudo neste mês'], ['parcelado', 'Parcelado', 'Divido em parcelas'], ['sistema', 'Você decide', 'Escolho a forma que pesa menos']].map(([k, a, b]) => '<button class="opt' + (d.forma === k ? ' on' : '') + '" data-act="dForma" data-v="' + k + '"><b>' + a + '</b><span>' + b + '</span></button>').join('') + '</div>';
    } else if (d.step === 4) {
      h += '<div class="card"><h2>Parcelamento</h2><label class="f" style="margin-top:0">Quantas parcelas?</label><input class="input" id="dParc" inputmode="numeric" value="' + esc(d.parcelas) + '"><label class="f">Tem juros?</label><div class="seg">' + [['nao', 'Não'], ['sim', 'Sim'], ['nao-sei', 'Não sei']].map(([k, l]) => '<button class="' + (d.juros === k ? 'on' : '') + '" data-act="dJuros" data-v="' + k + '">' + l + '</button>').join('') + '</div><p class="muted small">Se houver juros ou você não souber, estimo com a taxa de parcelamento do cartão (5,99% a.m.).</p><div style="height:14px"></div><button class="btn" data-act="dCalc">Ver resultado</button></div>';
    } else if (d.step === 5 && d.res) {
      const r = d.res, lim = r.limitePct, pc = r.pctCom, ph = r.pctHoje, rd = (n) => Math.round(n);
      const sub = r.veredito === 'pode' ? 'Cabe com folga dentro da regra dos ' + lim + '%' : r.veredito === 'cabe' ? (r.passaRegra ? 'Cabe, mas passa da regra dos ' + lim + '%' : 'Cabe, mas chega perto da regra dos ' + lim + '%') : r.veredito === 'espere' ? 'Compra por impulso: durma sobre isso' : 'Passa da sua renda do mês';
      const forma = r.escolha ? (r.escolha.forma === 'avista' ? 'à vista' : r.escolha.n + 'x de ' + brl(r.escolha.mensal)) : '';
      const proximo = r.veredito === 'nao' ? 'Esta compra levaria seus gastos a ' + rd(pc) + '% da renda. Vale esperar, juntar antes ou parcelar em mais vezes.' : r.veredito === 'espere' ? r.texto : r.veredito === 'cabe' ? 'Neste mês seus gastos iriam a ' + rd(pc) + '% da renda: sobram só ' + Math.max(0, 100 - rd(pc)) + '% para guardar. Se preferir, junte antes.' : 'Neste mês seus gastos iriam a ' + rd(pc) + '% da renda. Pode comprar tranquila.';
      h += '<div class="row between" style="margin:2px 0 12px"><button class="back-l" data-act="dBack2">' + ic('back') + '<span>Voltar</span></button><span class="muted small">A resposta</span></div>';
      h += '<div class="card hero"><p class="muted small">' + esc(d.item) + ' de ' + brl(+d.preco) + ', ' + forma + '</p><div class="res-t serif">' + esc(r.titulo) + '</div><p class="res-s">' + esc(sub) + '</p><div class="rbar"><i style="width:' + Math.min(100, pc) + '%"></i><u style="left:' + Math.min(100, lim) + '%"></u></div><p class="muted small" style="margin-top:8px">' + rd(ph) + '% hoje → ' + rd(pc) + '% com a compra · limite ' + lim + '%</p></div>';
      if (ph >= lim * 0.85 || pc > lim) h += '<div class="alert-soft">Seu plano está ' + (ph >= lim ? 'apertado' : 'quase cheio') + ': ' + rd(ph) + '% da renda já tem destino.</div>';
      h += '<div class="card"><p class="muted small" style="margin-bottom:8px">Próximo passo</p><p class="next-t">' + esc(proximo) + '</p></div>';
      h += '<span class="ul-l">Mudar a compra</span><div class="pills" style="margin:10px 0 18px">' + [['preciso', 'Preciso mesmo'], ['quero', 'Quero muito'], ['impulso', 'Impulso']].map(([k, l]) => '<button class="pill' + (d.nec === k ? ' on' : '') + '" data-act="dNecRe" data-v="' + k + '">' + l + '</button>').join('') + '</div>';
      h += '<button class="ul-l" data-act="dHow">Como cheguei nisso</button>';
      if (d.how) h += '<div class="card" style="margin-top:10px"><div class="stack"><div class="row between"><span class="muted">Gasto do mês + parcelas + assinaturas + despesas</span><b>' + brl(r.base) + '</b></div>' + (r.usouJurosEstimado ? '<div class="row between"><span class="muted">Total estimado c/ juros</span><b>' + brl(r.escolha.total) + '</b></div>' : '') + '<div class="row between"><span class="muted">Com essa compra</span><b>' + brl(r.projetado) + '</b></div><div class="row between"><span class="muted">Seu limite do mês</span><b>' + brl(r.teto) + '</b></div><div class="row between"><span class="muted">Sobra</span><b class="' + (r.sobra < 0 ? 'orange' : 'pos') + '">' + brl(r.sobra) + '</b></div></div></div>';
      h += '<div class="stack" style="margin-top:18px"><button class="btn dark" data-act="dMeta">' + ic('target') + '<span>Virar meta</span></button><div class="pills" style="justify-content:center"><button class="pill" data-act="dSave" data-v="comprei">Vou comprar</button><button class="pill" data-act="dSave" data-v="amanha">Decidir amanhã</button><button class="pill" data-act="dSave" data-v="desisti">Desisti</button></div><button class="btn conferir" data-act="dReset">Voltar ao Decidir</button></div>';
    }
    if (d.step > 0 && d.step < 5) h += '<p style="text-align:center;margin:6px 0"><button class="link" data-act="dBack">Voltar</button></p>';
    const hist = S.decisoes.filter((x) => x.status !== 'pendente').slice(-5).reverse();
    if (d.step === 0 && hist.length) h += '<div class="card"><h2>Últimas decisões</h2>' + hist.map((x) => '<div class="row between" style="padding:8px 0"><span>' + esc(x.item) + '</span><span class="small muted">' + ({ comprei: 'comprou', desisti: 'desistiu', ainda: 'ainda quer' }[x.status] || x.status) + ' · ' + brl(x.preco) + '</span></div>').join('') + '</div>';
    return h;
  }

  /* ----- Seções extras ----- */
  const back = () => '';
  function vParcelas() {
    const Pp = E.parcelamentos(S, today()); const nb = '<button class="btn" data-act="parcNew" style="margin-bottom:12px">Nova parcela</button>';
    if (!Pp.length) return back() + nb + '<div class="empty">' + illo('calendar') + 'Nenhum parcelamento em andamento.<br>Adicione na mão ou envie a fatura do cartão.</div>';
    const total = Pp.reduce((s, p) => s + p.restanteTotal, 0); const start = E.addMonths(E.ym(today()), 0); const comp = E.compromissosPorMes(Pp, Pp.reduce((m, p) => (p.meses[0] < m ? p.meses[0] : m), Pp[0].meses[0]), 8);
    let h = back() + nb + '<div class="split sp-l"><div><div class="card hero"><h2>Ainda vai pagar</h2><div class="big">' + brl(total) + '</div><p class="muted small">em ' + Pp.length + ' parcelamentos</p></div>';
    h += '<div class="card"><h2>Mês a mês</h2>' + Object.entries(comp).filter(([, v]) => v > 0).map(([m, v]) => '<div class="row between" style="padding:6px 0"><span class="cap">' + esc(E.monthLabel(m)) + '</span><b class="money">' + brl(v) + '</b></div>').join('') + '</div>';
    h += '</div><div>';
    h += '<div class="card"><h2>Em andamento</h2>' + Pp.map((p) => '<div data-act="parcEdit" data-k="' + esc(p.key) + '" style="padding:10px 0;border-bottom:1px solid var(--line);cursor:pointer"><div class="row between"><b>' + esc(p.nome) + '</b><span class="money">' + brl(p.valor) + '</span></div><div class="muted small" style="margin:2px 0 6px">Parcela ' + p.n + ' de ' + p.de + ' · faltam ' + p.restantes + ' (' + brl(p.restanteTotal) + ')</div><div class="bar"><i style="width:' + (p.n / p.de * 100) + '%"></i></div><div class="chips" style="margin-top:8px">' + p.meses.map((m) => '<span class="chip" style="padding:4px 10px;font-size:12px">' + m.slice(5) + '/' + m.slice(2, 4) + '</span>').join('') + '</div></div>').join('') + '</div>';
    return h + '</div></div>';
  }
  function vRecorrentes() {
    const L = (S.assinaturas || []).slice().sort((x, y) => (y.imp || 2) - (x.imp || 2) || (x.dia || 0) - (y.dia || 0));
    const tot = L.reduce((s, i) => s + (+i.valor || 0), 0);
    let h = back() + '<button class="btn" data-act="subNew" style="margin-bottom:12px">Nova assinatura</button>';
    if (!L.length) return h + '<div class="empty">' + illo('calendar') + 'Adicione suas assinaturas (streaming, apps, planos).<br>Aqui é só para o seu controle: não entra na conta do orçamento.</div>';
    h += '<div class="split sp-l"><div><div class="card hero"><h2>Assinaturas</h2><div class="big">' + brl(tot) + '</div><p class="muted small">por mês · ' + brl(tot * 12) + ' por ano</p></div>';
    h += '</div><div>';
    h += '<div class="card" style="padding:4px 16px">' + L.map((i) => '<div class="tx" data-act="subEdit" data-id="' + i.id + '"><div class="ic" style="background:' + catObj('Assinaturas').color + '22;color:' + catObj('Assinaturas').color + '">' + catIc('Assinaturas') + '</div><div class="mid-col"><div class="nm">' + esc(i.nome) + '</div><div class="muted small">' + (i.forma === 'pix' ? 'PIX' : 'Cartão') + ' · todo dia ' + i.dia + ' · ' + '⭐'.repeat(i.imp || 2) + '</div></div><div class="money">' + brl(i.valor) + '<div class="muted small" style="text-align:right;font-weight:400">por mês</div><div class="muted" style="text-align:right;font-weight:400;font-size:12px;opacity:.85;margin-top:1px">' + brl(i.valor * 12) + ' por ano</div></div></div>').join('') + '</div>';
    return h + '</div></div>';
  }
  const SAIDAS = { cc: 'Conta corrente', cartao: 'Cartão de crédito', outra: 'Outra fonte' };
  function vDespesas() {
    const m = currentMonth(), cm = E.contasDoMes(S, m), nomeMes = E.monthLabel(m).split(' de ')[0];
    let h = monthNav() + '<button class="btn" data-act="ctNew" style="margin-bottom:12px">Nova despesa</button>';
    if (!cm.rows.length) return h + '<div class="empty">' + illo('calendar') + 'Cadastre suas contas do mês: aluguel, luz, internet, mensalidades.<br>É só para você acompanhar e marcar o que já pagou.</div>';
    const pct = cm.total ? cm.pago / cm.total * 100 : 0;
    h += '<div class="card hero"><div class="row between small muted"><span>Despesas de ' + esc(nomeMes) + '</span><span>' + Math.round(pct) + '% pago</span></div><div style="margin:8px 0 12px">' + bigMoney(cm.total) + '</div><div class="bar ok"><i style="width:' + Math.min(100, pct) + '%"></i></div><div class="row between small muted" style="margin-top:10px"><span>Pago ' + brl0(cm.pago) + '</span><span>Falta pagar ' + brl0(cm.falta) + '</span></div></div>';
    h += '<div class="cols2">';
    [['fixa', 'Despesas fixas'], ['variavel', 'Despesas variáveis']].forEach(([tp, titulo]) => {
      const L = cm.rows.filter((r) => (r.tipo || 'fixa') === tp).sort((x, y) => (x.dia || 99) - (y.dia || 99) || y.valor - x.valor); if (!L.length) return;
      const sub = L.filter((r) => r.saida !== 'outra').reduce((s, r) => s + r.valor, 0);
      h += '<div><div class="row between" style="margin:14px 2px 8px"><b>' + titulo + '</b><span class="muted small">' + brl0(sub) + '</span></div><div class="card" style="padding:4px 16px">' + L.map((r) => '<div class="tx"><button class="chk' + (r.pago ? ' on' : '') + '" data-act="ctPago" data-id="' + r.id + '" aria-label="Marcar como pago">' + (r.pago ? ic('check') : '') + '</button><div class="mid-col" data-act="ctEdit" data-id="' + r.id + '"><div class="nm"' + (r.pago ? ' style="opacity:.6"' : '') + '>' + esc(r.nome) + '</div><div class="muted small">' + SAIDAS[r.saida || 'cc'] + (r.dia ? ' · dia ' + r.dia : '') + '</div></div><div class="money" data-act="ctEdit" data-id="' + r.id + '">' + brl(r.valor) + '</div></div>').join('') + '</div></div>';

    });
    return h + '</div>';
  }
  const ring = (pct, size, sw, col) => { const r = (size - sw) / 2, c = 2 * Math.PI * r, p = Math.min(100, Math.max(0, pct)); return '<svg class="rg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '"><circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="var(--line)" stroke-width="' + sw + '"/><circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="' + (col || 'var(--accent)') + '" stroke-width="' + sw + '" stroke-linecap="round" stroke-dasharray="' + (c * p / 100).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 ' + size / 2 + ' ' + size / 2 + ')"/></svg>'; };
  const imgStyle = (m) => m.img ? ' style="background-image:url(' + m.img + ')"' : '';
  function vMetas() {
    const M = S.metas; let h = '';
    if (!M.length) return '<button class="btn" data-act="metaNew" style="margin-bottom:12px">Nova meta</button><div class="empty">' + illo('target') + 'Crie uma meta com valor, prazo e uma foto.<br>Eu aviso se você está no ritmo.</div>';
    const tAtual = M.reduce((s, m) => s + (+m.atual || 0), 0), tAlvo = M.reduce((s, m) => s + m.alvo, 0), pct = tAlvo ? tAtual / tAlvo * 100 : 0;
    const abertas = M.filter((m) => (+m.atual || 0) < m.alvo), mensal = abertas.reduce((s, m) => s + E.metaMensal(m, today()).mensal, 0);
    const prox = abertas.slice().sort((x, y) => (x.data < y.data ? -1 : 1))[0];
    h += '<div class="card hero"><div class="row" style="gap:16px;align-items:center"><div class="rg-w">' + ring(pct, 104, 11) + '<b>' + Math.round(pct) + '%</b></div><div><p class="muted">Guardado nas metas</p><div class="big" style="font-size:38px">' + brl0(tAtual) + '</div><p class="small">de ' + brl0(tAlvo) + '</p>' + (mensal ? '<p class="muted small" style="margin-top:6px">' + brl0(mensal) + ' por mês</p>' : '') + '</div></div>' +
      (prox ? '<button class="prox" data-act="metaEdit" data-id="' + prox.id + '"><span class="th"' + imgStyle(prox) + '>' + (prox.img ? '' : ic('target')) + '</span><span class="grow"><small class="muted">Próxima a chegar</small><b>' + esc(prox.nome) + ' · ' + prox.data.slice(5) + '/' + prox.data.slice(0, 4) + '</b></span>' + ic('caret-right') + '</button>' : '') + '</div>';
    h += '<div class="stories">' + M.map((m) => { const p = Math.min(100, (m.atual || 0) / m.alvo * 100); return '<button class="story" data-act="metaEdit" data-id="' + m.id + '"><span class="sc">' + ring(p, 92, 3) + '<span class="si"' + imgStyle(m) + '>' + (m.img ? '' : ic('target')) + '</span></span><b>' + esc(m.nome.split(' ')[0]) + '</b><small class="muted">' + Math.round(p) + '%</small></button>'; }).join('') + '<button class="story" data-act="metaNew"><span class="sc plus">' + ic('plus') + '</span><b>Nova</b><small class="muted">meta</small></button></div>';
    h += '<div class="mgrid">' + M.map((m) => { const c = E.metaMensal(m, today()), st = E.metaStatus(m, today()), p = Math.min(100, (m.atual || 0) / m.alvo * 100);
      return '<div class="mcard"><div class="cover' + (m.img ? '' : ' none') + '"' + imgStyle(m) + ' data-act="metaEdit" data-id="' + m.id + '">' + (m.img ? '' : '<span class="cv-ic">' + ic('target') + '</span>') + '<button class="dots" data-act="metaEdit" data-id="' + m.id + '" aria-label="Editar">' + ic('dots-three') + '</button><div class="cv-b"><b>' + esc(m.nome) + '</b><span class="stt ' + st.key + '"><i></i>' + st.label + '</span></div></div>' +
        '<div class="mb" data-act="metaEdit" data-id="' + m.id + '"><div><div class="mv"><small>R$</small>' + Math.round(m.atual || 0).toLocaleString('pt-BR') + '</div><p class="muted small">guardados de ' + brl0(m.alvo) + '</p><p class="muted small">' + (st.key === 'done' ? 'Meta atingida' : brl0(c.mensal) + ' por mês · até ' + m.data.slice(5) + '/' + m.data.slice(0, 4)) + '</p>' + (st.falta > 0 ? '<p class="small" style="margin-top:4px;color:var(--' + (st.key === 'bad' ? 'bad' : 'warn') + ')">Deveria ter ' + brl0(st.esperado) + ' hoje</p>' : '') + '</div><div class="rg-w sm">' + ring(p, 64, 7) + '<b>' + Math.round(p) + '%</b></div></div></div>'; }).join('') + '</div>';
    return h;
  }
  function vReserva() {
    const alvo = +S.settings.reservaAlvo || 0, tenho = +S.settings.reservaAtual || 0, pct = alvo ? Math.min(100, tenho / alvo * 100) : 0;
    return back() + '<div class="split"><div class="card hero"><div class="row between small muted"><span>Reserva de emergência</span><span>' + (alvo ? brl0(alvo) : 'sem meta') + '</span></div><div style="margin:8px 0 14px">' + bigMoney(tenho) + ' <span class="muted">guardados</span></div><div class="bar"><i style="width:' + pct + '%"></i></div><div class="row between small muted" style="margin-top:10px"><span>' + (alvo ? (tenho >= alvo ? 'Meta atingida' : 'Faltam ' + brl0(alvo - tenho)) : 'Defina uma meta abaixo') + '</span><span>' + Math.round(pct) + '%</span></div></div>' +
      '<div class="card"><h2>Meus valores</h2><label class="f" style="margin-top:0">Meta da reserva</label><input class="input" id="resAlvo" inputmode="numeric" data-mask="money" placeholder="R$ 0,00" value="' + fmtIn(alvo) + '"><label class="f">Quanto tenho guardado</label><input class="input" id="resAtual" inputmode="numeric" data-mask="money" placeholder="R$ 0,00" value="' + fmtIn(tenho) + '"><div style="height:14px"></div><button class="btn" data-act="saveReserva">Salvar</button></div></div>';
  }
  function vAjustes() {
    const s = S.settings;
    return back() + '<div class="masonry"><div class="card"><h2>Orçamento</h2><label class="f" style="margin-top:0">Renda mensal</label><input class="input" id="aRenda" inputmode="numeric" data-mask="money" value="' + (s.renda ? fmtIn(s.renda) : '') + '"><label class="f">Limite de gasto (% da renda)</label><input class="input" id="aLim" inputmode="numeric" value="' + s.limitePct + '"><div style="height:14px"></div><button class="btn" data-act="saveAjustes">Salvar</button></div>' +
      '<div class="card" style="padding:4px 16px"><button class="menu-item" data-act="importsMgr"><b>Arquivos enviados</b><span class="muted">›</span></button><button class="menu-item" data-act="catsMgr"><b>Categorias</b><span class="muted">›</span></button><button class="menu-item" data-act="exportBk"><b>Exportar backup</b><span class="muted">›</span></button><button class="menu-item" data-act="importBk"><b>Importar backup (do Fintrack antigo ou daqui)</b><span class="muted">›</span></button><button class="menu-item" data-act="novidades"><b>O que tem de novo</b><span class="muted">›</span></button></div>' +
      '<button class="btn danger" data-act="wipe">Apagar todos os dados</button></div>';
  }

  /* ---------- bottom sheet ---------- */
  function openSheet(html) { const sh = $('sheet'); if (!sh) return; sh.innerHTML = html; $('sheetWrap').hidden = false; sh.scrollTop = 0; }
  function closeSheet() { const w = $('sheetWrap'); if (!w) return; w.hidden = true; $('sheet').innerHTML = ''; editingId = null; }
  function goto(name) { if (CTX && CTX.embed) { view.name = 'ajustes'; render(); return; } if (name === 'decidir' || name === 'ajustes') name = 'resumo'; view.name = name; view.selMode = false; view.sel.clear(); const h = '#fin' + (name === 'resumo' ? '' : '/' + name); if (location.hash === h) { render(); window.scrollTo(0, 0); } else location.hash = h; }
  function toastMsg(m) { const t = $('toast'); if (!t) return; t.textContent = m; t.hidden = false; clearTimeout(toastMsg.t); toastMsg.t = setTimeout(() => { t.hidden = true; }, 3200); }
  const NEWCOLORS = ['#e0925a', '#6f9fd1', '#9c85d6', '#d97a8e', '#5fb3a3', '#c9a24a', '#7f8fe0', '#c27aa8'];
  function catList() {
    const cnt = {}; S.tx.forEach((t) => { if (t.cat) cnt[t.cat] = (cnt[t.cat] || 0) + 1; });
    const hide = ['A conferir', 'Transferência'];
    return S.cats.map((c, i) => ({ c, i })).filter((x) => !hide.includes(x.c.name))
      .sort((a, b) => (a.c.name === 'Outros') - (b.c.name === 'Outros') || (cnt[b.c.name] || 0) - (cnt[a.c.name] || 0) || a.i - b.i).map((x) => x.c);
  }
  const catChips = (sel, act) => '<div class="tiles">' + catList().map((c) => '<button class="tile' + (sel === c.name ? ' on' : '') + '" data-act="' + act + '" data-c="' + esc(c.name) + '"><span class="ti" style="background:' + c.color + '22;color:' + c.color + '">' + catIc(c.name) + '</span><span class="tl">' + esc(c.name) + '</span></button>').join('') +
    '<button class="tile new" data-act="catOther" data-next="' + act + '"><span class="ti" style="background:var(--line);color:var(--muted)">' + ic('plus') + '</span><span class="tl">Outra</span></button></div><div id="catOtherBox"></div>';
  const sheetHead = (title, backAct) => '<div class="sh">' + (backAct === null ? '<span></span>' : '<button class="sh-btn" data-act="' + (backAct || 'closeSheet') + '">' + ic('back') + '<span>Voltar</span></button>') + '<b class="sh-t">' + esc(title) + '</b><button class="sh-x" data-act="closeSheet" aria-label="Fechar">' + ic('x') + '</button></div>';

  function sheetPlus() {
    const o = (act, icn, t, d) => '<button class="opt row-opt" data-act="' + act + '"><span class="ti">' + ic(icn) + '</span><span><b>' + t + '</b><span class="sub">' + d + '</span></span></button>';
    openSheet(sheetHead('Adicionar', null) + o('newExpense', 'receipt', 'Lançar gasto', 'Registre um gasto da conta ou do cartão em segundos') + o('newIncome', 'coins', 'Lançar receita', 'Salário, Pix recebido, entradas na conta corrente') + o('saldoEdit', 'wallet', 'O que tenho na conta', 'Informe o saldo atual da conta corrente') + o('pickPrint', 'image', 'Print do celular', 'Tire um print do app do banco (cartão ou conta) e eu leio os lançamentos') + o('pickExtrato', 'wallet', 'Extrato da conta corrente', 'Excel, CSV ou OFX do extrato do banco') + o('pickFile', 'file-arrow-up', 'Fatura do cartão', 'Excel, CSV, OFX ou PDF da fatura') + o('importsMgr', 'list', 'Arquivos enviados', 'Ver e desfazer envios anteriores') + o('rendaEdit', 'coins', 'Renda mensal', 'Para eu calcular quanto você ainda pode gastar no mês') + o('importBk', 'file-arrow-up', 'Importar backup do Fintrack', 'Traga seus dados do Fintrack antigo (arquivo de backup)'));
  }
  function sheetIncome() {
    openSheet(sheetHead('Nova receita', 'plus') + '<div class="item-card"><span class="il">Quanto entrou?</span><input class="bare big-in" id="iVal" inputmode="numeric" data-mask="money" placeholder="R$ 0,00"><input class="bare nm-in" id="iNome" placeholder="Descrição, ex.: salário, Pix da Bia"><div class="pills"><span class="pill on" style="pointer-events:none">Conta corrente</span><input class="pill dt" id="iData" type="date" value="' + today() + '"></div></div><div style="height:16px"></div><button class="btn" data-act="saveIncome">Lançar receita</button>');
    setTimeout(() => { const i = $('iVal'); if (i) i.focus(); }, 250);
  }
  let expCat = '', expConta = 'cartao';
  function sheetExpense() {
    expCat = ''; expConta = 'cartao';
    openSheet(sheetHead('Novo gasto', 'plus') + '<div class="item-card"><span class="il">Quanto foi?</span><input class="bare big-in" id="eVal" inputmode="numeric" data-mask="money" placeholder="R$ 0,00"><input class="bare nm-in" id="eNome" placeholder="Descrição, ex.: almoço, Uber"><div class="pills" id="eConta"><button class="pill on" data-act="eConta" data-v="cartao">Cartão de crédito</button><button class="pill" data-act="eConta" data-v="cc">Conta corrente</button><input class="pill dt" id="eData" type="date" value="' + today() + '"></div></div>' +
      '<div class="q-row"><b>Isso é o quê?</b></div><div id="eCats">' + catChips('', 'eCat') + '</div><div style="height:16px"></div><button class="btn" data-act="saveExpense">Lançar gasto</button>');
    setTimeout(() => { const i = $('eVal'); if (i) i.focus(); }, 250);
  }
  function sheetEdit(t) {
    editingId = t.id; const tipo0 = t.transfer ? 'transf' : (t.valor > 0 || E.isIncome(t)) ? 'rec' : 'desp'; sheet_x = { cat: t.cat, conta: t.conta, tipo: tipo0, tipo0 };
    openSheet(sheetHead('Editar lançamento') + '<div class="item-card"><span class="il">Nome</span><input class="bare nm-in" id="xNome" value="' + esc(t.nome) + '"><span class="il" style="display:block;margin-top:10px">Valor</span><input class="bare big-in" id="xVal" inputmode="numeric" data-mask="money" value="' + fmtIn(Math.abs(t.valor)) + '"><div class="seg" id="xTipos" style="margin:12px 0"><button class="' + (sheet_x.tipo === 'desp' ? 'on' : '') + '" data-act="xTipo" data-v="desp">Despesa</button><button class="' + (sheet_x.tipo === 'rec' ? 'on' : '') + '" data-act="xTipo" data-v="rec">Receita</button><button class="' + (sheet_x.tipo === 'transf' ? 'on' : '') + '" data-act="xTipo" data-v="transf">Transferência</button></div><div class="pills"><button class="pill' + (t.conta === 'cartao' ? ' on' : '') + '" data-act="xConta" data-v="cartao">Cartão</button><button class="pill' + (t.conta === 'cc' ? ' on' : '') + '" data-act="xConta" data-v="cc">Conta corrente</button><input class="pill dt" id="xData" type="date" value="' + t.data + '"></div></div>' +
      '<div class="q-row"><b>Isso é o quê?</b></div><div id="xCats">' + catChips(t.cat, 'xCat') + '</div><label class="row small" style="margin:14px 0 0"><input type="checkbox" id="xLearn" checked> Lembrar para lançamentos parecidos</label><div style="height:14px"></div><div class="stack"><button class="btn" data-act="saveEdit">Salvar</button><button class="btn danger" data-act="delTx">Excluir</button></div>');
  }
  let sheet_x = { cat: null, conta: 'cartao' };

  /* ---------- "Isso é o quê?" ---------- */
  let askTotal = 0, askAll = false;
  function pendingKeys() {
    const seen = {}; S.tx.filter((t) => !t.cat || (askAll && t.cat === 'A conferir')).forEach((t) => { const k = E.ruleKey(t.nomeOrig || t.nome); (seen[k] = seen[k] || []).push(t); });
    return Object.entries(seen).map(([k, arr]) => ({ k, arr })).sort((a, b) => b.arr.length - a.arr.length);
  }
  function maybeAsk(force, all) { askAll = !!all; const q = pendingKeys(); if (q.length && (force || !S.dismissed[today()])) { askQueue = q.map((x) => x.k); askTotal = q.length; showAsk(); } }
  function showAsk() {
    const q = pendingKeys().filter((x) => askQueue.includes(x.k)); if (!q.length) { closeSheet(); render(); return; }
    const cur = q[0], t = cur.arr[0], total = Math.max(askTotal, q.length), idx = total - q.length + 1;
    openSheet(sheetHead('Extrato ou fatura') + '<div class="prog"><div class="bar"><i style="width:' + (idx / total * 100) + '%"></i></div><span class="small muted">' + idx + ' de ' + total + '</span></div>' +
      '<div class="item-card"><div class="it-name">' + esc(t.nome) + '</div><div class="it-sub">' + brl(Math.abs(t.valor)) + '. O que é?' + (cur.arr.length > 1 ? ' <span class="muted">· e mais ' + (cur.arr.length - 1) + ' parecido(s)</span>' : '') + '</div><div class="pills"><span class="pill">' + (t.conta === 'cartao' ? 'Cartão de crédito' : t.valor > 0 ? 'Entrada' : 'Débito') + '</span><span class="pill plain">' + dm(t.data) + '</span></div></div>' +
      '<div class="q-row"><b>Isso é o quê?</b><button class="help" data-act="askHelp" aria-label="Ajuda">?</button></div>' + catChips('', 'askCat') + '<div style="height:16px"></div><button class="btn conferir" data-act="askConferir">Não sei · fica “A conferir”</button>');
    sheet_ask = cur;
  }
  let sheet_ask = null;
  function askApply(cat) { if (!sheet_ask) return; E.learn(S, sheet_ask.arr[0], cat); askQueue = askQueue.filter((k) => k !== sheet_ask.k); save(); showAsk(); }

  /* ---------- importação ---------- */
  const LIBS = { xlsx: ['XLSX', 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'], pdf: ['pdfjsLib', 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'] }, libP = {};
  function lib(n) {
    const [g, url] = LIBS[n]; if (window[g]) return Promise.resolve();
    return (libP[n] = libP[n] || new Promise((ok, no) => { const el = document.createElement('script'); el.src = url; el.onload = () => ok(); el.onerror = () => { delete libP[n]; no(new Error('Não consegui carregar o leitor de arquivos. Confira a internet e tente de novo.')); }; document.head.appendChild(el); }));
  }
  async function readFileLines(file, kind) {
    const name = file.name.toLowerCase();
    if (name.endsWith('.pdf')) {
      await lib('pdf');
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const doc = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise; const pages = [];
      for (let i = 1; i <= doc.numPages; i++) { const pg = await doc.getPage(i); const vp = pg.getViewport({ scale: 1 }); const tc = await pg.getTextContent(); pages.push({ width: vp.width, items: tc.items.map((it) => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width })) }); }
      if (kind === 'cc') throw new Error('Extrato em PDF não é suportado. No app do Itaú, baixe o extrato em Excel, OFX ou CSV.');
      const r = P.parseItauCardPages(pages);
      if (!r.lancamentos.length || !r.resumo.total) throw new Error('Não reconheci essa fatura. Se puder, envie o arquivo da fatura em CSV ou o PDF original do Itaú.');
      const iso = (s) => s ? s.slice(6) + '-' + s.slice(3, 5) + '-' + s.slice(0, 2) : null;
      return { lines: r.lancamentos, source: 'fatura', meta: { vencimento: r.resumo.vencimento, vencimentoISO: iso(r.resumo.vencimento), fechamentoISO: iso(r.resumo.fechamento), total: r.resumo.total, limite: r.resumo.limite }, check: Math.abs(r.resumo.somaLancamentos - r.resumo.total) < 0.02 };
    }
    if (/\.(xls|xlsx)$/.test(name)) {
      await lib('xlsx');
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' }); const sh = wb.Sheets['Lançamentos'] || wb.Sheets[wb.SheetNames[0]];
      const rowsX = XLSX.utils.sheet_to_json(sh, { header: 1, raw: true }); const fx = P.parseItauFaturaXLS(rowsX);
      if (fx && fx.lancamentos.length) { if (kind === 'cc') throw new Error('Esse arquivo é uma fatura de cartão. Envie por “Fatura do cartão”.'); return { lines: fx.lancamentos, source: 'fatura', meta: fx.meta, check: true }; }
      if (kind === 'cartao') throw new Error('Esse arquivo parece ser extrato de conta, não fatura. Envie por “Extrato da conta corrente”.');
      const r = P.parseItauXLS(rowsX, new Date());
      if (!r.transacoes.length) throw new Error('Não encontrei lançamentos nesse Excel.');
      return { lines: r.transacoes, source: 'extrato' };
    }
    const buf = await file.arrayBuffer(); let txt; try { txt = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (_) { txt = new TextDecoder('windows-1252').decode(buf); }
    const lines = name.endsWith('.ofx') ? P.parseOFX(txt) : P.parseCSV(txt, { card: kind ? kind === 'cartao' : /fatura|cart[aã]o|invoice/.test(name) });
    if (!lines.length) throw new Error('Não achei lançamentos nesse arquivo. Primeira linha: “' + txt.split(/\r?\n/).filter(Boolean)[0].slice(0, 80) + '”. Me mande esse trecho que eu ajusto.');
    if (name.endsWith('.ofx') && kind === 'cartao') lines.forEach((l) => { l.origem = 'cartao'; });
    lines.forEach((l) => { l.nome = fixMoji(l.nome); });
    return { lines, source: lines[0].origem === 'cartao' ? 'fatura' : 'extrato' };
  }

  /* ---------- prints do celular (OCR) ---------- */
  let prints = [], printGroups = [], tessW = null, pickKind = null;
  function loadTess() {
    return new Promise((ok, no) => {
      if (window.Tesseract) return ok();
      const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/tesseract.js/5.1.1/tesseract.min.js';
      s.onload = () => ok(); s.onerror = () => no(new Error('Não consegui baixar o leitor de imagens. Confira a internet e tente de novo.')); document.head.appendChild(s);
    });
  }
  function ocrBusy(msg, pct) {
    openSheet(sheetHead('Lendo prints', null) + '<div class="item-card" style="text-align:center"><div class="it-name">' + esc(msg) + '</div><div class="prog" style="margin:14px 0 4px"><div class="bar"><i style="width:' + Math.round((pct || 0) * 100) + '%"></i></div></div><p class="muted small">Na primeira vez baixa um pacote de idioma (cerca de 1,5 MB). Depois fica guardado.</p></div>');
  }
  async function handlePrints(files) {
    closeSheet(); printGroups = []; prints = [];
    try {
      ocrBusy('Preparando leitor…', 0.02); await loadTess();
      let cur = { i: 0, n: files.length };
      if (!tessW) tessW = await Tesseract.createWorker('por', 1, { langPath: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/por/4.0.0_best_int', logger: (m) => { if (m.status === 'recognizing text') ocrBusy('Lendo print ' + (cur.i + 1) + ' de ' + cur.n + '…', (cur.i + m.progress) / cur.n); else if (/load|init/.test(m.status)) ocrBusy('Preparando leitor…', 0.05); } });
      for (let i = 0; i < files.length; i++) {
        cur.i = i; ocrBusy('Lendo print ' + (i + 1) + ' de ' + files.length + '…', i / files.length);
        const { data } = await tessW.recognize(files[i]);
        const r = OCRP.parsePrint(data.text, today());
        const g = printGroups.length; printGroups.push({ tipo: r.tipo, found: r.itens.length });
        r.itens.forEach((it) => { it.id = E.uid(); it.g = g; it.ja = jaExiste(it); if (it.ja) it.incluir = false; prints.push(it); });
      }
      if (!prints.length) { closeSheet(); toastMsg('Não encontrei lançamentos nesse print. Tente um print mais nítido, só com a lista.'); return; }
      showPrints();
    } catch (e) { closeSheet(); tessW = null; toastMsg(e.message || 'Não consegui ler o print.'); }
  }
  function jaExiste(it) {
    const k = E.ruleKey(it.nome).slice(0, 5);
    return S.tx.some((t) => t.origem !== 'manual' && t.conta === it.conta && t.data === it.data && Math.abs(Math.abs(t.valor) - it.valorAbs) < 0.005 && E.ruleKey(t.nomeOrig || t.nome).slice(0, 5) === k);
  }
  function prSetConta(it, conta) { it.conta = conta; it.receita = conta === 'cc' && !it.neg && !it.transfer; }
  function showPrints() {
    const keep = $('sheet').scrollTop;
    const nm = { cartao: 'Cartão de crédito', cc: 'Conta corrente' };
    let h = sheetHead('Conferir lançamentos', null) + '<p class="muted small" style="margin:0 0 12px">Confira de onde vem cada lançamento. Depois eu pergunto a categoria dos que ainda não conheço.</p>';
    printGroups.forEach((g, gi) => {
      const its = prints.filter((x) => x.g === gi);
      h += '<div class="q-row"><b>Print ' + (gi + 1) + ' · esse print é de onde?</b></div><div class="seg"><button class="' + (g.tipo === 'cc' ? 'on' : '') + '" data-act="prGrp" data-g="' + gi + '" data-v="cc">Conta corrente</button><button class="' + (g.tipo === 'cartao' ? 'on' : '') + '" data-act="prGrp" data-g="' + gi + '" data-v="cartao">Cartão</button></div>';
      if (!its.length) h += '<p class="muted small">Nenhum lançamento reconhecido neste print.</p>';
      its.forEach((it) => {
        h += '<div class="item-card" style="margin-bottom:10px;padding:14px' + (it.incluir ? '' : ';opacity:.55') + '"><div style="display:flex;gap:12px;align-items:center"><button class="chk' + (it.incluir ? ' on' : '') + '" data-act="prTog" data-id="' + it.id + '" aria-label="Incluir">' + (it.incluir ? ic('check') : '') + '</button><div style="flex:1;min-width:0"><input class="bare nm-in" data-pnome="' + it.id + '" value="' + esc(it.nome) + '" style="margin:0"><div class="small muted">' + dm(it.data) + (it.ja ? ' · já lançado' : '') + (it.fatura ? ' · pagamento de fatura' : it.transfer ? ' · investimento' : '') + '</div></div><b class="' + (it.receita ? 'pos' : '') + '">' + (it.receita ? '+' : '-') + brl(it.valorAbs) + '</b></div>' +
          '<div class="seg" style="margin:12px 0 0"><button class="' + (it.conta === 'cc' ? 'on' : '') + '" data-act="prConta" data-id="' + it.id + '" data-v="cc">' + nm.cc + '</button><button class="' + (it.conta === 'cartao' ? 'on' : '') + '" data-act="prConta" data-id="' + it.id + '" data-v="cartao">Cartão</button></div>' +
          (it.conta === 'cc' && !it.transfer ? '<div class="seg" style="margin:6px 0 0"><button class="' + (!it.receita ? 'on' : '') + '" data-act="prSinal" data-id="' + it.id + '" data-v="0">Saída</button><button class="' + (it.receita ? 'on' : '') + '" data-act="prSinal" data-id="' + it.id + '" data-v="1">Entrada</button></div>' : '') + '</div>';
      });
    });
    const n = prints.filter((x) => x.incluir).length;
    h += '<div style="height:6px"></div><button class="btn" data-act="prSave"' + (n ? '' : ' disabled') + '>Importar ' + n + ' lançamento' + (n === 1 ? '' : 's') + '</button><p class="muted small" style="text-align:center;margin-top:10px">Leitura de imagem pode errar nomes e valores. Corrija o que precisar antes de importar.</p>';
    $('sheet').innerHTML = h; $('sheetWrap').hidden = false; $('sheet').scrollTop = keep;
  }
  function prSave() {
    const sel = prints.filter((x) => x.incluir); if (!sel.length) return;
    const lines = sel.map((it) => ({ data: it.data, nome: it.nome.trim() || 'Lançamento', valor: it.receita ? it.valorAbs : -it.valorAbs, origem: it.conta, transferenciaFatura: !!it.fatura, investimento: it.transfer && !it.fatura }));
    const res = E.importLines(S, lines, 'print', null); logImport('Print do celular', lines.every((l) => l.origem === 'cartao') ? 'cartao' : 'cc', res);
    prints = []; printGroups = []; save(); closeSheet(); view.month = null; render();
    toastMsg('Print: ' + res.novos + ' novo' + (res.novos === 1 ? '' : 's') + (res.mesclados ? ', ' + res.mesclados + ' mesclado(s) com seus lançamentos' : '') + (res.duplicados ? ', ' + res.duplicados + ' já existia(m)' : ''));
    maybeAsk(true);
  }
  /* ---------- histórico de arquivos enviados / desfazer ---------- */
  function logImport(nome, kind, res) {
    S.imports = (S.imports || []).concat([{ id: E.uid(), nome, em: Date.now(), kind, ids: res.ids, snaps: res.snaps, fat: res.fat, mesclados: res.mesclados, duplicados: res.duplicados }]).slice(-30);
  }
  function legacyGroups() {
    const known = new Set(); (S.imports || []).forEach((i) => i.ids.forEach((x) => known.add(x)));
    const g = {}; S.tx.forEach((t) => { if (['fatura', 'extrato', 'print'].includes(t.origem) && !known.has(t.id)) { const k = t.origem + '|' + t.conta + '|' + (t.fat ? 'F' : 'S') + (t.fat || t.data.slice(0, 7)); (g[k] = g[k] || []).push(t.id); } });
    return Object.entries(g).map(([k, ids]) => { const [o, c, mm] = k.split('|'); const m = mm.slice(1); return { k, ids, label: (o === 'fatura' ? 'Fatura' : o === 'print' ? 'Print' : 'Extrato') + (mm[0] === 'S' && o !== 'print' ? ' (arquivo sem fatura)' : '') + ' · ' + (c === 'cartao' ? 'cartão' : 'conta corrente') + ' · ' + m.slice(5) + '/' + m.slice(0, 4) }; });
  }
  function sheetImports() {
    const L = (S.imports || []).slice().reverse(), G = legacyGroups();
    const row = (act, id, t, sub, btn) => '<div class="row between" style="padding:12px 0;border-bottom:1px solid var(--line);gap:10px"><div style="min-width:0"><b style="display:block;overflow:hidden;text-overflow:ellipsis">' + esc(t) + '</b><span class="muted small">' + esc(sub) + '</span></div><button class="btn small danger" data-act="' + act + '" data-id="' + esc(id) + '">' + btn + '</button></div>';
    let h = sheetHead('Arquivos enviados', null) + '<p class="muted small" style="margin:0 0 10px">Desfazer remove os lançamentos que vieram daquele envio. O que você lançou na mão não é tocado.</p>';
    if (!L.length && !G.length) h += '<div class="empty">Nenhum arquivo enviado ainda.</div>';
    if (L.length) h += '<div class="card" style="padding:4px 16px">' + L.map((i) => row('impUndo', i.id, i.nome, (i.kind === 'cartao' ? 'Cartão' : 'Conta corrente') + ' · ' + new Date(i.em).toLocaleDateString('pt-BR') + ' · ' + i.ids.length + ' lançamento(s)' + (i.mesclados ? ' + ' + i.mesclados + ' mesclado(s)' : ''), 'Desfazer')).join('') + '</div>';
    if (G.length) h += '<h3 style="margin:16px 0 6px;font-size:15px">Envios anteriores</h3><div class="card" style="padding:4px 16px">' + G.map((g) => row('impUndoL', g.k, g.label, g.ids.length + ' lançamento(s)', 'Remover')).join('') + '</div>';
    openSheet(h);
  }
  function undoImport(id) {
    const i = (S.imports || []).find((x) => x.id === id); if (!i) return;
    const ids = new Set(i.ids); S.tx = S.tx.filter((t) => !ids.has(t.id));
    (i.snaps || []).forEach((sn) => { const t = S.tx.find((x) => x.id === sn.id); if (t) { Object.keys(t).forEach((k) => delete t[k]); Object.assign(t, sn); } });
    if (i.fat) { S.faturas = S.faturas.filter((f) => f.vencimento !== i.fat.venc); if (i.fat.ant) S.faturas.push(i.fat.ant); }
    S.imports = S.imports.filter((x) => x.id !== id); save(); render(); sheetImports(); toastMsg('Envio desfeito');
  }
  function undoLegacy(k) { const g = legacyGroups().find((x) => x.k === k); if (!g) return; const ids = new Set(g.ids); S.tx = S.tx.filter((t) => !ids.has(t.id)); save(); render(); sheetImports(); toastMsg('Lançamentos removidos'); }

  async function handleFiles(files, kind) {
    const imgs = files.filter((f) => /^image\//.test(f.type)); if (imgs.length) { if (imgs.length === files.length) return handlePrints(imgs); files = files.filter((f) => !/^image\//.test(f.type)); }
    closeSheet(); let msg = [];
    for (const f of files) {
      toastMsg('Lendo ' + f.name + '…');
      try {
        const r = await readFileLines(f, kind); const res = E.importLines(S, r.lines, r.source, r.meta); logImport(f.name, r.lines[0] && r.lines[0].origem === 'cartao' ? 'cartao' : 'cc', res);
        msg.push((r.source === 'fatura' ? 'Fatura do cartão' : 'Extrato da conta') + ': ' + res.novos + ' novos' + (res.mesclados ? ', ' + res.mesclados + ' mesclados com seus lançamentos' : '') + (res.duplicados ? ', ' + res.duplicados + ' já existiam' : '') + (r.check === false ? ' (confira o total!)' : ''));
      } catch (e) { msg.push(f.name + ': ' + e.message); }
    }
    save(); view.month = null; render(); toastMsg(msg.join('\n')); maybeAsk(true);
  }

  /* ---------- ações ---------- */
  function confirmTap(el, fn) {
    if (el.dataset.armed) { fn(); return; }
    el.dataset.armed = '1'; const old = el.textContent; el.textContent = 'Toque de novo para confirmar';
    setTimeout(() => { if (el.isConnected) { delete el.dataset.armed; el.textContent = old; } }, 4000);
  }
  const A = {
    go: (el) => { closeSheet(); goto(el.dataset.v); },
    mnow: () => { view.month = null; render(); },
    plus: sheetPlus, closeSheet,
    pickPrint: () => { closeSheet(); $('imgIn').value = ''; $('imgIn').click(); },
    prGrp: (el) => { const g = +el.dataset.g, v = el.dataset.v; printGroups[g].tipo = v; prints.filter((x) => x.g === g).forEach((it) => prSetConta(it, v)); showPrints(); },
    prTog: (el) => { const it = prints.find((x) => x.id === el.dataset.id); if (it) { it.incluir = !it.incluir; showPrints(); } },
    prConta: (el) => { const it = prints.find((x) => x.id === el.dataset.id); if (it) { prSetConta(it, el.dataset.v); showPrints(); } },
    prSinal: (el) => { const it = prints.find((x) => x.id === el.dataset.id); if (it) { it.receita = el.dataset.v === '1'; showPrints(); } },
    prSave,
    pickFile: () => { closeSheet(); pickKind = 'cartao'; $('fileIn').value = ''; $('fileIn').click(); },
    pickExtrato: () => { closeSheet(); pickKind = 'cc'; $('fileIn').value = ''; $('fileIn').click(); },
    importsMgr: sheetImports, impUndo: (el) => confirmTap(el, () => undoImport(el.dataset.id)), impUndoL: (el) => confirmTap(el, () => undoLegacy(el.dataset.id)),
    fatPaga: (el) => { const f = S.faturas.find((x) => x.vencimento === el.dataset.v); if (f) { f.paga = true; save(); render(); toastMsg('Fatura marcada como paga'); } },
    newExpense: sheetExpense, newIncome: sheetIncome,
    saveIncome: () => { const v = parseBR($('iVal').value), nome = $('iNome').value.trim() || 'Receita'; if (!(v > 0)) return toastMsg('Informe o valor.'); E.addManual(S, { data: $('iData').value || today(), nome, valor: v, receita: true }); save(); closeSheet(); view.month = null; render(); toastMsg('Receita lançada'); },
    eCat: (el) => { expCat = el.dataset.c; $('eCats').innerHTML = catChips(expCat, 'eCat'); },
    eConta: (el) => { expConta = el.dataset.v; [...$('eConta').children].forEach((b) => b.classList.toggle('on', b.dataset.v === expConta)); },
    saveExpense: () => {
      const v = parseBR($('eVal').value), nome = $('eNome').value.trim() || (expCat || 'Gasto'); if (!(v > 0)) return toastMsg('Informe o valor.');
      E.addManual(S, { data: $('eData').value || today(), nome, valor: v, cat: expCat || undefined, conta: expConta }); save(); closeSheet(); view.month = null; render(); toastMsg('Gasto lançado');
    },
    txTap: (el) => {
      const t = S.tx.find((x) => x.id === el.dataset.id); if (!t) return;
      if (view.selMode) { view.sel.has(t.id) ? view.sel.delete(t.id) : view.sel.add(t.id); render(); } else sheetEdit(t);
    },
    xCat: (el) => { sheet_x.cat = el.dataset.c; $('xCats').innerHTML = catChips(sheet_x.cat, 'xCat'); },
    xTipo: (el) => { sheet_x.tipo = el.dataset.v; [...el.parentNode.children].forEach((b) => b.classList.toggle('on', b === el)); },
    xConta: (el) => { sheet_x.conta = el.dataset.v; [...el.parentNode.children].forEach((b) => b.classList.toggle('on', b === el)); },
    saveEdit: () => {
      const t = S.tx.find((x) => x.id === editingId); if (!t) return; const v = Math.abs(parseBR($('xVal').value)); if (isNaN(v) || !v) return toastMsg('Valor inválido.');
      t.nome = $('xNome').value.trim() || t.nome; t.data = $('xData').value || t.data; t.conta = sheet_x.conta;
      const tp = sheet_x.tipo;
      if (tp === 'transf') t.valor = (t.valor < 0 ? -1 : 1) * v; else if (tp === 'rec') t.valor = v; else t.valor = -v;
      t.transfer = tp === 'transf';
      if (tp === 'transf') { t.cat = 'Transferência'; sheet_x.cat = null; }
      else if (tp !== sheet_x.tipo0) { if (tp === 'rec') { if (!sheet_x.cat || sheet_x.cat === 'Transferência') sheet_x.cat = t.conta === 'cc' ? 'Receita' : (t.cat === 'Transferência' ? 'Outros' : t.cat); } else if (!sheet_x.cat || sheet_x.cat === 'Receita' || sheet_x.cat === 'Transferência') sheet_x.cat = 'Outros'; }
      if (t.cat === 'Receita' && tp === 'desp') t.cat = 'Outros';
      if (sheet_x.cat) { if ($('xLearn').checked) E.learn(S, t, sheet_x.cat); else t.cat = sheet_x.cat; }
      save(); closeSheet(); render();
    },
    delTx: (el) => confirmTap(el, () => { S.tx = S.tx.filter((x) => x.id !== editingId); save(); closeSheet(); render(); }),
    mprev: () => { view.month = E.addMonths(currentMonth(), -1); render(); }, mnext: () => { view.month = E.addMonths(currentMonth(), 1); render(); },
    periodo: (el) => { view.periodo = el.dataset.v; render(); }, tipo: (el) => { view.tipo = el.dataset.v; render(); },
    catAll: () => { view.catAll = !view.catAll; render(); },
    conta: (el) => { view.conta = view.conta === el.dataset.v ? '' : el.dataset.v; render(); }, catf: (el) => { view.cat = el.dataset.c; render(); },
    goCat: (el) => { closeSheet(); view.cat = el.dataset.c; view.tipo = 'despesas'; view.periodo = 'mes'; goto('transacoes'); },
    goAjustes: () => goto('ajustes'),
    selMode: () => { view.selMode = !view.selMode; view.sel.clear(); render(); }, selAll: () => { filteredTx().forEach((t) => view.sel.add(t.id)); render(); },
    bulkCat: () => { if (!view.sel.size) return toastMsg('Selecione lançamentos.'); openSheet('<h3>Categoria para ' + view.sel.size + ' lançamento(s)</h3><div style="height:10px"></div>' + catChips('', 'bulkApply')); },
    bulkApply: (el) => { S.tx.forEach((t) => { if (view.sel.has(t.id)) t.cat = el.dataset.c; }); save(); view.sel.clear(); view.selMode = false; closeSheet(); render(); },
    bulkDel: (el) => { if (!view.sel.size) return; confirmTap(el, () => { S.tx = S.tx.filter((t) => !view.sel.has(t.id)); save(); view.sel.clear(); view.selMode = false; render(); }); },
    startAsk: () => maybeAsk(true, true), askCat: (el) => askApply(el.dataset.c),
    askHelp: () => toastMsg('Escolha a categoria. Vou lembrar dela para lançamentos parecidos.'),
    askConferir: () => { if (!sheet_ask) return; sheet_ask.arr.forEach((t) => { t.cat = 'A conferir'; }); askQueue = askQueue.filter((k) => k !== sheet_ask.k); save(); showAsk(); },
    catOther: (el) => { $('catOtherBox').innerHTML = '<div class="row" style="margin-top:12px"><input class="input" id="catOtherIn" placeholder="Nome da nova categoria"><button class="btn small" data-act="catOtherOk" data-next="' + el.dataset.next + '">Criar</button></div>'; setTimeout(() => { const i = $('catOtherIn'); if (i) i.focus(); }, 50); },
    catOtherOk: (el) => { const n = $('catOtherIn').value.trim(); if (!n) return; let c = S.cats.find((x) => x.name.toLowerCase() === n.toLowerCase()); if (!c) { c = { id: E.uid(), name: n, color: NEWCOLORS[S.cats.length % NEWCOLORS.length] }; S.cats.push(c); } A[el.dataset.next]({ dataset: { c: c.name } }); },
    saveRenda: () => { const v = parseBR($('rendaIn').value); S.settings.renda = isNaN(v) ? 0 : v; save(); render(); toastMsg('Renda salva'); },
    applySug: () => { const s = E.sugerirLimites(S, today()); if (s) { S.budget = s; save(); render(); toastMsg('Limites sugeridos aplicados'); } },
    saveAjustes: () => { const r = parseBR($('aRenda').value); S.settings.renda = isNaN(r) ? 0 : r; S.settings.limitePct = Math.min(100, Math.max(30, parseInt($('aLim').value, 10) || 90)); save(); render(); toastMsg('Ajustes salvos'); },
    saveReserva: () => { const a = parseBR($('resAlvo').value), t = parseBR($('resAtual').value); S.settings.reservaAlvo = isNaN(a) ? 0 : a; S.settings.reservaAtual = isNaN(t) ? 0 : t; save(); render(); toastMsg('Reserva salva'); },
    ctNew: () => sheetConta(null), ctEdit: (el) => sheetConta((S.contas || []).find((c) => c.id === el.dataset.id)),
    ctTipo: (el) => { ctTipo = el.dataset.v; [...$('ctTipos').children].forEach((b) => b.classList.toggle('on', b.dataset.v === ctTipo)); },
    ctSaida: (el) => { ctSaida = el.dataset.v; [...$('ctSaidas').children].forEach((b) => b.classList.toggle('on', b.dataset.v === ctSaida)); },
    ctPago: (el) => { const m = currentMonth(); S.contasMes[m] = S.contasMes[m] || {}; const o = S.contasMes[m][el.dataset.id] = S.contasMes[m][el.dataset.id] || {}; o.pago = !o.pago; save(); render(); },
    saveConta: (el) => {
      const nome = $('cNome').value.trim(), valor = parseBR($('cVal').value), dia = Math.min(31, Math.max(0, parseInt($('cDia').value, 10) || 0)), m = currentMonth(); if (!nome || !(valor > 0)) return toastMsg('Preencha nome e valor.');
      S.contas = S.contas || []; let id = el.dataset.id;
      if (id) { Object.assign(S.contas.find((c) => c.id === id), { nome, tipo: ctTipo, saida: ctSaida, dia, valor: ctTipo === 'variavel' ? valor : valor }); } else { id = E.uid(); S.contas.push({ id, nome, valor, tipo: ctTipo, saida: ctSaida, dia, desde: m }); }
      if (ctTipo === 'variavel') { S.contasMes[m] = S.contasMes[m] || {}; (S.contasMes[m][id] = S.contasMes[m][id] || {}).valor = valor; } else if (S.contasMes[m] && S.contasMes[m][id]) delete S.contasMes[m][id].valor;
      save(); closeSheet(); render();
    },
    delConta: (el) => { S.contas = (S.contas || []).filter((c) => c.id !== el.dataset.id); Object.values(S.contasMes || {}).forEach((o) => delete o[el.dataset.id]); save(); closeSheet(); render(); },
    parcNew: () => sheetParc(null), parcEdit: (el) => sheetParc(E.parcelamentos(S, today()).find((x) => x.key === el.dataset.k)),
    saveParc: (el) => {
      const nome = $('pNome').value.trim(), valor = parseBR($('pVal').value), n = parseInt($('pN').value, 10), de = parseInt($('pDe').value, 10), proximo = $('pMes').value;
      if (!nome || !(valor > 0) || !(de >= 1) || isNaN(n) || n < 0 || n >= de || !proximo) return toastMsg('Preencha nome, valor, parcelas pagas (menos que o total) e a próxima cobrança.');
      const k = el.dataset.k, dados = { nome, valor, n, de, proximo };
      if (k) { const m = (S.parcManual || []).find((x) => x.id === k); if (m) Object.assign(m, dados); else { S.parcOv = S.parcOv || {}; S.parcOv[k] = dados; } }
      else { S.parcManual = S.parcManual || []; S.parcManual.push({ id: E.uid(), ...dados }); }
      save(); closeSheet(); render();
    },
    delParc: (el) => { const k = el.dataset.k; if ((S.parcManual || []).some((x) => x.id === k)) S.parcManual = S.parcManual.filter((x) => x.id !== k); else { S.parcOv = S.parcOv || {}; S.parcOv[k] = { del: true }; } save(); closeSheet(); render(); },
    subNew: () => sheetSub(null), subEdit: (el) => sheetSub((S.assinaturas || []).find((s) => s.id === el.dataset.id)),
    subForma: (el) => { subForma = el.dataset.v; [...$('subFormas').children].forEach((b) => b.classList.toggle('on', b.dataset.v === subForma)); },
    subImp: (el) => { subImp = +el.dataset.v; [...$('subImps').children].forEach((b) => b.classList.toggle('on', +b.dataset.v === subImp)); },
    saveSub: (el) => {
      const nome = $('sNome').value.trim(), valor = parseBR($('sVal').value), dia = Math.min(31, Math.max(1, parseInt($('sDia').value, 10) || 0)); if (!nome || !(valor > 0) || !parseInt($('sDia').value, 10)) return toastMsg('Preencha nome, valor e dia da cobrança.');
      S.assinaturas = S.assinaturas || []; const id = el.dataset.id;
      if (id) Object.assign(S.assinaturas.find((s) => s.id === id), { nome, valor, dia, forma: subForma, imp: subImp }); else S.assinaturas.push({ id: E.uid(), nome, valor, dia, forma: subForma, imp: subImp }); save(); closeSheet(); render();
    },
    delSub: (el) => { S.assinaturas = (S.assinaturas || []).filter((s) => s.id !== el.dataset.id); save(); closeSheet(); render(); },
    metaNew: () => sheetMeta(null), metaEdit: (el) => sheetMeta(S.metas.find((m) => m.id === el.dataset.id)),
    saveMeta: (el) => {
      const nome = $('mNome').value.trim(), alvo = parseBR($('mAlvo').value), data = $('mData').value; if (!nome || !(alvo > 0) || !data) return toastMsg('Preencha nome, valor e data.');
      const atual = parseBR($('mAtual').value) || 0; const id = el.dataset.id;
      if (id) Object.assign(S.metas.find((m) => m.id === id), { nome, alvo, data, atual, img: metaImg }); else S.metas.push({ id: E.uid(), nome, alvo, data, atual, atual0: atual, inicio: today(), img: metaImg }); save(); closeSheet(); render();
    },
    mImgDel: () => { metaImg = null; const b = $('mImgBox'); b.style.backgroundImage = ''; const x = b.querySelector('.img-x'); if (x) x.remove(); b.querySelector('span').textContent = 'Adicionar imagem'; },
    delMeta: (el) => { S.metas = S.metas.filter((m) => m.id !== el.dataset.id); save(); closeSheet(); render(); },
    saldoEdit: () => { openSheet('<h3>O que tenho na conta</h3><p class="muted small" style="margin-bottom:6px">Saldo atual da conta corrente. Atualize quando quiser.</p><label class="f">Saldo</label><input class="input" id="saldoIn" inputmode="numeric" data-mask="money" data-neg placeholder="R$ 0,00" style="font-size:26px;font-weight:300" value="' + fmtIn(S.settings.saldoConta) + '"><div style="height:16px"></div><div class="stack"><button class="btn" data-act="saldoSave">Salvar</button>' + (S.settings.saldoConta != null ? '<button class="btn danger" data-act="saldoDel">Remover</button>' : '') + '</div>'); setTimeout(() => { const i = $('saldoIn'); if (i) i.focus(); }, 250); },
    saldoSave: () => { const raw = $('saldoIn').value.trim(); if (!raw) return toastMsg('Informe o saldo.'); const v = parseBR(raw); if (isNaN(v)) return toastMsg('Valor inválido.'); S.settings.saldoConta = v; S.settings.saldoData = today(); save(); closeSheet(); render(); toastMsg('Saldo atualizado'); },
    saldoDel: () => { S.settings.saldoConta = null; S.settings.saldoData = null; save(); closeSheet(); render(); },
    orcView: (el) => { view.orc = el.dataset.v; render(); },
    limEdit: (el) => { const c = el.dataset.c, lim = +S.budget[c] || 0, g = (E.visaoMes(S, refDate()).porCat[c] || 0);
      openSheet('<h3>' + esc(c) + '</h3><p class="muted small">Gasto neste mês: ' + brl(g) + '</p><label class="f">Limite mensal</label><input class="input" id="limIn" inputmode="numeric" data-mask="money" placeholder="R$ 0,00" value="' + (lim ? fmtIn(lim) : '') + '"><div style="height:14px"></div><div class="stack"><button class="btn" data-act="limSave" data-c="' + esc(c) + '">Salvar</button><button class="btn ghost" data-act="goCat" data-c="' + esc(c) + '">Ver lançamentos</button>' + (lim ? '<button class="btn danger" data-act="limDel" data-c="' + esc(c) + '">Remover limite</button>' : '') + '</div>'); setTimeout(() => { const i = $('limIn'); if (i) i.focus(); }, 250); },
    limSave: (el) => { const v = parseBR($('limIn').value); if (isNaN(v) || v <= 0) delete S.budget[el.dataset.c]; else S.budget[el.dataset.c] = v; save(); closeSheet(); render(); },
    limDel: (el) => { delete S.budget[el.dataset.c]; save(); closeSheet(); render(); },
    limAdd: () => openSheet('<h3>Definir limite</h3><p class="muted small" style="margin-bottom:10px">Escolha a categoria</p>' + catChips('', 'limPick')),
    limPick: (el) => { A.limEdit(el); },
    rendaEdit: () => { openSheet('<h3>Renda mensal</h3><div class="row"><input class="input" id="rendaIn" inputmode="numeric" data-mask="money" placeholder="R$ 0,00" value="' + (S.settings.renda ? fmtIn(S.settings.renda) : '') + '"><button class="btn small" data-act="saveRenda">Salvar</button></div><p class="muted small" style="margin-top:10px">O teto de gasto é ' + S.settings.limitePct + '% da renda. Ajuste em Mais › Ajustes.</p>'); },
    orcFix: (el) => {
      const c = el.dataset.c, { rows } = orcData(), me = rows.find((r) => r.c.name === c), falta = Math.ceil(me.g - me.lim);
      const folgas = rows.filter((r) => r.c.name !== c && r.lim > 0 && r.lim - r.g >= falta).sort((a, b) => (b.lim - b.g) - (a.lim - a.g));
      const pode = folgas[0];
      openSheet('<h3>' + esc(c) + ' passou ' + brl0(falta) + '</h3><p class="muted small" style="margin-bottom:14px">Gastou ' + brl0(me.g) + ' de um limite de ' + brl0(me.lim) + '. Escolha o que fazer:</p>' +
        (pode ? '<button class="opt" data-act="orcMove" data-c="' + esc(c) + '" data-from="' + esc(pode.c.name) + '" data-v="' + falta + '"><b>Tirar de ' + esc(pode.c.name) + '</b><span>Passa ' + brl0(falta) + ' do limite de ' + esc(pode.c.name) + ' (sobram ' + brl0(pode.lim - pode.g) + ') para ' + esc(c) + '</span></button>' : '') +
        '<button class="opt" data-act="orcRaise" data-c="' + esc(c) + '" data-v="' + (me.lim + falta) + '"><b>Aumentar o limite para ' + brl0(me.lim + falta) + '</b><span>Aceita o gasto e o plano total sobe ' + brl0(falta) + '</span></button>' +
        '<button class="opt" data-act="goCat" data-c="' + esc(c) + '"><b>Ver os lançamentos</b><span>Conferir se algo está na categoria errada</span></button>');
    },
    orcMove: (el) => { const n = +el.dataset.v; S.budget[el.dataset.from] = (+S.budget[el.dataset.from] || 0) - n; S.budget[el.dataset.c] = (+S.budget[el.dataset.c] || 0) + n; save(); closeSheet(); render(); toastMsg('Limite ajustado'); },
    orcRaise: (el) => { S.budget[el.dataset.c] = +el.dataset.v; save(); closeSheet(); render(); toastMsg('Limite aumentado'); },
    /* decidir */
    dNext: () => { if (dec.step === 0) { dec.item = $('dItem').value.trim(); if (!dec.item) return toastMsg('Diga o que quer comprar.'); } if (dec.step === 2) { const v = parseBR($('dPreco').value); if (!(v > 0)) return toastMsg('Informe o preço.'); dec.preco = String(v); } dec.step++; render(); },
    dNec: (el) => { dec.nec = el.dataset.v; dec.step = 2; render(); },
    dForma: (el) => { dec.forma = el.dataset.v; if (dec.forma === 'parcelado') { dec.step = 4; render(); } else calcDecisao(); },
    dJuros: (el) => { dec.juros = el.dataset.v; [...el.parentNode.children].forEach((b) => b.classList.toggle('on', b === el)); },
    dCalc: () => { dec.parcelas = String(parseInt($('dParc').value, 10) || 2); if (!dec.juros) return toastMsg('Diga se tem juros.'); calcDecisao(); },
    dBack2: () => { dec.step = dec.forma === 'parcelado' ? 4 : 3; render(); },
    dHow: () => { dec.how = !dec.how; render(); },
    dNecRe: (el) => { dec.nec = el.dataset.v; calcDecisao(); },
    dMeta: () => { sheetMeta(null); $('mNome').value = dec.item; $('mAlvo').value = fmtIn(+dec.preco); $('mData').value = E.addMonths(E.ym(today()), 3); },
    dBack: () => { dec.step = dec.step === 4 ? 3 : dec.step - 1; render(); }, dReset: () => { dec = { step: 0, item: '', nec: '', preco: '', forma: '', parcelas: '6', juros: '', res: null }; render(); },
    dSave: (el) => {
      const v = el.dataset.v; const base = { id: E.uid(), item: dec.item, nec: dec.nec, preco: +dec.preco, criada: today(), veredito: dec.res && dec.res.veredito };
      S.decisoes.push(v === 'amanha' ? { ...base, status: 'pendente', seguir: tomorrow() } : { ...base, status: v });
      save(); toastMsg(v === 'amanha' ? 'Combinado. Amanhã eu pergunto de novo.' : v === 'comprei' ? 'Anotado' : 'Boa decisão'); A.dReset();
    },
    decBought: (el) => { const d = S.decisoes.find((x) => x.id === el.dataset.id); if (d) { d.status = 'comprei'; save(); render(); toastMsg('Anotado'); } },
    decSkip: (el) => { decSkip = decSkip.filter((i) => i !== el.dataset.id); decSkip.push(el.dataset.id); render(); },
    decStill: (el) => { const d = S.decisoes.find((x) => x.id === el.dataset.id); if (d) { dec = { step: 3, item: d.item, nec: d.nec || '', preco: String(d.preco), forma: '', parcelas: '6', juros: '', res: null }; d.status = 'ainda'; save(); goto('resumo'); } },
    decDrop: (el) => { const d = S.decisoes.find((x) => x.id === el.dataset.id); if (d) { d.status = 'desisti'; save(); render(); toastMsg('Boa decisão'); } },
    /* ajustes */
    catsMgr: () => {
      const SEM = ['Receita', 'Transferência', 'Cartão de Crédito', 'A conferir'];
      openSheet(sheetHead('Categorias', null) + '<p class="muted small" style="margin:0 0 10px">O limite mensal soma para o plano do mês. Deixe vazio para não ter limite.</p>' + S.cats.map((c) => '<div class="item-card" style="margin-bottom:10px;padding:12px"><div class="row"><input type="color" value="' + c.color + '" data-chg="catColor" data-c="' + esc(c.name) + '" style="width:44px;height:44px;border:0;background:none"><input class="input" value="' + esc(c.name) + '" data-chg="catName" data-c="' + esc(c.name) + '"><button class="link" data-act="catDel" data-c="' + esc(c.name) + '">Excluir</button></div>' + (SEM.includes(c.name) ? '' : '<div class="row" style="margin-top:8px"><span class="small muted" style="min-width:92px">Limite mensal</span><input class="input" inputmode="numeric" data-mask="money" placeholder="Sem limite" value="' + (S.budget[c.name] ? fmtIn(S.budget[c.name]) : '') + '" data-chg="budget" data-c="' + esc(c.name) + '">' + (S.budget[c.name] ? '<button class="link" data-act="limDel" data-c="' + esc(c.name) + '">Remover</button>' : '') + '</div>') + '</div>').join('') + '<div class="row"><input class="input" id="catNew" placeholder="Nova categoria"><button class="btn small" data-act="catAdd">Adicionar</button></div>');
    },
    limDel: (el) => { delete S.budget[el.dataset.c]; save(); A.catsMgr(); render(); },
    catAdd: () => { const n = $('catNew').value.trim(); if (n && !S.cats.some((c) => c.name.toLowerCase() === n.toLowerCase())) { S.cats.push({ id: E.uid(), name: n, color: '#b03d6e' }); save(); A.catsMgr(); } },
    catDel: (el) => { const n = el.dataset.c; if (S.tx.some((t) => t.cat === n)) return toastMsg('Há lançamentos nessa categoria. Mude-os antes.'); S.cats = S.cats.filter((c) => c.name !== n); save(); A.catsMgr(); },
    exportBk: () => { const { _seen, ...clean } = S; const b = new Blob([JSON.stringify(clean)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'fintrack-backup-' + today() + '.json'; a.click(); },
    importBk: () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json'; i.onchange = async () => { try { const d = JSON.parse(await i.files[0].text()); if (!d.tx || !d.cats) throw 0; if (!confirm('Substituir os dados atuais pelo backup?')) return; S = normalize(d); Store.ready = true; save(); render(); toastMsg('Backup importado'); } catch (e) { toastMsg('Arquivo de backup inválido.'); } }; i.click(); },
    wipe: () => { if (!confirm('Apagar TODOS os dados? Isso não pode ser desfeito.')) return; S = E.newState(); save(); view.month = null; render(); toastMsg('Dados apagados'); },
    novidades: () => { closeSheet(); openSheet(novidadesHtml('')); },
    _: 0
  };
  function calcDecisao() { dec.res = E.decidir(S, today(), { necessidade: dec.nec, preco: +dec.preco, forma: dec.forma, parcelas: +dec.parcelas, juros: dec.juros }); dec.step = 5; render(); }
  let ctTipo = 'fixa', ctSaida = 'cc';
  function sheetConta(c) {
    ctTipo = c ? c.tipo || 'fixa' : 'fixa'; ctSaida = c ? c.saida || 'cc' : 'cc';
    const m = currentMonth(), ov = c ? (((S.contasMes || {})[m] || {})[c.id] || {}) : {}, val = c ? (ov.valor != null ? ov.valor : c.valor) : '';
    const pills = (id, act, opts, sel) => '<div class="pills" id="' + id + '">' + opts.map(([k, l]) => '<button class="pill' + (sel === k ? ' on' : '') + '" data-act="' + act + '" data-v="' + k + '">' + l + '</button>').join('') + '</div>';
    openSheet(sheetHead(c ? 'Editar despesa' : 'Nova despesa') + '<div class="item-card"><span class="il">Valor</span><input class="bare big-in" id="cVal" inputmode="numeric" data-mask="money" placeholder="R$ 0,00" value="' + (val !== '' ? fmtIn(val) : '') + '"><input class="bare nm-in" id="cNome" placeholder="Nome, ex.: Aluguel, Internet" value="' + esc(c ? c.nome : '') + '"><span class="il" style="display:block;margin-top:12px">Tipo</span>' + pills('ctTipos', 'ctTipo', [['fixa', 'Fixa'], ['variavel', 'Variável']], ctTipo) + '<span class="il" style="display:block;margin-top:12px">Saída</span>' + pills('ctSaidas', 'ctSaida', [['cc', 'Conta corrente'], ['cartao', 'Cartão'], ['outra', 'Outra fonte']], ctSaida) + '<p class="muted small" style="margin-top:6px">"Outra fonte": por exemplo, auxílio home office.</p><span class="il" style="display:block;margin-top:12px">Dia do vencimento (opcional)</span><input class="bare nm-in" id="cDia" inputmode="numeric" maxlength="2" placeholder="Ex.: 10" value="' + (c && c.dia ? c.dia : '') + '"></div>' +
      '<p class="muted small" style="margin:10px 4px 0">Variável: o valor vale só para ' + esc(E.monthLabel(m)) + '. Fixa: vale para todos os meses.</p><div style="height:16px"></div><div class="stack"><button class="btn" data-act="saveConta" data-id="' + (c ? c.id : '') + '">Salvar</button>' + (c ? '<button class="btn danger" data-act="delConta" data-id="' + c.id + '">Excluir</button>' : '') + '</div>');
  }
  let subForma = 'cartao', subImp = 2;
  function sheetParc(s) {
    const prox = s ? s.proximo : E.addMonths(E.ym(today()), 1);
    openSheet(sheetHead(s ? 'Editar parcelamento' : 'Nova parcela') + '<div class="item-card"><span class="il">Valor de cada parcela</span><input class="bare big-in" id="pVal" inputmode="numeric" data-mask="money" placeholder="R$ 0,00" value="' + (s ? fmtIn(s.valor) : '') + '"><input class="bare nm-in" id="pNome" placeholder="O que você parcelou?" value="' + esc(s ? s.nome : '') + '"></div>' +
      '<div class="row" style="gap:10px"><div style="flex:1"><label class="f">Parcelas já pagas</label><input class="input" id="pN" inputmode="numeric" value="' + (s ? s.n : 0) + '"></div><div style="flex:1"><label class="f">Total de parcelas</label><input class="input" id="pDe" inputmode="numeric" value="' + (s ? s.de : '') + '"></div></div>' +
      '<label class="f">Próxima cobrança</label><input class="input" id="pMes" type="month" value="' + prox + '"><div style="height:16px"></div><div class="stack"><button class="btn" data-act="saveParc" data-k="' + esc(s ? s.key : '') + '">Salvar</button>' + (s ? '<button class="btn danger" data-act="delParc" data-k="' + esc(s.key) + '">' + (s.manual ? 'Excluir' : 'Remover da lista') + '</button>' : '') + '</div>');
  }
  function sheetSub(s) {
    subForma = s ? s.forma || 'cartao' : 'cartao'; subImp = s ? s.imp || 2 : 2;
    openSheet(sheetHead(s ? 'Editar assinatura' : 'Nova assinatura') + '<div class="item-card"><span class="il">Quanto custa por mês?</span><input class="bare big-in" id="sVal" inputmode="numeric" data-mask="money" placeholder="R$ 0,00" value="' + (s ? fmtIn(s.valor) : '') + '"><input class="bare nm-in" id="sNome" placeholder="Nome, ex.: Netflix, Spotify" value="' + esc(s ? s.nome : '') + '"><span class="il" style="display:block;margin-top:12px">Paga como?</span><div class="pills" id="subFormas"><button class="pill' + (subForma === 'cartao' ? ' on' : '') + '" data-act="subForma" data-v="cartao">Cartão de crédito</button><button class="pill' + (subForma === 'pix' ? ' on' : '') + '" data-act="subForma" data-v="pix">PIX</button></div><span class="il" style="display:block;margin-top:12px">Importância</span><div class="pills" id="subImps">' + [1, 2, 3].map((n) => '<button class="pill' + (subImp === n ? ' on' : '') + '" data-act="subImp" data-v="' + n + '">' + '⭐'.repeat(n) + '</button>').join('') + '</div><span class="il" style="display:block;margin-top:12px">Dia da cobrança</span><input class="bare nm-in" id="sDia" inputmode="numeric" maxlength="2" placeholder="Ex.: 15" value="' + (s ? s.dia : '') + '"></div><div style="height:16px"></div><div class="stack"><button class="btn" data-act="saveSub" data-id="' + (s ? s.id : '') + '">Salvar</button>' + (s ? '<button class="btn danger" data-act="delSub" data-id="' + s.id + '">Excluir</button>' : '') + '</div>');
  }
  let metaImg = null;
  function sheetMeta(m) {
    metaImg = m && m.img ? m.img : null;
    openSheet(sheetHead(m ? 'Editar meta' : 'Nova meta') + '<div class="img-up" id="mImgBox"' + (metaImg ? ' style="background-image:url(' + metaImg + ')"' : '') + '><label class="img-btn">' + ic('plus') + '<span>' + (metaImg ? 'Trocar imagem' : 'Adicionar imagem') + '</span><input type="file" id="mImgIn" accept="image/*" hidden></label>' + (metaImg ? '<button class="img-x" data-act="mImgDel" aria-label="Remover imagem">' + ic('x') + '</button>' : '') + '</div>' +
      '<label class="f">Nome</label><input class="input" id="mNome" value="' + esc(m ? m.nome : '') + '" placeholder="Ex.: viagem, notebook"><label class="f">Quanto quero juntar</label><input class="input" id="mAlvo" inputmode="numeric" data-mask="money" value="' + (m ? fmtIn(m.alvo) : '') + '"><label class="f">Até quando</label><input class="input" id="mData" type="month" value="' + (m ? m.data : '') + '"><label class="f">Quanto já tenho guardado</label><input class="input" id="mAtual" inputmode="numeric" data-mask="money" value="' + (m && m.atual ? fmtIn(m.atual) : '') + '"><div style="height:16px"></div><div class="stack"><button class="btn" data-act="saveMeta" data-id="' + (m ? m.id : '') + '">Salvar</button>' + (m ? '<button class="btn danger" data-act="delMeta" data-id="' + m.id + '">Excluir</button>' : '') + '</div>');
  }
  function resizeImg(file, cb) {
    const fr = new FileReader(); fr.onload = () => { const im = new Image(); im.onload = () => { const W = 720, k = Math.min(1, W / im.width), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); cb(c.toDataURL('image/jpeg', 0.72)); }; im.onerror = () => toastMsg('Não consegui abrir essa imagem.'); im.src = fr.result; }; fr.readAsDataURL(file);
  }

  /* ---------- eventos (ligados a cada montagem do Shadow DOM) ---------- */
  function bindEvents() {
  ROOT.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]'); if (!el) return; const fn = A[el.dataset.act];
    if (fn) { e.preventDefault(); fn(el, e); }
  });
  ROOT.addEventListener('change', (e) => {
    if (e.target.id === 'mImgIn' && e.target.files[0]) { resizeImg(e.target.files[0], (d) => { metaImg = d; const b = $('mImgBox'); if (b) { b.style.backgroundImage = 'url(' + d + ')'; b.querySelector('span').textContent = 'Trocar imagem'; } }); return; }
    const el = e.target.closest('[data-chg]'); if (!el) return; const c = el.dataset.c;
    if (el.dataset.chg === 'budget') { const v = parseBR(el.value); if (isNaN(v) || v <= 0) delete S.budget[c]; else S.budget[c] = v; save(); render(); }
    else if (el.dataset.chg === 'catColor') { const o = S.cats.find((x) => x.name === c); if (o) { o.color = el.value; save(); } }
    else if (el.dataset.chg === 'catName') { const o = S.cats.find((x) => x.name === c); const n = el.value.trim(); if (o && n && n !== c) { S.tx.forEach((t) => { if (t.cat === c) t.cat = n; }); Object.keys(S.rules).forEach((k) => { if (S.rules[k] === c) S.rules[k] = n; }); if (S.budget[c] != null) { S.budget[n] = S.budget[c]; delete S.budget[c]; } o.name = n; save(); } }
  });
  ROOT.addEventListener('input', (e) => { if (e.target.id === 'qIn') { view.q = e.target.value; const l = $('txlist'); if (l) l.innerHTML = txListHtml(); } });
  ROOT.addEventListener('input', (e) => { const el = e.target; if (!el.dataset || el.dataset.mask !== 'money') return; el.value = maskMoney(el.value, el.hasAttribute('data-neg')); try { el.setSelectionRange(el.value.length, el.value.length); } catch (_) {} });
  ROOT.addEventListener('focusin', (e) => { const el = e.target; if (el.dataset && el.dataset.mask === 'money') setTimeout(() => { try { el.setSelectionRange(el.value.length, el.value.length); } catch (_) {} }, 0); });
  $('imgIn').addEventListener('change', (e) => { if (e.target.files.length) handlePrints([...e.target.files]); });
  ROOT.addEventListener('input', (e) => { const id = e.target.dataset && e.target.dataset.pnome; if (!id) return; const it = prints.find((x) => x.id === id); if (it) it.nome = e.target.value; });
  $('fileIn').addEventListener('change', (e) => { if (e.target.files.length) handleFiles([...e.target.files], pickKind); });
    const sh = $('sheet'); let y0 = null, dy = 0, t0 = 0;
    sh.addEventListener('touchstart', (e) => { if (e.target.closest('input,select,textarea') || sh.scrollTop > 0 || e.touches.length !== 1) { y0 = null; return; } y0 = e.touches[0].clientY; dy = 0; t0 = Date.now(); sh.style.transition = 'none'; }, { passive: true });
    sh.addEventListener('touchmove', (e) => { if (y0 == null) return; dy = e.touches[0].clientY - y0; if (dy <= 0) { dy = 0; sh.style.transform = ''; return; } sh.style.transform = 'translateY(' + dy + 'px)'; if (e.cancelable) e.preventDefault(); }, { passive: false });
    const end = () => { if (y0 == null) return; const fast = dy / Math.max(1, Date.now() - t0) > 0.6; y0 = null; sh.style.transition = 'transform .2s ease'; if (dy > 110 || (fast && dy > 40)) { sh.style.transform = 'translateY(100%)'; setTimeout(() => { closeSheet(); sh.style.transform = ''; sh.style.transition = ''; }, 180); } else { sh.style.transform = ''; setTimeout(() => { sh.style.transition = ''; }, 220); } dy = 0; };
    sh.addEventListener('touchend', end); sh.addEventListener('touchcancel', end);
  }

  const SKELETON = '<div class="wrap" id="wrap"></div><div id="sheetWrap" class="sheet-wrap" hidden><div class="scrim" data-act="closeSheet"></div><div class="sheet" id="sheet" role="dialog" aria-modal="true"></div></div><div id="toast" class="toast" hidden></div><input type="file" id="imgIn" accept="image/*" multiple hidden><input type="file" id="fileIn" accept=".xls,.xlsx,.csv,.ofx,.pdf" multiple hidden>';
  window.FinApp = {
    mount(host, ctx) {
      CTX = ctx; if (nick !== ctx.user.id) { nick = ctx.user.id; loaded = false; Store.ready = false; }
      if (document.documentElement.dataset.theme === 'dark') host.setAttribute('data-theme', 'dark');
      ROOT = host.attachShadow({ mode: 'open' }); ROOT.innerHTML = '<style>' + ctx.css + '</style>' + SKELETON;
      bindEvents(); view.name = ctx.embed ? 'ajustes' : (['decidir', 'ajustes'].includes(ctx.page) ? 'resumo' : ctx.page); view.selMode = false; view.sel.clear();
      if (!loaded) firstLoad(); else { render(); refreshIfStale(); }
    }
  };
  window.__ft = { get S() { return S; }, set S(v) { S = v; }, render, view, Store, save, normalize, E };
})();
