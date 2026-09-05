/* ===== UI compartilhada — porta os componentes e os layouts do React =====

   Este arquivo é o "framework" do template: helpers de texto, os componentes
   de base (selo, avatar, abas, modal, gaveta, filtros, paginação, gráfico), os
   componentes do vertical (capa, card de obra, linha de exemplar, linha de
   empréstimo, semáforo de prazo, fila de reserva, memória da multa, busca de
   leitor, leitor de tombo) e as três cascas — pública, área do bibliotecário e
   branca (autenticação).

   Cada página declara `window.renderPage()` e um `data-shell` no <body>. Este
   arquivo monta a casca, chama o render e reage:

   - **Um único relógio.** `UI.now()` devolve o mesmo "agora" para a página
     inteira, como o `useNow` do React. Ele avança de 30 em 30 segundos, mas só
     redesenha quando vira o DIA — o vertical é de granularidade diária, e
     redesenhar por nada destruiria e recriaria o gráfico a cada meio minuto.
   - Qualquer mutação da store dispara `rerender()`, que preserva rolagem, foco
     e seleção do campo ativo — é o que deixa a busca e o campo de tombo usáveis.

   GOTCHA (bug real do parking/html): o container `#page` sobrevive ao
   re-render. Religar `addEventListener` a cada render faz o mesmo clique ser
   contado duas vezes — o acordeão abre e fecha no mesmo toque depois de trocar
   o idioma. Por isso todo listener delegado passa por `UI.bindOnce(chave, fn)`,
   que liga uma vez só na vida da página. */
