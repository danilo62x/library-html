/* ===== Regras de negócio da biblioteca — porta o src/data/query.ts do React =====

   Tudo aqui é função pura sobre as listas da store. Duas convenções valem para
   o arquivo inteiro:

   1. **O "agora" entra por parâmetro.** Nenhuma derivação chama `Date.now()`
      mais de uma vez: quem precisa da hora resolve uma vez, no topo, e passa
      adiante. Duas leituras do relógio dentro do mesmo cálculo já produziram
      resultado inconsistente em template anterior.
   2. **Nada de campo gravado onde cabe derivação.** Disponibilidade sai da
      contagem de exemplares; multa sai da conta com memória; situação do
      empréstimo sai da comparação de datas.

   As assinaturas são as mesmas do React de propósito: a página lê igual nas
   duas pilhas. */
(function (global) {
  const DAY_MS = 86400000;

  // ---- Buscas simples ---------------------------------------------------

  const workById = (list, id) => list.find((w) => w.id === id);
  const workBySlug = (list, slug) => list.find((w) => w.slug === slug);
  const copyById = (list, id) => list.find((c) => c.id === id);
  const copyByTombo = (list, tombo) =>
    list.find((c) => c.tombo.toLowerCase() === String(tombo).trim().toLowerCase());
  const readerById = (list, id) => list.find((r) => r.id === id);
  const subjectById = (list, id) => list.find((s) => s.id === id);
  const subjectBySlug = (list, slug) => list.find((s) => s.slug === slug);
  const loanById = (list, id) => list.find((l) => l.id === id);
  const holdById = (list, id) => list.find((h) => h.id === id);
  const fineOfLoan = (list, loanId) => list.find((f) => f.loanId === loanId);

  /** Dia (meia-noite local) de um instante, para agrupar por data. */
  function startOfDay(ms) {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  /** Diferença em dias corridos entre dois instantes, arredondada para baixo. */
  function daysBetween(fromMs, toMs) {
    return Math.floor((startOfDay(toMs) - startOfDay(fromMs)) / DAY_MS);
  }

  // =======================================================================
  // 1. Prazo por perfil
  // =======================================================================

  /**
   * Vencimento a partir do perfil do leitor.
   *
   * `from + rules.term[profile].days`, pulando o domingo — a biblioteca não
   * abre e devolver na segunda não pode gerar multa. O `skippedSunday` existe
   * para a tela poder dizer que a regra foi aplicada, em vez de só mostrar a data.
   */
  function dueDateFor(profile, from, rules) {
    const term = rules.term[profile];
    const fromMs = typeof from === 'number' ? from : new Date(from).getTime();

    const due = new Date(fromMs + term.days * DAY_MS);
    const skippedSunday = due.getDay() === 0;
    if (skippedSunday) due.setDate(due.getDate() + 1);
    // Devolução até o fim do expediente do dia do vencimento.
    due.setHours(19, 0, 0, 0);

    return {
      profile: profile,
      days: term.days,
      maxItems: term.maxItems,
      maxRenewals: term.maxRenewals,
      dueAt: due.toISOString(),
      skippedSunday: skippedSunday,
    };
  }

  // =======================================================================
  // 2. Obra × exemplar — a disponibilidade é derivada
  // =======================================================================

  /** Empréstimos ainda não devolvidos. */
  function activeLoans(loans) {
    return loans.filter((l) => l.returnedAt === null);
  }

  /** Empréstimo ativo de um exemplar, se houver. */
  function activeLoanOfCopy(loans, copyId) {
    return loans.find((l) => l.copyId === copyId && l.returnedAt === null);
  }

  function copiesOfWork(copies, workId) {
    return copies.filter((c) => c.workId === workId);
  }

  /**
   * Exemplares livres da obra: os que estão em `acervo` **menos** os que têm
   * empréstimo ativo. É esta contagem que responde "tem para levar?" — a obra
   * nunca guarda um campo `disponivel`.
   */
  function availableCopies(copies, loans, workId) {
    const busy = new Set(activeLoans(loans).map((l) => l.copyId));
    return copiesOfWork(copies, workId).filter((c) => c.state === 'acervo' && !busy.has(c.id));
  }

  function availabilityOf(copies, loans, workId) {
    const list = copiesOfWork(copies, workId);
    const busy = new Set(activeLoans(loans).map((l) => l.copyId));
    return {
      total: list.length,
      available: list.filter((c) => c.state === 'acervo' && !busy.has(c.id)).length,
      onLoan: list.filter((c) => c.state === 'emprestado' || busy.has(c.id)).length,
      maintenance: list.filter((c) => c.state === 'manutencao').length,
      lost: list.filter((c) => c.state === 'extraviado').length,
    };
  }

  function isAvailable(copies, loans, workId) {
    return availableCopies(copies, loans, workId).length > 0;
  }

  /** Situação real do exemplar: o objeto e o empréstimo ativo, juntos. */
  function copyStateOf(copy, loans) {
    if (copy.state === 'manutencao' || copy.state === 'extraviado') return copy.state;
    return activeLoanOfCopy(loans, copy.id) ? 'emprestado' : 'acervo';
  }

  // =======================================================================
  // 3. Empréstimo — situação e atraso derivados
  // =======================================================================

  /** Situação do empréstimo na data consultada. Nunca gravada. */
  function loanStatus(loan, now) {
    if (loan.returnedAt !== null) return 'devolvido';
    return new Date(loan.dueAt).getTime() < now ? 'atrasado' : 'ativo';
  }

  /** Dias de atraso: até a devolução, se houve; até `now`, se ainda está fora. */
  function lateDaysOf(loan, now) {
    const due = new Date(loan.dueAt).getTime();
    const end = loan.returnedAt ? new Date(loan.returnedAt).getTime() : now;
    const diff = daysBetween(due, end);
    return diff > 0 ? diff : 0;
  }

  /** Dias que faltam para vencer (negativo quando já venceu). */
  function daysLeft(loan, now) {
    return daysBetween(now, new Date(loan.dueAt).getTime());
  }

  function loansOfReader(loans, readerId) {
    return loans.filter((l) => l.readerId === readerId).sort((a, b) => b.lentAt.localeCompare(a.lentAt));
  }

  function activeLoansOfReader(loans, readerId) {
    return loansOfReader(loans, readerId).filter((l) => l.returnedAt === null);
  }

  function loansOfWork(loans, copies, workId) {
    const ids = new Set(copiesOfWork(copies, workId).map((c) => c.id));
    return loans.filter((l) => ids.has(l.copyId)).sort((a, b) => b.lentAt.localeCompare(a.lentAt));
  }

  function overdueLoans(loans, now) {
    return activeLoans(loans)
      .filter((l) => new Date(l.dueAt).getTime() < now)
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  }

  /** Empréstimos que vencem dentro dos próximos `days` dias. */
  function dueSoon(loans, days, now) {
    const limit = now + days * DAY_MS;
    return activeLoans(loans)
      .filter((l) => {
        const due = new Date(l.dueAt).getTime();
        return due >= now && due <= limit;
      })
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  }

  // =======================================================================
  // 4. Renovação — recusada por fila, limite ou atraso
  // =======================================================================

  /**
   * Pode renovar?
   *
   * A recusa mais característica da biblioteca é a **fila**: se a obra tem
   * reserva ativa, o exemplar precisa voltar para a próxima pessoa, e a
   * resposta diz quantas estão esperando. Depois vêm limite de renovações e atraso.
   */
  function canRenew(loans, holds, copies, readers, rules, loanId, now) {
    const loan = loanById(loans, loanId);
    if (!loan) return { ok: false, reason: 'devolvido' };
    if (loan.returnedAt !== null) return { ok: false, reason: 'devolvido' };

    const copy = copyById(copies, loan.copyId);
    const reader = readerById(readers, loan.readerId);
    if (!copy || !reader) return { ok: false, reason: 'devolvido' };

    const term = rules.term[reader.profile];

    // 1) Fila de reserva na obra — a regra que separa biblioteca de admin genérico.
    const waiting = holds.filter(
      (h) => h.workId === copy.workId && (h.status === 'fila' || h.status === 'disponivel')
    ).length;
    if (waiting > 0) return { ok: false, reason: 'fila', waiting: waiting };

    // 2) Limite de renovações do perfil.
    if (loan.renewals >= term.maxRenewals) {
      return { ok: false, reason: 'limite', used: loan.renewals, max: term.maxRenewals };
    }

    // 3) Empréstimo em atraso: primeiro devolve (e acerta a multa).
    const late = lateDaysOf(loan, now);
    if (late > 0) return { ok: false, reason: 'atrasado', lateDays: late };

    // A renovação conta a partir do vencimento atual, não de hoje.
    const applied = dueDateFor(reader.profile, new Date(loan.dueAt).getTime(), rules);
    return { ok: true, used: loan.renewals, max: term.maxRenewals, nextDueAt: applied.dueAt };
  }

  // =======================================================================
  // 5. Multa — derivada, com memória linha a linha
  // =======================================================================

  const money = (v) => Math.round(v * 100) / 100;

  /**
   * `min(dias de atraso × multa/dia, valor de reposição)`, zero para perfil
   * isento. O valor **nunca** é gravado: o registro de multa guarda só o
   * desfecho (aberta/paga/isenta) e a conta é refeita na data consultada,
   * devolvendo os passos para a tela mostrar a memória do cálculo.
   */
  function fineFor(loans, copies, works, readers, rules, loanId, at) {
    const empty = {
      loanId: loanId,
      lateDays: 0,
      perDay: rules.finePerDay,
      subtotal: 0,
      cap: 0,
      capApplied: false,
      exempt: false,
      amount: 0,
      steps: [],
    };

    const loan = loanById(loans, loanId);
    if (!loan) return empty;

    const copy = copyById(copies, loan.copyId);
    const work = copy ? workById(works, copy.workId) : undefined;
    const reader = readerById(readers, loan.readerId);
    if (!copy || !work || !reader) return empty;

    const lateDays = lateDaysOf(loan, at);
    const cap = work.replacementValue;
    const perDay = rules.finePerDay;
    const exempt = rules.fineExempt.indexOf(reader.profile) !== -1;
    const subtotal = money(lateDays * perDay);
    const capApplied = !exempt && lateDays > 0 && subtotal > cap;
    const amount = exempt ? 0 : Math.min(subtotal, cap);

    const steps = [];
    if (lateDays === 0) return Object.assign({}, empty, { cap: cap, perDay: perDay });

    steps.push({ key: 'days', value: String(lateDays) });
    steps.push({ key: 'perDay', value: String(perDay) });
    steps.push({ key: 'subtotal', value: String(subtotal) });
    steps.push({ key: 'cap', value: String(cap) });
    if (capApplied) steps.push({ key: 'capApplied', value: String(cap) });
    if (exempt) steps.push({ key: 'exempt', value: reader.profile });

    return {
      loanId: loanId,
      lateDays: lateDays,
      perDay: perDay,
      subtotal: subtotal,
      cap: cap,
      capApplied: capApplied,
      exempt: exempt,
      amount: money(amount),
      steps: steps,
    };
  }

  /** Débito em aberto do leitor: soma das multas `aberta` dos seus empréstimos. */
  function readerDebt(loans, copies, works, readers, fines, rules, readerId, at) {
    const mine = new Set(loansOfReader(loans, readerId).map((l) => l.id));
    let total = 0;
    for (const fine of fines) {
      if (fine.status !== 'aberta' || !mine.has(fine.loanId)) continue;
      total += fineFor(loans, copies, works, readers, rules, fine.loanId, at).amount;
    }
    return money(total);
  }

  /** Multas com tudo o que a tela precisa — inclusive o valor recalculado. */
  function fineRows(fines, loans, copies, works, readers, rules, at) {
    const out = [];
    for (const fine of fines) {
      const loan = loanById(loans, fine.loanId);
      if (!loan) continue;
      const copy = copyById(copies, loan.copyId);
      const work = copy ? workById(works, copy.workId) : undefined;
      const reader = readerById(readers, loan.readerId);
      if (!copy || !work || !reader) continue;
      out.push({
        fine: fine,
        loan: loan,
        reader: reader,
        work: work,
        copy: copy,
        breakdown: fineFor(loans, copies, works, readers, rules, fine.loanId, at),
      });
    }
    return out.sort((a, b) => b.loan.dueAt.localeCompare(a.loan.dueAt));
  }

  /** Total em aberto na biblioteca, recalculado na data consultada. */
  function openFineTotal(fines, loans, copies, works, readers, rules, at) {
    let total = 0;
    for (const fine of fines) {
      if (fine.status !== 'aberta') continue;
      total += fineFor(loans, copies, works, readers, rules, fine.loanId, at).amount;
    }
    return money(total);
  }

  // =======================================================================
  // 6. Fila de reservas com validade
  // =======================================================================

  /** Reservas em `fila` da obra, na ordem de chegada, com a posição de cada uma. */
  function holdQueue(holds, workId) {
    return holds
      .filter((h) => h.workId === workId && h.status === 'fila')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((hold, i) => ({ hold: hold, position: i + 1 }));
  }

  /** Reserva já separada no balcão, esperando o leitor buscar. */
  function readyHold(holds, workId) {
    return holds.find((h) => h.workId === workId && h.status === 'disponivel');
  }

  /** Quantas pessoas a obra tem esperando (fila + separada no balcão). */
  function waitingCount(holds, workId) {
    return holds.filter((h) => h.workId === workId && (h.status === 'fila' || h.status === 'disponivel')).length;
  }

  function holdsOfReader(holds, readerId) {
    return holds.filter((h) => h.readerId === readerId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /** Posição do leitor na fila da obra (0 quando não está na fila). */
  function positionOf(holds, workId, readerId) {
    const entry = holdQueue(holds, workId).find((e) => e.hold.readerId === readerId);
    return entry ? entry.position : 0;
  }

  function holdExpired(hold, at) {
    return hold.status === 'disponivel' && hold.expiresAt !== null && new Date(hold.expiresAt).getTime() < at;
  }

  /**
   * Move a fila da obra na data recebida.
   *
   * Primeiro as reservas `disponivel` vencidas viram `expirada` — quem não
   * buscou cede a vez. Depois, se sobrou exemplar separado e ninguém está com
   * a reserva em mãos, a primeira da fila vira `disponivel` e vale
   * `rules.holdValidDays` dias.
   *
   * Função pura sobre `at`: o resultado não depende do relógio de quem chamou,
   * então a mesma devolução reproduz sempre a mesma fila.
   */
  function promoteHold(holds, workId, at, rules) {
    const expired = [];

    let next = holds.map((h) => {
      if (h.workId !== workId) return h;
      if (holdExpired(h, at)) {
        const updated = Object.assign({}, h, { status: 'expirada' });
        expired.push(updated);
        return updated;
      }
      return h;
    });

    // Ainda há alguém com a reserva separada no balcão: a fila não anda.
    const stillReady = next.some((h) => h.workId === workId && h.status === 'disponivel');
    if (stillReady) return { holds: next, promoted: null, expired: expired };

    const first = next
      .filter((h) => h.workId === workId && h.status === 'fila')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
    if (!first) return { holds: next, promoted: null, expired: expired };

    const promoted = Object.assign({}, first, {
      status: 'disponivel',
      readyAt: new Date(at).toISOString(),
      expiresAt: new Date(at + rules.holdValidDays * DAY_MS).toISOString(),
    });
    next = next.map((h) => (h.id === promoted.id ? promoted : h));

    return { holds: next, promoted: promoted, expired: expired };
  }

  /** Passa a fila de todas as obras — usado ao abrir a área do bibliotecário. */
  function refreshAllHolds(holds, at, rules) {
    const workIds = Array.from(new Set(holds.map((h) => h.workId)));
    let list = holds;
    const expired = [];
    let promoted = null;

    for (const workId of workIds) {
      const step = promoteHold(list, workId, at, rules);
      list = step.holds;
      expired.push.apply(expired, step.expired);
      if (step.promoted && !promoted) promoted = step.promoted;
    }

    return { holds: list, promoted: promoted, expired: expired };
  }

  /** Dias que faltam para a reserva separada perder a validade. */
  function holdDaysLeft(hold, at) {
    if (!hold.expiresAt) return 0;
    return daysBetween(at, new Date(hold.expiresAt).getTime());
  }

  // =======================================================================
  // Busca no acervo
  // =======================================================================

  const EMPTY_FILTERS = {
    term: '',
    subjectId: null,
    language: '',
    year: '',
    onlyAvailable: false,
    sort: 'recent',
  };

  function normalize(value) {
    return String(value)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
  }

  /** Busca por título, subtítulo, autoria e ISBN. */
  function searchWorks(works, term) {
    const q = normalize(String(term || '').trim());
    if (!q) return works;
    return works.filter((w) => {
      const haystack = normalize(
        w.title + ' ' + w.subtitle + ' ' + w.authors.join(' ') + ' ' + w.isbn + ' ' + w.publisher
      );
      return haystack.indexOf(q) !== -1 || w.isbn.replace(/-/g, '').indexOf(q.replace(/-/g, '')) !== -1;
    });
  }

  function filterWorks(works, copies, loans, filters) {
    let list = searchWorks(works, filters.term);

    if (filters.subjectId) list = list.filter((w) => w.subjectIds.indexOf(filters.subjectId) !== -1);
    if (filters.language) list = list.filter((w) => w.language === filters.language);
    if (filters.year) {
      const parts = filters.year.split('-').map(Number);
      const min = parts[0];
      const max = parts[1];
      list = list.filter((w) => w.year >= min && w.year <= (max || min));
    }
    if (filters.onlyAvailable) list = list.filter((w) => isAvailable(copies, loans, w.id));

    return sortWorks(list, loans, copies, filters.sort);
  }

  function sortWorks(works, loans, copies, sort) {
    const list = works.slice();
    switch (sort) {
      case 'title':
        return list.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
      case 'author':
        return list.sort((a, b) => a.authors[0].localeCompare(b.authors[0], 'pt-BR'));
      case 'year':
        return list.sort((a, b) => b.year - a.year);
      case 'popular': {
        const counts = loanCountByWork(loans, copies);
        return list.sort((a, b) => (counts.get(b.id) || 0) - (counts.get(a.id) || 0));
      }
      default:
        return list.sort((a, b) => b.addedAt.localeCompare(a.addedAt));
    }
  }

  /** Quantos empréstimos cada obra já teve (soma dos seus exemplares). */
  function loanCountByWork(loans, copies) {
    const workOfCopy = new Map(copies.map((c) => [c.id, c.workId]));
    const out = new Map();
    for (const loan of loans) {
      const workId = workOfCopy.get(loan.copyId);
      if (workId === undefined) continue;
      out.set(workId, (out.get(workId) || 0) + 1);
    }
    return out;
  }

  /** Obras mais emprestadas, com a contagem. */
  function mostBorrowed(works, loans, copies, limit) {
    const counts = loanCountByWork(loans, copies);
    return works
      .map((work) => ({ work: work, count: counts.get(work.id) || 0 }))
      .sort((a, b) => b.count - a.count)
      .slice(0, limit != null ? limit : 5);
  }

  /** Novidades do acervo. */
  function newArrivals(works, limit) {
    return works.slice().sort((a, b) => b.addedAt.localeCompare(a.addedAt)).slice(0, limit != null ? limit : 8);
  }

  /** Obras do mesmo assunto, fora a própria. */
  function relatedWorks(works, work, limit) {
    return works
      .filter((w) => w.id !== work.id && w.subjectIds.some((s) => work.subjectIds.indexOf(s) !== -1))
      .slice(0, limit != null ? limit : 4);
  }

  function worksOfSubject(works, subjectId) {
    return works.filter((w) => w.subjectIds.indexOf(subjectId) !== -1);
  }

  // =======================================================================
  // Painel e relatórios
  // =======================================================================

  function loansOnDay(loans, dayMs) {
    const start = startOfDay(dayMs);
    return loans.filter((l) => startOfDay(new Date(l.lentAt).getTime()) === start).length;
  }

  function returnsOnDay(loans, dayMs) {
    const start = startOfDay(dayMs);
    return loans.filter((l) => l.returnedAt !== null && startOfDay(new Date(l.returnedAt).getTime()) === start).length;
  }

  /** Empréstimos e devoluções por dia nos últimos `days` dias. */
  function circulationByDay(loans, days, now) {
    const out = [];
    const today = startOfDay(now);
    const lent = new Map();
    const back = new Map();

    for (const loan of loans) {
      const l = startOfDay(new Date(loan.lentAt).getTime());
      lent.set(l, (lent.get(l) || 0) + 1);
      if (loan.returnedAt) {
        const r = startOfDay(new Date(loan.returnedAt).getTime());
        back.set(r, (back.get(r) || 0) + 1);
      }
    }

    for (let i = days - 1; i >= 0; i--) {
      const day = today - i * DAY_MS;
      out.push({
        date: new Date(day).toISOString(),
        loans: lent.get(day) || 0,
        returns: back.get(day) || 0,
      });
    }
    return out;
  }

  /** Circulação agregada por mês nos últimos `months` meses. */
  function circulationByMonth(loans, months, now) {
    const out = [];
    const ref = new Date(now);

    for (let i = months - 1; i >= 0; i--) {
      const d = new Date(ref.getFullYear(), ref.getMonth() - i, 1);
      const next = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
      const from = d.getTime();
      out.push({
        label: d.toISOString(),
        loans: loans.filter((l) => {
          const t = new Date(l.lentAt).getTime();
          return t >= from && t < next;
        }).length,
      });
    }
    return out;
  }

  /** Empréstimos por assunto — a obra com dois assuntos conta nos dois. */
  function circulationBySubject(loans, copies, works, subjects) {
    const counts = loanCountByWork(loans, copies);
    return subjects
      .map((subject) => ({
        subject: subject,
        count: works
          .filter((w) => w.subjectIds.indexOf(subject.id) !== -1)
          .reduce((sum, w) => sum + (counts.get(w.id) || 0), 0),
      }))
      .sort((a, b) => b.count - a.count);
  }

  /** Empréstimos por perfil de leitor. */
  function circulationByProfile(loans, readers) {
    const profileOf = new Map(readers.map((r) => [r.id, r.profile]));
    const out = { aluno: 0, professor: 0, comunidade: 0 };
    for (const loan of loans) {
      const p = profileOf.get(loan.readerId);
      if (p) out[p] += 1;
    }
    return out;
  }

  /** Atraso médio, em dias, entre os empréstimos que atrasaram. */
  function averageDelay(loans, now) {
    const late = loans.map((l) => lateDaysOf(l, now)).filter((d) => d > 0);
    if (!late.length) return 0;
    return Math.round((late.reduce((a, b) => a + b, 0) / late.length) * 10) / 10;
  }

  /** Obras sem empréstimo há mais de `days` dias — o acervo parado. */
  function idleWorks(works, loans, copies, days, now, limit) {
    const workOfCopy = new Map(copies.map((c) => [c.id, c.workId]));
    const last = new Map();

    for (const loan of loans) {
      const workId = workOfCopy.get(loan.copyId);
      if (workId === undefined) continue;
      const current = last.get(workId);
      if (!current || loan.lentAt > current) last.set(workId, loan.lentAt);
    }

    return works
      .map((work) => {
        const lastLoanAt = last.get(work.id) || null;
        const from = lastLoanAt ? new Date(lastLoanAt).getTime() : new Date(work.addedAt).getTime();
        return { work: work, lastLoanAt: lastLoanAt, idleDays: daysBetween(from, now) };
      })
      .filter((row) => row.idleDays >= days)
      .sort((a, b) => b.idleDays - a.idleDays)
      .slice(0, limit != null ? limit : 8);
  }

  function dashboardKpis(loans, copies, works, readers, fines, holds, rules, now) {
    return {
      loansToday: loansOnDay(loans, now),
      returnsToday: returnsOnDay(loans, now),
      overdue: overdueLoans(loans, now).length,
      openFines: openFineTotal(fines, loans, copies, works, readers, rules, now),
      activeLoans: activeLoans(loans).length,
      readyHolds: holds.filter((h) => h.status === 'disponivel').length,
    };
  }

  /** Taxa de uso do acervo: exemplares fora / exemplares que circulam (0..1). */
  function collectionUsage(copies, loans) {
    const circulating = copies.filter((c) => c.state !== 'manutencao' && c.state !== 'extraviado');
    if (!circulating.length) return 0;
    const out = activeLoans(loans).length;
    return Math.min(1, out / circulating.length);
  }

  global.Query = {
    DAY_MS: DAY_MS,
    EMPTY_FILTERS: EMPTY_FILTERS,
    workById: workById,
    workBySlug: workBySlug,
    copyById: copyById,
    copyByTombo: copyByTombo,
    readerById: readerById,
    subjectById: subjectById,
    subjectBySlug: subjectBySlug,
    loanById: loanById,
    holdById: holdById,
    fineOfLoan: fineOfLoan,
    startOfDay: startOfDay,
    daysBetween: daysBetween,
    dueDateFor: dueDateFor,
    activeLoans: activeLoans,
    activeLoanOfCopy: activeLoanOfCopy,
    copiesOfWork: copiesOfWork,
    availableCopies: availableCopies,
    availabilityOf: availabilityOf,
    isAvailable: isAvailable,
    copyStateOf: copyStateOf,
    loanStatus: loanStatus,
    lateDaysOf: lateDaysOf,
    daysLeft: daysLeft,
    loansOfReader: loansOfReader,
    activeLoansOfReader: activeLoansOfReader,
    loansOfWork: loansOfWork,
    overdueLoans: overdueLoans,
    dueSoon: dueSoon,
    canRenew: canRenew,
    fineFor: fineFor,
    readerDebt: readerDebt,
    fineRows: fineRows,
    openFineTotal: openFineTotal,
    holdQueue: holdQueue,
    readyHold: readyHold,
    waitingCount: waitingCount,
    holdsOfReader: holdsOfReader,
    positionOf: positionOf,
    holdExpired: holdExpired,
    promoteHold: promoteHold,
    refreshAllHolds: refreshAllHolds,
    holdDaysLeft: holdDaysLeft,
    searchWorks: searchWorks,
    filterWorks: filterWorks,
    sortWorks: sortWorks,
    loanCountByWork: loanCountByWork,
    mostBorrowed: mostBorrowed,
    newArrivals: newArrivals,
    relatedWorks: relatedWorks,
    worksOfSubject: worksOfSubject,
    loansOnDay: loansOnDay,
    returnsOnDay: returnsOnDay,
    circulationByDay: circulationByDay,
    circulationByMonth: circulationByMonth,
    circulationBySubject: circulationBySubject,
    circulationByProfile: circulationByProfile,
    averageDelay: averageDelay,
    idleWorks: idleWorks,
    dashboardKpis: dashboardKpis,
    collectionUsage: collectionUsage,
  };
})(window);