(function (global) {
  // ---- Helpers de texto ---------------------------------------------------

  const t = (key, opts) => I18n.t(key, opts);
  const tArr = (key) => I18n.tArr(key);
  const lang = () => I18n.getLang();

  function esc(value) {
    if (value == null) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const icon = (name, opts) => Icons.icon(name, opts);

  // Formatação já amarrada ao idioma ativo.
  const fmtCurrency = (v) => Format.formatCurrency(v, lang());
  const fmtDate = (v) => Format.formatDate(v, lang());
  const fmtDateTime = (v) => Format.formatDateTime(v, lang());
  const fmtDayMonth = (v) => Format.formatDayMonth(v, lang());
  const fmtMonth = (v) => Format.formatMonth(v, lang());
  const fmtNumber = (v) => Format.formatNumber(v, lang());
  const fmtPercent = (v) => Format.formatPercent(v, lang());

  const BASE_TITLE = 'Acervo — Biblioteca';

  function setTitle(title) {
    document.title = title ? title + ' · ' + BASE_TITLE : BASE_TITLE;
  }

  /** Lê um parâmetro da querystring (as rotas com :slug viram ?slug=). */
  function param(name) {
    return new URLSearchParams(location.search).get(name) || '';
  }

  /** Reescreve a querystring sem recarregar (equivale ao setSearchParams). */
  function setParam(name, value) {
    const url = new URL(location.href);
    if (value) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
    history.replaceState(null, '', url.toString());
  }

  // ---- Relógio compartilhado ---------------------------------------------
  //
  // Tudo que depende de "hoje" — prazo, atraso, validade da reserva, multa em
  // aberto — lê daqui. Um único `setInterval` para a página inteira: cada tela
  // chamando `Date.now()` por conta própria produziria um card com o prazo
  // calculado num instante e a multa da linha ao lado em outro.

  let nowMs = Date.now();
  const TICK_MS = 30000;

  const now = () => nowMs;

  function startClock() {
    setInterval(() => {
      const previousDay = Query.startOfDay(nowMs);
      nowMs = Date.now();
      // Só o virar do dia muda alguma coisa na tela deste vertical.
      if (Query.startOfDay(nowMs) !== previousDay) queueRerender();
    }, TICK_MS);
  }

  // ---- Guarda de listener delegado ---------------------------------------

  /**
   * bindOnce(chave, fn) — executa `fn` uma única vez na vida da página.
   *
   * É a trava contra o bug do acordeão: `#page` sobrevive ao re-render, então
   * um `addEventListener` chamado de dentro do render acumularia um handler por
   * render e o clique passaria a alternar duas vezes. Mora em `bind.js`, que
   * carrega no <head> — antes do script de cada página.
   */
  const bindOnce = Bind.once;

  // ---- Selos --------------------------------------------------------------

  const TONE = {
    brand: 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-400',
    success: 'bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-500',
    warning: 'bg-warning-50 text-warning-700 dark:bg-warning-500/15 dark:text-warning-500',
    error: 'bg-error-50 text-error-600 dark:bg-error-500/15 dark:text-error-500',
    info: 'bg-blue-light-50 text-blue-light-700 dark:bg-blue-light-500/15 dark:text-blue-light-500',
    gray: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
  };

  const DOT = {
    brand: 'bg-brand-500',
    success: 'bg-success-500',
    warning: 'bg-warning-500',
    error: 'bg-error-500',
    info: 'bg-blue-light-500',
    gray: 'bg-gray-400',
  };

  const COPY_TONE = { acervo: 'success', emprestado: 'warning', manutencao: 'info', extraviado: 'error' };
  const LOAN_TONE = { ativo: 'success', devolvido: 'gray', atrasado: 'error' };
  const HOLD_TONE = { fila: 'brand', disponivel: 'success', retirada: 'gray', expirada: 'warning', cancelada: 'gray' };
  const FINE_TONE = { aberta: 'error', paga: 'success', isenta: 'info' };
  const PROFILE_TONE = { aluno: 'brand', professor: 'info', comunidade: 'gray' };

  const PILL_KIND = {
    copy: { tone: COPY_TONE, prefix: 'copyState.' },
    loan: { tone: LOAN_TONE, prefix: 'loanStatus.' },
    hold: { tone: HOLD_TONE, prefix: 'holdStatus.' },
    fine: { tone: FINE_TONE, prefix: 'fineStatus.' },
    profile: { tone: PROFILE_TONE, prefix: 'profile.' },
  };

  /** Um selo para cada vocabulário do domínio, com a mesma gramática visual. */
  function statusPill(kind, value, size) {
    const spec = PILL_KIND[kind];
    const tone = spec.tone[value] || 'gray';
    const label = t(spec.prefix + value);
    const pad = size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs';
    return (
      '<span class="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-medium ' + pad + ' ' + TONE[tone] + '">' +
      '<span class="h-1.5 w-1.5 rounded-full ' + DOT[tone] + '"></span>' +
      esc(label) +
      '</span>'
    );
  }

  const BADGE_SOFT = {
    brand: 'bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-400',
    success: 'bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-500',
    warning: 'bg-warning-50 text-warning-700 dark:bg-warning-500/15 dark:text-warning-500',
    error: 'bg-error-50 text-error-600 dark:bg-error-500/15 dark:text-error-500',
    gray: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
  };
  const BADGE_SOLID = {
    brand: 'bg-brand-500 text-white',
    success: 'bg-success-500 text-white',
    warning: 'bg-warning-500 text-white',
    error: 'bg-error-500 text-white',
    gray: 'bg-gray-500 text-white',
  };

  function badge(label, color, opts) {
    opts = opts || {};
    const c = color || 'brand';
    const styles = opts.variant === 'solid' ? BADGE_SOLID[c] : BADGE_SOFT[c];
    return (
      '<span class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ' + styles + '">' +
      (opts.dot ? '<span class="h-1.5 w-1.5 rounded-full ' + (opts.variant === 'solid' ? 'bg-white' : DOT[c]) + '"></span>' : '') +
      (opts.icon ? icon(opts.icon, { size: 12, strokeWidth: 2.2 }) : '') +
      esc(label) +
      '</span>'
    );
  }

  /**
   * O selo de disponibilidade.
   *
   * Recebe a contagem já derivada por `availabilityOf` — nunca um campo gravado
   * na obra. Verde quando existe exemplar em `acervo` sem empréstimo ativo,
   * cinza quando não existe.
   */
  function availabilityPill(info, opts) {
    opts = opts || {};
    const free = info.available > 0;
    const pad = opts.size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs';
    const tone = free
      ? 'bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-500'
      : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300';

    const extra = (bg, iconName, label) =>
      '<span class="inline-flex items-center gap-1 rounded-full font-medium ' + bg + ' ' + pad + '">' +
      icon(iconName, { size: 12 }) + esc(label) + '</span>';

    return (
      '<span class="inline-flex flex-wrap items-center gap-1.5">' +
      '<span class="inline-flex items-center gap-1.5 rounded-full font-medium ' + pad + ' ' + tone + '">' +
      '<span class="h-1.5 w-1.5 rounded-full ' + (free ? 'bg-success-500' : 'bg-gray-400') + '"></span>' +
      esc(free ? t('availability.available', { count: info.available }) : t('availability.none')) +
      '</span>' +
      (opts.detailed && info.onLoan > 0
        ? extra('bg-warning-50 text-warning-700 dark:bg-warning-500/15 dark:text-warning-500', 'clock', t('availability.onLoan', { count: info.onLoan }))
        : '') +
      (opts.detailed && info.maintenance > 0
        ? extra('bg-blue-light-50 text-blue-light-700 dark:bg-blue-light-500/15 dark:text-blue-light-500', 'wrench', t('availability.maintenance', { count: info.maintenance }))
        : '') +
      (opts.detailed && info.lost > 0
        ? extra('bg-error-50 text-error-600 dark:bg-error-500/15 dark:text-error-500', 'alert-circle', t('availability.lost', { count: info.lost }))
        : '') +
      '</span>'
    );
  }

  /**
   * Semáforo do prazo.
   *
   * Verde com mais de três dias, âmbar de zero a três, vermelho em atraso — e
   * cinza quando o exemplar já voltou. Tudo derivado do vencimento e do `at`
   * recebido, nunca de um campo de situação gravado no empréstimo.
   */
  function dueBadge(loan, at, size) {
    const pad = size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs';

    if (loan.returnedAt !== null) {
      return (
        '<span class="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-gray-100 font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-300 ' + pad + '">' +
        icon('check', { size: 12, strokeWidth: 2.4 }) +
        esc(t('due.returned', { date: fmtDate(loan.returnedAt) })) +
        '</span>'
      );
    }

    const late = Query.lateDaysOf(loan, at);
    if (late > 0) {
      return (
        '<span class="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-error-50 font-medium text-error-600 dark:bg-error-500/15 dark:text-error-500 ' + pad + '">' +
        icon('alert-circle', { size: 12, strokeWidth: 2.4 }) +
        esc(t('due.late', { count: late })) +
        '</span>'
      );
    }

    const left = Query.daysLeft(loan, at);
    const tone = left <= 3
      ? 'bg-warning-50 text-warning-700 dark:bg-warning-500/15 dark:text-warning-500'
      : 'bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-500';

    return (
      '<span class="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-medium ' + pad + ' ' + tone + '">' +
      icon('clock', { size: 12, strokeWidth: 2.4 }) +
      esc(left === 0 ? t('due.today') : t('due.left', { count: left })) +
      '</span>'
    );
  }

  // ---- Componentes de base ------------------------------------------------

  const AVATAR_SIZE = {
    xs: 'h-7 w-7 text-[10px]',
    sm: 'h-9 w-9 text-xs',
    md: 'h-11 w-11 text-sm',
    lg: 'h-14 w-14 text-base',
    xl: 'h-16 w-16 text-lg',
  };

  function initials(name) {
    if (!name) return '?';
    return name.trim().split(/\s+/).slice(0, 2).map((p) => (p[0] || '').toUpperCase()).join('');
  }

  function avatar(src, name, size) {
    const s = AVATAR_SIZE[size || 'md'];
    if (src) {
      return '<img src="' + esc(src) + '" alt="' + esc(name || '') + '" loading="lazy" class="shrink-0 rounded-full object-cover ' + s + '"/>';
    }
    return '<span class="flex shrink-0 items-center justify-center rounded-full bg-brand-500 font-bold text-white ' + s + '">' + esc(initials(name)) + '</span>';
  }

  const KPI_BG = {
    brand: 'bg-brand-50 dark:bg-brand-500/15',
    success: 'bg-success-50 dark:bg-success-500/15',
    warning: 'bg-warning-50 dark:bg-warning-500/15',
    error: 'bg-error-50 dark:bg-error-500/15',
    info: 'bg-blue-light-50 dark:bg-blue-light-500/15',
  };
  const KPI_FG = {
    brand: 'text-brand-500',
    success: 'text-success-600',
    warning: 'text-warning-600',
    error: 'text-error-500',
    info: 'text-blue-light-500',
  };

  /** kpiCard({ label, value, icon, accent, hint, footer }) — KPI do balcão. */
  function kpiCard(o) {
    const accent = o.accent || 'brand';
    return (
      '<div class="surface-card rounded-2xl border p-5 shadow-theme-sm">' +
      '<div class="flex items-start justify-between gap-3"><div class="min-w-0">' +
      '<p class="text-sm text-muted">' + esc(o.label) + '</p>' +
      '<p class="mt-2 text-title-sm font-bold text-heading">' + esc(o.value) + '</p>' +
      (o.hint ? '<p class="mt-1 text-xs text-muted">' + esc(o.hint) + '</p>' : '') +
      '</div>' +
      '<span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ' + KPI_BG[accent] + '">' +
      icon(o.icon, { size: 21, className: KPI_FG[accent] }) +
      '</span></div>' +
      (o.footer ? '<div class="mt-4 border-t border-themed pt-3 text-xs text-muted">' + esc(o.footer) + '</div>' : '') +
      '</div>'
    );
  }

  /** emptyState({ icon, title, description, action }) — `action` é HTML pronto. */
  function emptyState(o) {
    return (
      '<div class="flex flex-col items-center justify-center py-16 text-center">' +
      '<span class="flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-500 dark:bg-brand-500/15">' +
      icon(o.icon || 'package', { size: 28 }) +
      '</span>' +
      '<h3 class="mt-5 text-lg font-semibold text-heading">' + esc(o.title) + '</h3>' +
      (o.description ? '<p class="mt-2 max-w-sm text-sm text-muted">' + esc(o.description) + '</p>' : '') +
      (o.action ? '<div class="mt-6">' + o.action + '</div>' : '') +
      '</div>'
    );
  }

  function breadcrumb(items) {
    return (
      '<nav aria-label="Breadcrumb"><ol class="flex flex-wrap items-center gap-1.5 text-sm">' +
      items
        .map((item, i) => {
          const last = i === items.length - 1;
          const inner = (item.icon ? icon(item.icon, { size: 15 }) : '') + esc(item.label);
          const cell =
            item.href && !last
              ? '<a href="' + esc(item.href) + '" class="inline-flex items-center gap-1.5 text-muted transition hover:text-brand-600 dark:hover:text-brand-400">' + inner + '</a>'
              : '<span' + (last ? ' aria-current="page"' : '') + ' class="inline-flex items-center gap-1.5 ' + (last ? 'font-medium text-heading' : 'text-muted') + '">' + inner + '</span>';
          return (
            '<li class="flex items-center gap-1.5">' + cell +
            (last ? '' : icon('chevron-right', { size: 14, className: 'text-gray-400' })) +
            '</li>'
          );
        })
        .join('') +
      '</ol></nav>'
    );
  }

  /** pageHeader({ title, subtitle, crumbs, action }) */
  function pageHeader(o) {
    return (
      '<div class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div class="min-w-0">' +
      (o.crumbs && o.crumbs.length ? '<div class="mb-2">' + breadcrumb(o.crumbs) + '</div>' : '') +
      '<h1 class="text-2xl font-bold text-heading">' + esc(o.title) + '</h1>' +
      (o.subtitle ? '<p class="mt-1 text-sm text-muted">' + esc(o.subtitle) + '</p>' : '') +
      '</div>' +
      (o.action ? '<div class="shrink-0">' + o.action + '</div>' : '') +
      '</div>'
    );
  }

  /** switchToggle(checked, attrs, size) — `attrs` entra cru no <button>. */
  function switchToggle(checked, attrs, size) {
    const sizeClass = size === 'sm' ? 'h-5 w-9' : 'h-6 w-11';
    const thumbSize = size === 'sm' ? 'h-4 w-4' : 'h-5 w-5';
    const activeTranslate = size === 'sm' ? 'translate-x-4' : 'translate-x-5';
    return (
      '<button type="button" role="switch" aria-checked="' + (checked ? 'true' : 'false') + '" ' + (attrs || '') +
      ' class="relative inline-flex shrink-0 items-center rounded-full transition ' + sizeClass + ' ' +
      (checked ? 'bg-brand-500' : 'bg-gray-200 dark:bg-gray-700') + '">' +
      '<span class="inline-block transform rounded-full bg-white shadow-theme-xs transition ' + thumbSize + ' ' +
      (checked ? activeTranslate : 'translate-x-1') + '"></span></button>'
    );
  }

  /** filterSelect({ id, label, value, options:[{value,label}] }) */
  function filterSelect(o) {
    return (
      '<label class="flex items-center gap-2 text-sm text-muted">' +
      (o.label ? '<span class="whitespace-nowrap">' + esc(o.label) + '</span>' : '') +
      '<select id="' + esc(o.id) + '" class="focus-ring rounded-lg border border-themed bg-transparent px-3 py-2 text-sm text-body">' +
      o.options
        .map((opt) => '<option value="' + esc(opt.value) + '"' + (String(opt.value) === String(o.value) ? ' selected' : '') + '>' + esc(opt.label) + '</option>')
        .join('') +
      '</select></label>'
    );
  }

  /** filterCheckbox({ id, label, checked }) */
  function filterCheckbox(o) {
    return (
      '<label class="flex cursor-pointer items-center gap-2 text-sm text-body">' +
      '<input id="' + esc(o.id) + '" type="checkbox"' + (o.checked ? ' checked' : '') +
      ' class="h-4 w-4 rounded border-themed accent-brand-500"/>' + esc(o.label) + '</label>'
    );
  }

  /** filterBar({ searchId, search, searchPlaceholder, controls, action }) */
  function filterBar(o) {
    return (
      '<div class="surface-card mb-5 flex flex-col gap-3 rounded-xl border p-4 lg:flex-row lg:items-center">' +
      (o.searchId
        ? '<div class="relative w-full lg:max-w-xs">' +
          '<span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">' + icon('search', { size: 16 }) + '</span>' +
          '<input id="' + esc(o.searchId) + '" type="search" value="' + esc(o.search || '') + '" placeholder="' + esc(o.searchPlaceholder || '') +
          '" class="focus-ring w-full rounded-lg border border-themed bg-transparent py-2 pr-3 pl-9 text-sm text-body"/></div>'
        : '') +
      (o.controls ? '<div class="flex flex-wrap items-center gap-3">' + o.controls + '</div>' : '') +
      (o.action ? '<div class="lg:ml-auto">' + o.action + '</div>' : '') +
      '</div>'
    );
  }

  /** tabs(items:[{label,icon}], active, attrName) — só a barra; o painel é do chamador. */
  function tabs(items, active, attrName) {
    const attr = attrName || 'data-tab';
    return (
      '<div class="no-scrollbar flex gap-1 overflow-x-auto border-b border-themed" role="tablist">' +
      items
        .map((item, i) => {
          const isActive = i === active;
          return (
            '<button type="button" role="tab" aria-selected="' + (isActive ? 'true' : 'false') + '" ' + attr + '="' + i + '"' +
            ' class="-mb-px inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ' +
            (isActive
              ? 'border-brand-500 text-brand-600 dark:text-brand-400'
              : 'border-transparent text-muted hover:border-gray-300 hover:text-body dark:hover:border-gray-700') +
            '">' + (item.icon ? icon(item.icon, { size: 16 }) : '') + esc(item.label) + '</button>'
          );
        })
        .join('') +
      '</div>'
    );
  }

  /** pagination(page, totalPages, attrName) — nada quando só há uma página. */
  function pagination(page, totalPages, attrName) {
    if (totalPages <= 1) return '';
    const attr = attrName || 'data-page';
    const pages = [];
    for (let i = 1; i <= totalPages; i++) {
      if (i === 1 || i === totalPages || (i >= page - 1 && i <= page + 1)) pages.push(i);
      else if (pages[pages.length - 1] !== '...') pages.push('...');
    }
    const btn =
      'flex h-10 min-w-10 items-center justify-center rounded-lg border border-themed px-3 text-sm font-medium transition disabled:opacity-40';

    return (
      '<nav class="flex items-center justify-center gap-2" aria-label="Pagination">' +
      '<button type="button" ' + attr + '="' + (page - 1) + '"' + (page <= 1 ? ' disabled' : '') +
      ' aria-label="' + esc(t('common.previous')) + '" class="' + btn + ' text-muted hover:text-heading">' +
      icon('chevron-left', { size: 16 }) + '</button>' +
      pages
        .map((p) =>
          p === '...'
            ? '<span class="px-1 text-muted">…</span>'
            : '<button type="button" ' + attr + '="' + p + '" class="' + btn + ' ' +
              (p === page ? 'border-brand-500 bg-brand-500 text-white' : 'text-body hover:text-heading') + '">' + p + '</button>'
        )
        .join('') +
      '<button type="button" ' + attr + '="' + (page + 1) + '"' + (page >= totalPages ? ' disabled' : '') +
      ' aria-label="' + esc(t('common.next')) + '" class="' + btn + ' text-muted hover:text-heading">' +
      icon('chevron-right', { size: 16 }) + '</button></nav>'
    );
  }

  const MODAL_SIZE = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-2xl', xl: 'max-w-4xl' };

  /** modal(id, { title, subtitle, size, body, footer }) — devolve o HTML pronto. */
  function modal(id, o) {
    o = o || {};
    return (
      '<div id="' + esc(id) + '" class="fixed inset-0 z-[80] flex items-center justify-center bg-gray-900/60 p-4 backdrop-blur-sm" data-modal-backdrop="' + esc(id) + '">' +
      '<div class="surface-card relative max-h-[90vh] w-full overflow-y-auto rounded-2xl border shadow-theme-xl ' + MODAL_SIZE[o.size || 'md'] + '">' +
      '<header class="flex items-center justify-between gap-3 border-b border-themed px-5 py-4"><div class="min-w-0">' +
      (o.title ? '<h3 class="truncate text-base font-semibold text-heading">' + esc(o.title) + '</h3>' : '') +
      (o.subtitle ? '<p class="mt-0.5 text-xs text-muted">' + esc(o.subtitle) + '</p>' : '') +
      '</div><button type="button" aria-label="' + esc(t('common.close')) + '" data-modal-close="' + esc(id) + '" class="shrink-0 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">' +
      icon('x', { size: 20 }) + '</button></header>' +
      '<div class="px-5 py-5">' + (o.body || '') + '</div>' +
      (o.footer ? '<footer class="flex items-center justify-end gap-2 border-t border-themed px-5 py-3">' + o.footer + '</footer>' : '') +
      '</div></div>'
    );
  }

  /** drawer(id, { title, subtitle, body, footer, width }) — gaveta à direita. */
  function drawer(id, o) {
    o = o || {};
    return (
      '<div id="' + esc(id) + '" class="fixed inset-0 z-[70]">' +
      '<div class="absolute inset-0 bg-gray-900/50" data-modal-backdrop="' + esc(id) + '"></div>' +
      '<aside role="dialog" aria-label="' + esc(o.title || '') + '"' +
      ' class="surface-card absolute right-0 top-0 flex h-full w-full ' + (o.width || 'max-w-md') + ' flex-col border-l shadow-theme-xl">' +
      '<div class="flex items-start justify-between border-b border-themed px-5 py-4"><div class="min-w-0">' +
      (o.title ? '<h2 class="text-lg font-semibold text-heading">' + esc(o.title) + '</h2>' : '') +
      (o.subtitle ? '<p class="mt-0.5 truncate text-xs text-muted">' + esc(o.subtitle) + '</p>' : '') +
      '</div><button type="button" data-modal-close="' + esc(id) + '" aria-label="' + esc(t('common.close')) +
      '" class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:text-heading">' +
      icon('x', { size: 20 }) + '</button></div>' +
      '<div class="flex-1 overflow-y-auto px-5 py-4">' + (o.body || '') + '</div>' +
      (o.footer ? '<div class="border-t border-themed px-5 py-4">' + o.footer + '</div>' : '') +
      '</aside></div>'
    );
  }

  /** authShell(title, subtitle, inner, footer) — a casca das telas de login. */
  function authShell(title, subtitle, inner, footer) {
    return (
      '<div class="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-brand-50 via-white to-brand-100 px-4 py-10 dark:from-gray-900 dark:via-gray-dark dark:to-gray-900">' +
      '<div class="pointer-events-none absolute inset-0 overflow-hidden">' +
      '<div class="absolute -top-32 -right-32 h-96 w-96 rounded-full bg-brand-200/40 blur-3xl dark:bg-brand-500/10"></div>' +
      '<div class="absolute -bottom-32 -left-32 h-96 w-96 rounded-full bg-warning-100/60 blur-3xl dark:bg-brand-700/10"></div></div>' +
      '<div class="relative w-full max-w-md">' +
      '<div class="mb-6 flex flex-col items-center">' +
      '<a href="index.html" class="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-500 text-white shadow-theme-md">' + icon('library', { size: 26 }) + '</a>' +
      '<h1 class="mt-5 text-title-sm font-bold text-heading">' + esc(title) + '</h1>' +
      '<p class="mt-2 text-center text-sm text-muted">' + esc(subtitle) + '</p></div>' +
      '<div class="surface-card rounded-2xl border p-6 shadow-theme-md md:p-8">' + inner + '</div>' +
      (footer ? '<p class="mt-6 text-center text-sm text-muted">' + footer + '</p>' : '') +
      '<p class="mt-6 text-center text-xs text-muted"><a href="index.html" class="hover:text-brand-500">← ' + esc(t('brand')) + '</a></p>' +
      '</div></div>'
    );
  }

  /** notice(tone, iconName, title, bodyHtml) — a caixa de aviso da circulação. */
  const NOTICE_TONE = {
    success: 'border-success-200 bg-success-50 text-success-700 dark:border-success-500/30 dark:bg-success-500/10 dark:text-success-500',
    error: 'border-error-200 bg-error-50 text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-500',
    warning: 'border-warning-200 bg-warning-50 text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-500',
    info: 'border-blue-light-200 bg-blue-light-50 text-blue-light-700 dark:border-blue-light-500/30 dark:bg-blue-light-500/10 dark:text-blue-light-500',
  };

  function notice(tone, iconName, title, body) {
    return (
      '<div class="rounded-xl border p-4 ' + NOTICE_TONE[tone] + '">' +
      '<p class="flex items-center gap-2 text-sm font-semibold">' + icon(iconName, { size: 17 }) + esc(title) + '</p>' +
      (body ? '<div class="mt-2 text-sm">' + body + '</div>' : '') +
      '</div>'
    );
  }

  // ---- Gráfico (ApexCharts por CDN, script clássico) ----------------------

  /* Registro por id: o nó do gráfico é recriado a cada render, então guardar a
     instância pelo elemento não bastaria — a antiga ficaria viva com os
     listeners de resize dela. */
  const charts = {};

  /**
   * chart(el, { type, series, height, options })
   *
   * `...options` entra PRIMEIRO no merge, como no ApexChart.tsx: se entrasse
   * por último, sobrescreveria o `chart`/`grid`/`tooltip` já mesclados e
   * traria de volta a barra de ferramentas e o `foreColor` padrão.
   */
  function chart(el, o) {
    if (!el || !global.ApexCharts) return null;
    const dark = State.get().darkMode;
    const fg = dark ? '#98a2b3' : '#667085';
    const grid = dark ? '#1f2937' : '#e4e7ec';
    const opts = o.options || {};

    const merged = Object.assign({}, opts, {
      chart: Object.assign(
        { type: o.type, height: o.height || 300, fontFamily: 'Outfit, sans-serif', foreColor: fg, toolbar: { show: false }, zoom: { enabled: false } },
        opts.chart
      ),
      series: o.series,
      colors: opts.colors || ['#7a5af8', '#12b76a', '#f79009', '#f04438', '#0ba5ec'],
      grid: Object.assign({ borderColor: grid, strokeDashArray: 4 }, opts.grid),
      tooltip: Object.assign({ theme: dark ? 'dark' : 'light' }, opts.tooltip),
      legend: Object.assign({ labels: { colors: fg } }, opts.legend),
      dataLabels: Object.assign({ enabled: false }, opts.dataLabels),
      stroke: Object.assign({ curve: 'smooth', width: 2 }, opts.stroke),
    });

    const key = el.id || 'chart';
    if (charts[key]) {
      try {
        charts[key].destroy();
      } catch (_) {}
    }
    const instance = new global.ApexCharts(el, merged);
    instance.render();
    charts[key] = instance;
    return instance;
  }

  // ---- Componentes do vertical -------------------------------------------

  const COVER_DIMS = { sm: { w: 160, h: 230 }, md: { w: 320, h: 460 }, lg: { w: 520, h: 740 } };

  /**
   * Capa da obra em proporção de livro (2:3).
   *
   * A imagem é determinística pela semente da obra, e a classe `object-cover`
   * ativa o fundo escuro de segurança do `app.css` — se a foto não carregar, o
   * selo de disponibilidade sobreposto continua legível.
   */
  function workCover(work, size, className) {
    const d = COVER_DIMS[size || 'md'];
    return (
      '<img src="' + esc(Data.lbImage(work.coverSeed, d.w, d.h)) + '" alt="' + esc(work.title) +
      '" loading="lazy" width="' + d.w + '" height="' + d.h + '" class="aspect-[2/3] w-full rounded-lg object-cover ' + (className || '') + '"/>'
    );
  }

  /**
   * Card da obra na vitrine e na busca.
   *
   * A disponibilidade vem de `availabilityOf`, calculada aqui a partir de
   * `copies` e `loans` — o card não recebe nem guarda um "disponível".
   */
  function workCard(work, copies, loans, subjects, opts) {
    opts = opts || {};
    const info = Query.availabilityOf(copies, loans, work.id);
    const subject = Query.subjectById(subjects, work.subjectIds[0]);
    const href = 'obra.html?slug=' + encodeURIComponent(work.slug);

    if (opts.view === 'list') {
      return (
        '<a href="' + href + '" class="surface-card group flex gap-4 rounded-xl border p-4 transition hover:shadow-theme-md">' +
        '<div class="w-16 shrink-0 sm:w-20">' + workCover(work, 'sm') + '</div>' +
        '<div class="min-w-0 flex-1">' +
        '<p class="truncate text-sm font-semibold text-heading group-hover:text-brand-600 dark:group-hover:text-brand-400">' + esc(work.title) + '</p>' +
        '<p class="truncate text-xs text-muted">' + esc(work.authors.join(', ')) + '</p>' +
        '<p class="mt-1 text-xs text-muted">' + esc(work.publisher + ' · ' + work.year + ' · ' + work.edition) + '</p>' +
        '<div class="mt-2.5 flex flex-wrap items-center gap-2">' + availabilityPill(info, { size: 'sm' }) +
        (subject
          ? '<span class="rounded-full px-2 py-0.5 text-[11px] font-medium" style="background-color:' + esc(subject.color) + '1f;color:' + esc(subject.color) + '">' + esc(subject.name) + '</span>'
          : '') +
        '</div></div>' +
        '<div class="hidden shrink-0 flex-col items-end justify-center text-right sm:flex">' +
        '<span class="text-xs text-muted">' + esc(t('common.copiesCount', { count: info.total })) + '</span>' +
        (opts.footer ? '<span class="mt-1 text-xs font-medium text-heading">' + esc(opts.footer) + '</span>' : '') +
        '</div></a>'
      );
    }

    return (
      '<a href="' + href + '" class="surface-card group flex flex-col overflow-hidden rounded-xl border transition hover:shadow-theme-md">' +
      '<div class="relative isolate p-3 pb-0">' + workCover(work, 'md') + '</div>' +
      '<div class="flex flex-1 flex-col p-4 pt-3">' +
      '<p class="line-clamp-2 text-sm font-semibold text-heading group-hover:text-brand-600 dark:group-hover:text-brand-400">' + esc(work.title) + '</p>' +
      '<p class="mt-1 truncate text-xs text-muted">' + esc(work.authors.join(', ')) + '</p>' +
      '<div class="mt-auto pt-3">' + availabilityPill(info, { size: 'sm' }) +
      (opts.footer ? '<p class="mt-2 text-[11px] text-muted">' + esc(opts.footer) + '</p>' : '') +
      '</div></div></a>'
    );
  }

  /**
   * Uma linha da lista de exemplares: tombo, localização e situação.
   *
   * A situação exibida é `copyStateOf`, que combina o estado do objeto com o
   * empréstimo ativo — um exemplar marcado "no acervo" mas com empréstimo em
   * aberto aparece como emprestado, e é quem está com ele que a linha mostra.
   */
  function copyRow(copy, loans, readers, opts) {
    opts = opts || {};
    const state = Query.copyStateOf(copy, loans);
    const loan = Query.activeLoanOfCopy(loans, copy.id);
    const holder = loan && readers ? Query.readerById(readers, loan.readerId) : undefined;

    const line = holder
      ? esc(holder.name + ' · ' + t('due.dueAt') + ' ' + fmtDate(loan.dueAt))
      : copy.note
        ? esc(copy.note)
        : esc(t('work.acquiredAt') + ' ' + fmtDate(copy.acquiredAt));

    const clickable = !!opts.selectAttr;
    const tag = clickable ? 'button' : 'div';
    const attrs = clickable ? ' type="button" ' + opts.selectAttr + '="' + copy.id + '"' : '';

    return (
      '<' + tag + attrs + ' class="flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition ' +
      (opts.selected ? 'border-brand-500 bg-brand-25 dark:bg-brand-500/10' : 'border-themed') +
      (clickable ? ' hover:border-brand-300' : '') + '">' +
      '<span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-muted dark:bg-gray-800">' +
      icon('barcode', { size: 18 }) + '</span>' +
      '<div class="min-w-0 flex-1">' +
      '<p class="flex flex-wrap items-center gap-x-2 text-sm font-semibold text-heading">' +
      '<span class="font-mono">' + esc(copy.tombo) + '</span>' +
      '<span class="text-xs font-normal text-muted">' + esc(copy.shelf) + '</span></p>' +
      '<p class="mt-0.5 truncate text-xs text-muted">' + line + '</p></div>' +
      statusPill('copy', state, 'sm') +
      (opts.actions ? '<div class="shrink-0">' + opts.actions + '</div>' : '') +
      '</' + tag + '>'
    );
  }

  /** loanRow({ loan, copy, work, reader, now, linkWork, actions, extra }) */
  function loanRow(o) {
    const linkWork = o.linkWork !== false;
    const title = '<p class="truncate text-sm font-semibold text-heading">' + esc(o.work.title) + '</p>';
    return (
      '<div class="surface-card flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center">' +
      '<img src="' + esc(Data.lbImage(o.work.coverSeed, 80, 120)) + '" alt="" width="40" height="60" loading="lazy" class="h-15 w-10 shrink-0 rounded object-cover"/>' +
      '<div class="min-w-0 flex-1">' +
      (linkWork
        ? '<a href="obra.html?slug=' + encodeURIComponent(o.work.slug) + '" class="block min-w-0 hover:text-brand-600 dark:hover:text-brand-400">' + title + '</a>'
        : title) +
      '<p class="mt-0.5 truncate text-xs text-muted"><span class="font-mono">' + esc(o.copy.tombo) + '</span>' +
      (o.reader ? esc(' · ' + o.reader.name) : '') + esc(' · ' + t('due.lentAt') + ' ' + fmtDate(o.loan.lentAt)) + '</p>' +
      (o.extra ? '<div class="mt-2">' + o.extra + '</div>' : '') +
      '</div>' +
      '<div class="flex shrink-0 flex-wrap items-center gap-3"><div class="text-right">' +
      '<p class="text-[11px] uppercase tracking-wide text-muted">' + esc(t('due.dueAt')) + '</p>' +
      '<p class="text-sm font-medium text-heading">' + esc(fmtDate(o.loan.dueAt)) + '</p></div>' +
      dueBadge(o.loan, o.now, 'sm') +
      (o.actions || '') +
      '</div></div>'
    );
  }

  const HOLD_OPEN = ['disponivel', 'fila'];

  /**
   * A fila de reserva da obra.
   *
   * A posição não é gravada: é o índice na ordem de `createdAt` entre as
   * reservas em `fila`. A reserva já separada no balcão aparece no topo, fora
   * da numeração, com o prazo de retirada e o aviso de vencimento.
   */
  function holdQueue(holds, readers, at, opts) {
    opts = opts || {};
    const ready = holds.filter((h) => h.status === 'disponivel').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const queued = holds.filter((h) => h.status === 'fila').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const closed = opts.showClosed
      ? holds.filter((h) => HOLD_OPEN.indexOf(h.status) === -1).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      : [];

    if (!ready.length && !queued.length && !closed.length) {
      return '<p class="py-6 text-center text-sm text-muted">' + esc(opts.emptyLabel || t('holds.empty')) + '</p>';
    }

    const line = (hold, position) => {
      const reader = Query.readerById(readers, hold.readerId);
      const left = Query.holdDaysLeft(hold, at);
      const expired = Query.holdExpired(hold, at);

      const mark =
        position !== null
          ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-400'
          : hold.status === 'disponivel'
            ? 'bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-500'
            : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400';

      const detail =
        hold.status === 'disponivel' && hold.expiresAt
          ? expired
            ? '<span class="text-error-500">' + esc(t('holds.expiredToday')) + '</span>'
            : esc(t('holds.expiresAt') + ' ' + fmtDate(hold.expiresAt) + ' · ' + t('holds.expiresIn', { count: left }))
          : esc(t('holds.createdAt') + ' ' + fmtDate(hold.createdAt));

      return (
        '<li class="flex items-center gap-3 py-3">' +
        '<span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ' + mark + '">' +
        (position !== null
          ? position
          : icon(hold.status === 'disponivel' ? 'check' : 'minus', { size: 15, strokeWidth: 2.6 })) +
        '</span>' +
        avatar(reader && reader.avatar, reader && reader.name, 'sm') +
        '<div class="min-w-0 flex-1">' +
        '<p class="truncate text-sm font-medium text-heading">' + esc(reader ? reader.name : '—') + '</p>' +
        '<p class="truncate text-xs text-muted">' + detail + '</p></div>' +
        statusPill('hold', hold.status, 'sm') +
        (opts.actions ? '<div class="shrink-0">' + opts.actions(hold) + '</div>' : '') +
        '</li>'
      );
    };

    return (
      '<ul class="divide-y divide-themed">' +
      ready.map((h) => line(h, null)).join('') +
      queued.map((h, i) => line(h, i + 1)).join('') +
      closed.map((h) => line(h, null)).join('') +
      '</ul>'
    );
  }

  /**
   * A memória do cálculo da multa.
   *
   * Não faz conta nenhuma: recebe o `FineBreakdown` de `fineFor` e escreve,
   * linha a linha, como se chegou ao valor — dias corridos, valor por dia,
   * subtotal, o teto do valor de reposição e, quando é o caso, a isenção do
   * perfil. É o que separa "a multa é 18,00" de "a multa é 18,00 porque".
   */
  function fineMemo(breakdown, opts) {
    opts = opts || {};

    const label = (key, value) => {
      switch (key) {
        case 'days':
          return { text: t('fines.memo.days'), value: value };
        case 'perDay':
          return { text: t('fines.memo.perDay'), value: fmtCurrency(Number(value)) };
        case 'subtotal':
          return { text: t('fines.memo.subtotal'), value: fmtCurrency(Number(value)) };
        case 'cap':
          return { text: t('fines.memo.cap'), value: fmtCurrency(Number(value)) };
        case 'capApplied':
          return { text: t('fines.memo.capApplied', { value: fmtCurrency(Number(value)) }), value: '' };
        default:
          return { text: t('fines.memo.exempt', { value: t('profile.' + value) }), value: '' };
      }
    };

    return (
      '<div class="' + (opts.compact ? '' : 'surface-card rounded-xl border p-4') + '">' +
      (opts.compact
        ? ''
        : '<div class="mb-3"><p class="flex items-center gap-2 text-sm font-semibold text-heading">' +
          icon('calculator', { size: 16, className: 'text-brand-500' }) + esc(t('fines.memoTitle')) + '</p>' +
          '<p class="mt-0.5 text-xs text-muted">' + esc(t('fines.memoDesc')) + '</p></div>') +
      '<dl class="space-y-1.5 text-sm">' +
      breakdown.steps
        .map((step) => {
          const cell = label(step.key, step.value);
          const highlight = step.key === 'capApplied' || step.key === 'exempt';
          return (
            '<div class="flex items-baseline justify-between gap-3' +
            (highlight ? ' rounded-lg bg-warning-50 px-2 py-1 dark:bg-warning-500/10' : '') + '">' +
            '<dt class="' + (highlight ? 'text-xs font-medium text-warning-700 dark:text-warning-500' : 'text-muted') + '">' +
            esc(cell.text) + '</dt>' +
            (cell.value ? '<dd class="font-medium tabular-nums text-body">' + esc(cell.value) + '</dd>' : '') +
            '</div>'
          );
        })
        .join('') +
      '</dl>' +
      '<div class="mt-3 flex items-baseline justify-between gap-3 border-t border-themed pt-3">' +
      '<span class="text-sm font-semibold text-heading">' + esc(t('fines.colAmount')) + '</span>' +
      '<span class="text-lg font-bold tabular-nums ' +
      (breakdown.amount > 0 ? 'text-error-600 dark:text-error-500' : 'text-success-600') + '">' +
      esc(fmtCurrency(breakdown.amount)) + '</span></div>' +
      (opts.growing && breakdown.amount > 0 && !breakdown.capApplied
        ? '<p class="mt-2 flex items-center gap-1.5 text-xs text-warning-600 dark:text-warning-500">' +
          icon('clock', { size: 13 }) + esc(t('fines.growing')) + '</p>'
        : '') +
      '</div>'
    );
  }

  /**
   * Busca de leitor no balcão.
   *
   * Cada resultado já mostra o que decide o empréstimo: o perfil (que define
   * prazo e limite), quantos itens a pessoa tem em mãos contra o máximo do
   * perfil, e se o cadastro está suspenso.
   *
   * readerPicker({ readers, loans, rules, value, term, inputId, pickAttr, clearAttr, limit })
   */
  function readerPicker(o) {
    if (o.value) {
      const inHand = Query.activeLoansOfReader(o.loans, o.value.id).length;
      const max = o.rules.term[o.value.profile].maxItems;
      return (
        '<div class="flex items-center gap-3 rounded-xl border border-brand-300 bg-brand-25 p-4 dark:border-brand-500/40 dark:bg-brand-500/10">' +
        avatar(o.value.avatar, o.value.name, 'md') +
        '<div class="min-w-0 flex-1">' +
        '<p class="truncate text-sm font-semibold text-heading">' + esc(o.value.name) + '</p>' +
        '<p class="truncate text-xs text-muted">' + esc(o.value.registration + ' · ' + t('circulation.inHand', { items: inHand, max: max })) + '</p></div>' +
        statusPill('profile', o.value.profile, 'sm') +
        '<button type="button" ' + o.clearAttr + ' aria-label="' + esc(t('common.remove')) +
        '" class="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:text-heading">' + icon('x', { size: 16 }) + '</button>' +
        '</div>'
      );
    }

    const q = String(o.term || '').trim().toLowerCase();
    const results = q
      ? o.readers
          .filter(
            (r) =>
              r.name.toLowerCase().indexOf(q) !== -1 ||
              r.email.toLowerCase().indexOf(q) !== -1 ||
              r.registration.toLowerCase().indexOf(q) !== -1
          )
          .slice(0, o.limit || 6)
      : [];

    return (
      '<div><div class="relative">' +
      '<span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">' + icon('search', { size: 16 }) + '</span>' +
      '<input id="' + esc(o.inputId) + '" value="' + esc(o.term || '') + '" placeholder="' + esc(t('circulation.readerPlaceholder')) +
      '" class="focus-ring h-11 w-full rounded-lg border border-themed bg-transparent pl-9 pr-3 text-sm text-body"/></div>' +
      (q
        ? '<ul class="mt-2 divide-y divide-themed overflow-hidden rounded-xl border border-themed">' +
          results
            .map((reader) => {
              const inHand = Query.activeLoansOfReader(o.loans, reader.id).length;
              const max = o.rules.term[reader.profile].maxItems;
              return (
                '<li><button type="button" ' + o.pickAttr + '="' + reader.id + '"' +
                ' class="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-gray-50 dark:hover:bg-gray-800">' +
                avatar(reader.avatar, reader.name, 'sm') +
                '<div class="min-w-0 flex-1">' +
                '<p class="truncate text-sm font-medium text-heading">' + esc(reader.name) + '</p>' +
                '<p class="truncate text-xs text-muted">' + esc(reader.registration + ' · ' + t('circulation.inHand', { items: inHand, max: max })) + '</p></div>' +
                (!reader.active
                  ? '<span class="rounded-full bg-error-50 px-2 py-0.5 text-[11px] font-medium text-error-600 dark:bg-error-500/15 dark:text-error-500">' + esc(t('readers.suspended')) + '</span>'
                  : '') +
                statusPill('profile', reader.profile, 'sm') +
                '</button></li>'
              );
            })
            .join('') +
          (results.length ? '' : '<li class="px-4 py-6 text-center text-sm text-muted">' + esc(t('circulation.noReader')) + '</li>') +
          '</ul>'
        : '') +
      '</div>'
    );
  }

  /**
   * O campo de tombo do balcão, com leitura simulada.
   *
   * O leitor de código de barras de uma biblioteca digita o tombo e dá Enter —
   * é exatamente o que este campo faz. O botão "simular leitura" sorteia um
   * tombo plausível para a aba atual, para a demonstração não exigir que
   * ninguém decore um número.
   *
   * scanner({ formId, inputId, simulateAttr, value, error, placeholder })
   */
  function scanner(o) {
    return (
      '<div><form id="' + esc(o.formId) + '" class="flex flex-col gap-2 sm:flex-row">' +
      '<div class="relative flex-1">' +
      '<span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">' + icon('barcode', { size: 18 }) + '</span>' +
      '<input id="' + esc(o.inputId) + '" value="' + esc(o.value || '') + '" placeholder="' + esc(o.placeholder || t('circulation.scanPlaceholder')) +
      '" class="focus-ring h-11 w-full rounded-lg border border-themed bg-transparent pl-10 pr-3 font-mono text-sm text-body"/></div>' +
      '<div class="flex gap-2">' +
      '<button type="submit" class="flex h-11 items-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white transition hover:bg-brand-600">' +
      icon('check', { size: 16 }) + esc(t('common.confirm')) + '</button>' +
      '<button type="button" ' + o.simulateAttr + ' class="flex h-11 items-center gap-2 rounded-lg border border-themed px-4 text-sm font-medium text-body transition hover:bg-gray-50 dark:hover:bg-gray-800">' +
      icon('zap', { size: 16 }) + esc(t('circulation.scanSimulate')) + '</button></div></form>' +
      (o.error
        ? '<p class="mt-2 text-xs text-error-500">' + esc(o.error) + '</p>'
        : '<p class="mt-2 text-xs text-muted">' + esc(t('circulation.scanHint')) + '</p>') +
      '</div>'
    );
  }

  // ---- Cascas -------------------------------------------------------------

  const PUBLIC_LINKS = [
    { href: 'index.html', key: 'nav.home', match: ['index.html', ''] },
    { href: 'acervo.html', key: 'nav.catalog', match: ['acervo.html', 'obra.html'] },
    { href: 'minha-estante.html', key: 'nav.myShelf', match: ['minha-estante.html'] },
    { href: 'como-funciona.html', key: 'nav.howItWorks', match: ['como-funciona.html'] },
  ];

  function currentFile() {
    const file = location.pathname.split('/').pop();
    return file || 'index.html';
  }

  function langDropdown(id) {
    const current = I18n.LANGUAGES.find((l) => l.code === lang()) || I18n.LANGUAGES[0];
    return (
      '<div class="relative" data-menu-root>' +
      '<button type="button" data-menu-toggle="' + id + '" aria-label="Language" title="' + esc(current.label) +
      '" class="flex h-10 w-10 items-center justify-center rounded-full border border-themed text-base hover:bg-gray-50 dark:hover:bg-gray-800">' +
      '<span aria-hidden="true">' + current.flag + '</span></button>' +
      '<div id="' + id + '" class="surface-card absolute right-0 z-50 mt-3 hidden w-44 rounded-xl border py-1 shadow-theme-lg">' +
      I18n.LANGUAGES.map(
        (l) =>
          '<button type="button" data-lang="' + l.code + '" class="flex w-full items-center gap-2 px-4 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 ' +
          (l.code === current.code ? 'font-medium text-brand-600' : 'text-body') + '">' +
          '<span aria-hidden="true">' + l.flag + '</span>' + esc(l.label) +
          (l.code === current.code ? icon('check', { size: 14, className: 'ml-auto' }) : '') + '</button>'
      ).join('') +
      '</div></div>'
    );
  }

  function renderPublicNavbar() {
    const st = LB.get();
    const file = currentFile();
    const dark = State.get().darkMode;
    const authed = Auth.isAuthenticated();

    // O contador é a soma do que o visitante tem em mãos com as filas em que está.
    const myCount =
      Query.activeLoansOfReader(st.loans, LB.VISITOR_READER_ID).length +
      Query.holdsOfReader(st.holds, LB.VISITOR_READER_ID).filter(
        (h) => h.status === 'fila' || h.status === 'disponivel'
      ).length;

    const nav = PUBLIC_LINKS.map((l) => {
      const active = l.match.indexOf(file) !== -1;
      return (
        '<a href="' + l.href + '" class="rounded-lg px-3 py-2 text-sm font-medium transition ' +
        (active ? 'text-brand-600 dark:text-brand-400' : 'text-body hover:text-heading') + '">' +
        esc(t(l.key)) +
        (l.href === 'minha-estante.html' && myCount > 0
          ? '<span class="ml-1.5 rounded-full bg-brand-50 px-1.5 py-0.5 text-[11px] font-semibold text-brand-600 dark:bg-brand-500/15 dark:text-brand-400">' + myCount + '</span>'
          : '') +
        '</a>'
      );
    }).join('');

    const actions = authed
      ? '<a href="app.html" class="hidden h-10 items-center rounded-lg bg-brand-500 px-4 text-sm font-medium text-white transition hover:bg-brand-600 sm:flex">' + esc(t('nav.dashboard')) + '</a>'
      : '<a href="login.html" class="hidden h-10 items-center rounded-lg border border-themed px-4 text-sm font-medium text-body transition hover:bg-gray-50 dark:hover:bg-gray-800 sm:flex">' + esc(t('nav.login')) + '</a>' +
        '<a href="registro.html" class="hidden h-10 items-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white transition hover:bg-brand-600 sm:flex">' +
        icon('user', { size: 16 }) + esc(t('nav.register')) + '</a>';

    const mobileActions = authed
      ? '<a href="app.html" class="flex h-11 items-center justify-center rounded-lg bg-brand-500 text-sm font-medium text-white">' + esc(t('nav.dashboard')) + '</a>'
      : '<a href="login.html" class="flex h-11 items-center justify-center rounded-lg border border-themed text-sm font-medium text-body">' + esc(t('nav.login')) + '</a>' +
        '<a href="registro.html" class="flex h-11 items-center justify-center rounded-lg bg-brand-500 text-sm font-medium text-white">' + esc(t('nav.register')) + '</a>';

    return (
      '<header id="public-navbar" class="sticky top-0 z-40 border-b border-transparent bg-transparent transition-colors">' +
      '<div class="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">' +
      '<a href="index.html" class="flex shrink-0 items-center gap-2.5">' +
      '<span class="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500 text-white shadow-theme-md">' + icon('library', { size: 18 }) + '</span>' +
      '<span class="text-lg font-bold text-heading">' + esc(t('brand')) + '</span></a>' +
      '<nav class="ml-6 hidden items-center gap-1 lg:flex">' + nav + '</nav>' +
      '<div class="ml-auto flex items-center gap-1 sm:gap-2">' +
      '<button type="button" data-toggle-dark aria-label="' + esc(t('common.theme')) + '" class="flex h-10 w-10 items-center justify-center rounded-full border border-themed text-body transition hover:bg-gray-50 dark:hover:bg-gray-800">' +
      icon(dark ? 'sun' : 'moon', { size: 18 }) + '</button>' +
      langDropdown('lang-menu-public') + actions +
      '<button type="button" data-toggle-mobile-nav aria-label="Menu" class="flex h-10 w-10 items-center justify-center rounded-lg text-body lg:hidden">' +
      icon('menu', { size: 22 }) + '</button>' +
      '</div></div>' +
      '<div id="mobile-nav" class="surface-card hidden border-t border-themed lg:hidden">' +
      '<nav class="flex flex-col gap-1 px-4 py-4 sm:px-6">' +
      PUBLIC_LINKS.map(
        (l) => '<a href="' + l.href + '" class="rounded-lg px-3 py-2.5 text-sm font-medium text-body hover:bg-gray-50 dark:hover:bg-gray-800">' + esc(t(l.key)) + '</a>'
      ).join('') +
      '<div class="mt-2 flex flex-col gap-2 border-t border-themed pt-3">' + mobileActions + '</div>' +
      '</nav></div></header>'
    );
  }

  function renderPublicFooter() {
    const st = LB.get();
    const year = new Date().getFullYear();
    const link = (href, label) => '<a href="' + href + '" class="text-muted transition hover:text-brand-600">' + esc(label) + '</a>';

    return (
      '<footer class="surface-card border-t border-themed">' +
      '<div class="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">' +
      '<div class="flex flex-col items-start justify-between gap-8 lg:flex-row"><div class="max-w-sm">' +
      '<a href="index.html" class="flex items-center gap-2.5">' +
      '<span class="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500 text-white">' + icon('library', { size: 18 }) + '</span>' +
      '<span class="text-lg font-bold text-heading">' + esc(t('brand')) + '</span></a>' +
      '<p class="mt-4 text-sm text-muted">' + esc(t('footer.tagline')) + '</p></div>' +
      '<div class="flex flex-wrap gap-x-10 gap-y-2 text-sm">' +
      link('acervo.html', t('nav.catalog')) +
      st.subjects.slice(0, 4).map((s) => link('acervo.html?assunto=' + encodeURIComponent(s.slug), s.name)).join('') +
      link('como-funciona.html', t('nav.howItWorks')) +
      link('minha-estante.html', t('nav.myShelf')) +
      '</div></div>' +
      '<div class="mt-10 grid gap-6 border-t border-themed pt-8 sm:grid-cols-3">' +
      st.branches
        .map(
          (b) =>
            '<div><p class="text-sm font-semibold text-heading">' + esc(b.name) + '</p>' +
            '<p class="mt-1 text-xs text-muted">' + esc(b.address) + '</p>' +
            '<p class="mt-0.5 text-xs text-muted">' + esc(b.weekdays + ' · ' + b.phone) + '</p></div>'
        )
        .join('') +
      '</div>' +
      '<div class="mt-8 flex flex-col items-center justify-between gap-4 border-t border-themed pt-6 sm:flex-row">' +
      '<p class="text-xs text-muted">© ' + year + ' ' + esc(t('brand')) + '. ' + esc(t('footer.rights')) + '</p>' +
      '<div class="flex flex-wrap items-center justify-center gap-4 text-xs text-muted">' +
      '<a href="como-funciona.html" class="hover:text-brand-500">' + esc(t('footer.notice')) + '</a>' +
      '<a href="#" class="hover:text-brand-500">' + esc(t('footer.privacy')) + '</a>' +
      '<a href="#" class="hover:text-brand-500">' + esc(t('footer.terms')) + '</a>' +
      '</div></div></div></footer>'
    );
  }

  const APP_SECTIONS = [
    {
      titleKey: 'appNav.counterSection',
      items: [
        { href: 'app.html', labelKey: 'appNav.dashboard', icon: 'dashboard' },
        { href: 'app-circulacao.html', labelKey: 'appNav.circulation', icon: 'barcode' },
        { href: 'app-reservas.html', labelKey: 'appNav.holds', icon: 'bookmark' },
        { href: 'app-multas.html', labelKey: 'appNav.fines', icon: 'banknote' },
      ],
    },
    {
      titleKey: 'appNav.collectionSection',
      items: [
        { href: 'app-acervo.html', labelKey: 'appNav.collection', icon: 'book', match: ['app-acervo.html', 'app-obra.html'] },
        { href: 'app-leitores.html', labelKey: 'appNav.readers', icon: 'users' },
        { href: 'app-relatorios.html', labelKey: 'appNav.reports', icon: 'bar-chart' },
      ],
    },
    {
      titleKey: 'appNav.accountSection',
      items: [{ href: 'app-configuracoes.html', labelKey: 'appNav.settings', icon: 'settings' }],
    },
  ];

  function renderSidebar() {
    const ui = State.get();
    const st = LB.get();
    const overdue = Query.overdueLoans(st.loans, now()).length;
    const ready = st.holds.filter((h) => h.status === 'disponivel').length;
    const file = currentFile();
    const collapsed = ui.sidebarCollapsed;

    const navClass = (active) =>
      'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ' +
      (collapsed ? 'justify-center ' : '') +
      (active ? 'is-sidebar-active' : 'is-sidebar-inactive');

    return (
      '<aside id="app-sidebar" style="width:' + (collapsed ? '90px' : '280px') + '"' +
      ' class="surface-sidebar fixed left-0 top-0 z-50 flex h-screen flex-col overflow-y-hidden border-r px-4 transition-[transform,width] duration-300 lg:static lg:translate-x-0 ' +
      (ui.sidebarMobileOpen ? 'translate-x-0' : '-translate-x-full') + '">' +
      '<div class="flex items-center pb-6 pt-7 ' + (collapsed ? 'justify-center' : 'justify-between') + '">' +
      '<a href="app.html" class="flex items-center gap-2.5">' +
      '<span class="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-500 text-white shadow-theme-sm">' + icon('library', { size: 18 }) + '</span>' +
      (collapsed ? '' : '<span data-brand-text class="text-lg font-semibold">' + esc(t('brand')) + '</span>') + '</a>' +
      (collapsed
        ? ''
        : '<button type="button" data-toggle-sidebar title="' + esc(t('appNav.collapse')) +
          '" class="is-sidebar-inactive hidden h-8 w-8 items-center justify-center rounded-lg border border-themed lg:flex">' +
          icon('chevron-right', { size: 14, className: 'rotate-180' }) + '</button>') +
      '</div>' +
      '<div class="no-scrollbar flex flex-col gap-5 overflow-y-auto pb-4">' +
      APP_SECTIONS.map(
        (section) =>
          '<nav>' +
          (collapsed ? '' : '<h3 class="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider">' + esc(t(section.titleKey)) + '</h3>') +
          '<ul class="flex flex-col gap-1">' +
          section.items
            .map((item) => {
              const active = (item.match || [item.href]).indexOf(file) !== -1;
              return (
                '<li><a href="' + item.href + '" class="' + navClass(active) + '"' +
                (collapsed ? ' title="' + esc(t(item.labelKey)) + '"' : '') + '>' +
                icon(item.icon, { size: 20 }) +
                (collapsed ? '' : '<span class="min-w-0 flex-1 truncate">' + esc(t(item.labelKey)) + '</span>') +
                (!collapsed && item.href === 'app-multas.html' && overdue > 0
                  ? '<span class="rounded-full bg-error-500 px-2 py-0.5 text-[11px] font-semibold text-white">' + overdue + '</span>'
                  : '') +
                (!collapsed && item.href === 'app-reservas.html' && ready > 0
                  ? '<span class="rounded-full bg-success-500 px-2 py-0.5 text-[11px] font-semibold text-white">' + ready + '</span>'
                  : '') +
                '</a></li>'
              );
            })
            .join('') +
          '</ul></nav>'
      ).join('') +
      '</div>' +
      '<div class="mt-auto space-y-3 border-t border-themed py-4">' +
      (collapsed
        ? ''
        : '<div class="rounded-xl bg-brand-50 p-4 dark:bg-brand-500/10">' +
          '<p class="text-xs font-medium text-muted">' + esc(t('appNav.readyTitle')) + '</p>' +
          '<p class="mt-0.5 text-sm font-semibold text-heading">' + esc(t('appNav.readyDesc', { count: ready })) + '</p>' +
          '<a href="app-reservas.html" class="mt-3 flex h-9 w-full items-center justify-center rounded-lg bg-brand-500 text-xs font-medium text-white transition hover:bg-brand-600">' +
          esc(t('appNav.openCirculation')) + '</a></div>') +
      '<button type="button" data-logout class="' + navClass(false) + ' w-full"' + (collapsed ? ' title="' + esc(t('appNav.logout')) + '"' : '') + '>' +
      icon('logout', { size: 20 }) + (collapsed ? '' : '<span>' + esc(t('appNav.logout')) + '</span>') + '</button>' +
      '</div></aside>'
    );
  }

  function renderTopbar() {
    const user = Auth.getUser();
    const dark = State.get().darkMode;
    const st = LB.get();
    const at = now();

    // As notificações saem das mesmas derivações das telas: reserva separada no
    // balcão e empréstimo vencido. Nada é gravado como "notificação".
    const notifications = [];
    st.holds
      .filter((h) => h.status === 'disponivel')
      .slice(0, 2)
      .forEach((hold) => {
        const work = Query.workById(st.works, hold.workId);
        if (!work || !hold.expiresAt) return;
        notifications.push({ text: t('notifications.holdReady', { name: work.title }), time: fmtDate(hold.expiresAt) });
      });
    Query.overdueLoans(st.loans, at)
      .slice(0, 3)
      .forEach((loan) => {
        const copy = Query.copyById(st.copies, loan.copyId);
        const work = copy ? Query.workById(st.works, copy.workId) : undefined;
        const reader = Query.readerById(st.readers, loan.readerId);
        if (!work || !reader) return;
        notifications.push({
          text: t('notifications.overdue', { name: work.title + ' — ' + reader.name }),
          time: fmtDate(loan.dueAt),
        });
      });

    const userInitials = user ? initials(user.name) : '?';

    return (
      '<header class="surface-header sticky top-0 z-30 flex w-full border-b">' +
      '<div class="flex flex-grow items-center justify-between gap-4 px-4 py-3 md:px-6 2xl:px-10">' +
      '<div class="flex items-center gap-3">' +
      '<button type="button" data-toggle-sidebar-any aria-label="Toggle sidebar" class="flex h-10 w-10 items-center justify-center rounded-lg border border-themed text-muted hover:bg-gray-50 dark:hover:bg-gray-800">' +
      icon('menu', { size: 20 }) + '</button>' +
      '<a href="app-circulacao.html" class="hidden h-10 items-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white transition hover:bg-brand-600 sm:flex">' +
      icon('plus', { size: 18 }) + esc(t('appNav.newLoan')) + '</a></div>' +
      '<div class="flex items-center gap-2">' +
      langDropdown('lang-menu-app') +
      '<button type="button" data-toggle-dark aria-label="' + esc(t('common.theme')) + '" class="flex h-10 w-10 items-center justify-center rounded-full border border-themed text-muted hover:bg-gray-50 dark:hover:bg-gray-800">' +
      icon(dark ? 'sun' : 'moon', { size: 18 }) + '</button>' +
      '<div class="relative" data-menu-root>' +
      '<button type="button" data-menu-toggle="notif-menu" aria-label="' + esc(t('appNav.notifications')) +
      '" class="relative flex h-10 w-10 items-center justify-center rounded-full border border-themed text-muted hover:bg-gray-50 dark:hover:bg-gray-800">' +
      icon('bell', { size: 18 }) +
      (notifications.length
        ? '<span class="absolute right-1.5 top-1.5 flex h-2 w-2">' +
          '<span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-error-400 opacity-75"></span>' +
          '<span class="relative inline-flex h-2 w-2 rounded-full bg-error-500"></span></span>'
        : '') +
      '</button>' +
      '<div id="notif-menu" class="surface-card absolute right-0 z-50 mt-3 hidden w-80 max-w-[calc(100vw-2rem)] rounded-xl border shadow-theme-lg">' +
      '<div class="flex items-center justify-between border-b border-themed px-4 py-3">' +
      '<p class="text-sm font-semibold text-heading">' + esc(t('appNav.notifications')) + '</p></div>' +
      '<ul class="max-h-72 divide-y divide-themed overflow-y-auto">' +
      (notifications.length
        ? notifications
            .map(
              (n) =>
                '<li class="flex gap-3 px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-800">' +
                '<span class="mt-1 flex h-2 w-2 shrink-0 rounded-full bg-brand-500"></span>' +
                '<div class="min-w-0 flex-1"><p class="text-sm font-medium text-heading">' + esc(n.text) + '</p>' +
                '<p class="text-xs text-muted">' + esc(n.time) + '</p></div></li>'
            )
            .join('')
        : '<li class="px-4 py-6 text-center text-sm text-muted">' + esc(t('common.noResults')) + '</li>') +
      '</ul></div></div>' +
      '<div class="relative" data-menu-root>' +
      '<button type="button" data-menu-toggle="user-menu" class="ml-1 flex items-center gap-3">' +
      '<span class="hidden text-right lg:block">' +
      '<span class="block text-sm font-medium text-heading">' + esc(user ? user.name : '—') + '</span>' +
      '<span class="block text-xs text-muted">' + esc(user ? user.role : '—') + '</span></span>' +
      '<span class="flex h-10 w-10 items-center justify-center rounded-full bg-brand-500 font-semibold text-white">' + esc(userInitials) + '</span>' +
      icon('chevron-down', { size: 16, className: 'text-muted' }) + '</button>' +
      '<div id="user-menu" class="surface-card absolute right-0 z-50 mt-3 hidden w-56 rounded-xl border shadow-theme-lg">' +
      '<div class="border-b border-themed px-4 py-3">' +
      '<p class="truncate text-sm font-medium text-heading">' + esc(user ? user.name : '—') + '</p>' +
      '<p class="truncate text-xs text-muted">' + esc(user ? user.email : '') + '</p></div>' +
      '<ul class="py-1">' +
      '<li><a href="app-configuracoes.html" class="flex items-center gap-2 px-4 py-2 text-sm text-body hover:bg-gray-50 dark:hover:bg-gray-800">' +
      icon('settings', { size: 16 }) + esc(t('appNav.settings')) + '</a></li>' +
      '<li><a href="index.html" class="flex items-center gap-2 px-4 py-2 text-sm text-body hover:bg-gray-50 dark:hover:bg-gray-800">' +
      icon('globe', { size: 16 }) + esc(t('appNav.viewSite')) + '</a></li></ul>' +
      '<div class="border-t border-themed py-1">' +
      '<button type="button" data-logout class="flex w-full items-center gap-2 px-4 py-2 text-sm text-error-600 hover:bg-error-50 dark:hover:bg-error-500/10">' +
      icon('logout', { size: 16 }) + esc(t('appNav.logout')) + '</button></div>' +
      '</div></div></div></div></header>'
    );
  }

  function renderAppFooter() {
    const year = new Date().getFullYear();
    return (
      '<footer class="surface-header border-t px-4 py-4 md:px-6 2xl:px-10">' +
      '<div class="flex flex-col items-start justify-between gap-2 sm:flex-row sm:items-center">' +
      '<p class="text-xs text-muted">© ' + year + ' ' + esc(t('brand')) + '. ' + esc(t('footer.rights')) + '</p>' +
      '<div class="flex flex-wrap items-center gap-4 text-xs text-muted">' +
      '<a href="como-funciona.html" class="hover:text-brand-500">' + esc(t('footer.notice')) + '</a>' +
      '<a href="#" class="hover:text-brand-500">' + esc(t('footer.help')) + '</a>' +
      '<a href="#" class="hover:text-brand-500">' + esc(t('footer.privacy')) + '</a>' +
      '</div></div></footer>'
    );
  }

  // ---- Toasts e banner de cookies -----------------------------------------

  const TOAST_STYLE = {
    success: { border: 'border-success-200 dark:border-success-500/30', icon: 'check', color: 'text-success-500' },
    error: { border: 'border-error-200 dark:border-error-500/30', icon: 'x', color: 'text-error-500' },
    warning: { border: 'border-warning-200 dark:border-warning-500/30', icon: 'bell', color: 'text-warning-500' },
    info: { border: 'border-blue-light-200 dark:border-blue-light-500/30', icon: 'bell', color: 'text-blue-light-500' },
  };

  function renderToasts() {
    const box = document.getElementById('toast-stack');
    if (!box) return;
    box.innerHTML = State.get()
      .toasts.map((toast) => {
        const s = TOAST_STYLE[toast.type] || TOAST_STYLE.info;
        return (
          '<div class="pointer-events-auto flex w-80 max-w-[calc(100vw-2rem)] items-start gap-3 rounded-lg border bg-white p-4 shadow-theme-md dark:bg-gray-dark ' + s.border + '">' +
          icon(s.icon, { size: 20, className: s.color }) +
          '<div class="min-w-0 flex-1"><p class="text-sm font-medium text-heading">' + esc(toast.message) + '</p></div>' +
          '<button type="button" data-dismiss-toast="' + toast.id + '" class="shrink-0 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">' +
          icon('x', { size: 16 }) + '</button></div>'
        );
      })
      .join('');
  }

  /** Banner de cookies em z-[60]: acima do conteúdo, abaixo de modal e toasts. */
  function renderCookieBanner() {
    const box = document.getElementById('cookie-banner');
    if (!box) return;
    if (!State.get().showCookieBanner) {
      box.innerHTML = '';
      box.classList.add('hidden');
      return;
    }
    box.classList.remove('hidden');
    box.innerHTML =
      '<div class="surface-card mx-auto flex max-w-3xl flex-col gap-4 rounded-2xl border p-5 shadow-theme-xl sm:flex-row sm:items-center">' +
      '<span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-500 dark:bg-brand-500/15">' + icon('cookie', { size: 22 }) + '</span>' +
      '<div class="min-w-0 flex-1">' +
      '<p class="text-sm font-semibold text-heading">' + esc(t('cookie.title')) + '</p>' +
      '<p class="mt-0.5 text-xs text-muted">' + esc(t('cookie.desc')) +
      ' <a href="#" class="font-medium text-brand-500 hover:text-brand-600">' + esc(t('cookie.policy')) + '</a></p></div>' +
      '<div class="flex shrink-0 items-center gap-2">' +
      '<button type="button" data-cookie="decline" class="focus-ring rounded-lg border border-themed px-4 py-2 text-sm font-medium text-body transition hover:bg-gray-50 dark:hover:bg-gray-800">' + esc(t('cookie.decline')) + '</button>' +
      '<button type="button" data-cookie="accept" class="focus-ring rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-600">' + esc(t('cookie.accept')) + '</button>' +
      '</div></div>';
  }

  // ---- Montagem das cascas -------------------------------------------------

  function buildPublicShell() {
    document.body.innerHTML =
      '<div class="flex min-h-screen flex-col overflow-x-hidden" style="background-color:var(--tx-body-bg)">' +
      '<div id="navbar-slot"></div>' +
      '<main class="flex-1"><div id="page"></div></main>' +
      '<div id="footer-slot"></div></div>' +
      '<div id="toast-stack" class="pointer-events-none fixed top-4 right-4 z-[100] flex flex-col gap-2"></div>' +
      '<div id="cookie-banner" class="fixed inset-x-0 bottom-0 z-[60] hidden p-4"></div>';
    document.getElementById('navbar-slot').innerHTML = renderPublicNavbar();
    document.getElementById('footer-slot').innerHTML = renderPublicFooter();
    bindNavbarScroll();
  }

  function buildAppShell() {
    document.body.innerHTML =
      '<div class="flex h-screen overflow-hidden" style="background-color:var(--tx-body-bg)">' +
      '<div id="sidebar-slot"></div>' +
      '<div id="sidebar-backdrop" class="fixed inset-0 z-40 hidden bg-gray-900/50 lg:hidden"></div>' +
      '<div id="app-scroll" class="relative flex flex-1 flex-col overflow-y-auto overflow-x-hidden">' +
      '<div id="topbar-slot"></div>' +
      '<main class="flex-1"><div class="mx-auto max-w-screen-2xl p-4 md:p-6 2xl:p-10"><div id="page"></div></div></main>' +
      '<div id="footer-slot"></div></div></div>' +
      '<div id="toast-stack" class="pointer-events-none fixed top-4 right-4 z-[100] flex flex-col gap-2"></div>' +
      '<div id="cookie-banner" class="fixed inset-x-0 bottom-0 z-[60] hidden p-4"></div>';
    document.getElementById('sidebar-slot').innerHTML = renderSidebar();
    document.getElementById('topbar-slot').innerHTML = renderTopbar();
    document.getElementById('footer-slot').innerHTML = renderAppFooter();
  }

  function buildBlankShell() {
    document.body.innerHTML =
      '<div class="min-h-screen overflow-x-hidden" style="background-color:var(--tx-body-bg)"><div id="page"></div></div>' +
      '<div id="toast-stack" class="pointer-events-none fixed top-4 right-4 z-[100] flex flex-col gap-2"></div>';
  }

  function updateShell() {
    const slotNav = document.getElementById('navbar-slot');
    if (slotNav) {
      slotNav.innerHTML = renderPublicNavbar();
      bindNavbarScroll();
    }
    const slotFooter = document.getElementById('footer-slot');
    if (slotFooter) slotFooter.innerHTML = shell === 'app' ? renderAppFooter() : renderPublicFooter();
    const slotSidebar = document.getElementById('sidebar-slot');
    if (slotSidebar) slotSidebar.innerHTML = renderSidebar();
    const slotTop = document.getElementById('topbar-slot');
    if (slotTop) slotTop.innerHTML = renderTopbar();
    const backdrop = document.getElementById('sidebar-backdrop');
    if (backdrop) backdrop.classList.toggle('hidden', !State.get().sidebarMobileOpen);
  }

  let scrolled = false;
  function bindNavbarScroll() {
    const header = document.getElementById('public-navbar');
    if (!header) return;
    const apply = () => {
      const isDown = (window.scrollY || 0) > 8;
      if (isDown === scrolled && header.dataset.bound === '1') return;
      scrolled = isDown;
      header.className =
        'sticky top-0 z-40 border-b transition-colors ' +
        (isDown ? 'surface-header border-themed backdrop-blur' : 'border-transparent bg-transparent');
    };
    apply();
    if (header.dataset.bound === '1') return;
    header.dataset.bound = '1';
    window.addEventListener('scroll', apply, { passive: true });
  }

  // ---- Re-render ----------------------------------------------------------

  let rerenderQueued = false;

  /**
   * Redesenha a página inteira preservando rolagem, foco e seleção do campo
   * ativo. É isso que permite digitar na busca do acervo ou no campo de tombo
   * sem perder o cursor quando a store muda.
   */
  function rerender() {
    if (typeof global.renderPage !== 'function') return;

    const active = document.activeElement;
    const focusId = active && active.id ? active.id : null;
    let selStart = null;
    let selEnd = null;
    try {
      selStart = active.selectionStart;
      selEnd = active.selectionEnd;
    } catch (_) {}

    const scroller = document.getElementById('app-scroll');
    const scrollTop = scroller ? scroller.scrollTop : window.scrollY;

    updateShell();
    global.renderPage();
    I18n.apply(document);
    renderToasts();
    renderCookieBanner();

    if (focusId) {
      const el = document.getElementById(focusId);
      if (el && typeof el.focus === 'function') {
        el.focus({ preventScroll: true });
        if (selStart != null) {
          try {
            el.setSelectionRange(selStart, selEnd);
          } catch (_) {}
        }
      }
    }
    if (scroller) scroller.scrollTop = scrollTop;
    else window.scrollTo(0, scrollTop);
  }

  function queueRerender() {
    if (rerenderQueued) return;
    rerenderQueued = true;
    Promise.resolve().then(() => {
      rerenderQueued = false;
      rerender();
    });
  }

  // ---- Menus e cliques globais --------------------------------------------

  function closeAllMenus(except) {
    document.querySelectorAll('[data-menu-toggle]').forEach((btn) => {
      const id = btn.getAttribute('data-menu-toggle');
      if (id === except) return;
      const menu = document.getElementById(id);
      if (menu) menu.classList.add('hidden');
    });
  }

  function handleClick(e) {
    const target = e.target;

    const menuBtn = target.closest('[data-menu-toggle]');
    if (menuBtn) {
      const id = menuBtn.getAttribute('data-menu-toggle');
      const menu = document.getElementById(id);
      closeAllMenus(id);
      if (menu) menu.classList.toggle('hidden');
      return;
    }
    if (!target.closest('[data-menu-root]')) closeAllMenus();

    const langBtn = target.closest('[data-lang]');
    if (langBtn) {
      I18n.setLang(langBtn.getAttribute('data-lang')).then(() => {
        closeAllMenus();
        rerender();
      });
      return;
    }

    if (target.closest('[data-toggle-dark]')) {
      State.toggleDarkMode();
      return;
    }

    if (target.closest('[data-toggle-mobile-nav]')) {
      const nav = document.getElementById('mobile-nav');
      const btn = target.closest('[data-toggle-mobile-nav]');
      if (nav) {
        nav.classList.toggle('hidden');
        btn.innerHTML = icon(nav.classList.contains('hidden') ? 'menu' : 'x', { size: 22 });
      }
      return;
    }

    if (target.closest('[data-toggle-sidebar]')) {
      State.toggleSidebar();
      return;
    }
    if (target.closest('[data-toggle-sidebar-any]')) {
      if (window.innerWidth < 1024) State.toggleSidebarMobile();
      else State.toggleSidebar();
      return;
    }
    if (target.id === 'sidebar-backdrop') {
      State.toggleSidebarMobile(false);
      return;
    }

    if (target.closest('[data-logout]')) {
      Auth.logout();
      location.href = 'login.html';
      return;
    }

    const dismiss = target.closest('[data-dismiss-toast]');
    if (dismiss) {
      State.dismissToast(Number(dismiss.getAttribute('data-dismiss-toast')));
      return;
    }

    const cookie = target.closest('[data-cookie]');
    if (cookie) {
      if (cookie.getAttribute('data-cookie') === 'accept') State.acceptCookies();
      else State.declineCookies();
      return;
    }

    const modalClose = target.closest('[data-modal-close]');
    if (modalClose) {
      closeModal(modalClose.getAttribute('data-modal-close'));
      return;
    }
    const backdrop = target.closest('[data-modal-backdrop]');
    if (backdrop && backdrop === target) {
      closeModal(backdrop.getAttribute('data-modal-backdrop'));
      return;
    }
  }

  /** Modais e gavetas moram no DOM; abrir/fechar é responsabilidade do chamador. */
  const modalCloseHandlers = {};

  function onModalClose(id, cb) {
    modalCloseHandlers[id] = cb;
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.remove();
    document.body.style.overflow = '';
    if (modalCloseHandlers[id]) modalCloseHandlers[id]();
  }

  function openModal(html) {
    const holder = document.createElement('div');
    holder.innerHTML = html;
    const node = holder.firstElementChild;
    document.body.appendChild(node);
    document.body.style.overflow = 'hidden';
    I18n.apply(node);
    return node;
  }

  // ---- Arranque ------------------------------------------------------------

  let shell = 'public';

  function start() {
    shell = document.body.getAttribute('data-shell') || 'public';

    if (shell === 'app' && !Auth.requireAuth()) return;

    // Uma única passada na fila ao abrir: as reservas separadas que perderam a
    // validade cedem a vez antes de qualquer tela ler os dados. O "agora" é
    // resolvido aqui, uma vez, e entra como parâmetro.
    LB.refreshHolds(now());

    if (shell === 'app') buildAppShell();
    else if (shell === 'blank') buildBlankShell();
    else buildPublicShell();

    document.addEventListener('click', handleClick);
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const open = document.querySelector('[data-modal-backdrop]');
      if (open) closeModal(open.getAttribute('data-modal-backdrop'));
      closeAllMenus();
    });

    // Toda mutação do domínio ou da interface redesenha a página.
    LB.subscribe(queueRerender);
    State.subscribe(() => {
      renderToasts();
      renderCookieBanner();
      queueRerender();
    });

    if (typeof global.renderPage === 'function') global.renderPage();
    I18n.apply(document);
    renderToasts();
    renderCookieBanner();

    // Banner de cookies na primeira visita, como no React.
    if (!State.get().cookiesAccepted) setTimeout(() => State.openCookieBanner(), 800);

    startClock();

    document.addEventListener('i18n:changed', () => {
      updateShell();
    });
  }

  global.UI = {
    t: t,
    tArr: tArr,
    lang: lang,
    esc: esc,
    icon: icon,
    now: now,
    setTitle: setTitle,
    param: param,
    setParam: setParam,
    bindOnce: bindOnce,
    fmtCurrency: fmtCurrency,
    fmtDate: fmtDate,
    fmtDateTime: fmtDateTime,
    fmtDayMonth: fmtDayMonth,
    fmtMonth: fmtMonth,
    fmtNumber: fmtNumber,
    fmtPercent: fmtPercent,
    badge: badge,
    statusPill: statusPill,
    availabilityPill: availabilityPill,
    dueBadge: dueBadge,
    avatar: avatar,
    initials: initials,
    kpiCard: kpiCard,
    emptyState: emptyState,
    breadcrumb: breadcrumb,
    pageHeader: pageHeader,
    switchToggle: switchToggle,
    filterBar: filterBar,
    filterSelect: filterSelect,
    filterCheckbox: filterCheckbox,
    tabs: tabs,
    pagination: pagination,
    modal: modal,
    drawer: drawer,
    openModal: openModal,
    closeModal: closeModal,
    onModalClose: onModalClose,
    authShell: authShell,
    notice: notice,
    chart: chart,
    workCover: workCover,
    workCard: workCard,
    copyRow: copyRow,
    loanRow: loanRow,
    holdQueue: holdQueue,
    fineMemo: fineMemo,
    readerPicker: readerPicker,
    scanner: scanner,
    notify: State.notify,
    notifySuccess: State.notifySuccess,
    notifyError: State.notifyError,
    notifyWarning: State.notifyWarning,
    rerender: rerender,
    queueRerender: queueRerender,
    updateShell: updateShell,
  };

  // O dicionário precisa estar carregado antes do primeiro render.
  I18n.whenReady(start);
})(window);
