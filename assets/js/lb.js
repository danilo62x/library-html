/* ===== Store do domínio — porta o useLibraryStore do React. Chave "lb-data" =====

   Guarda as listas da biblioteca e as operações de balcão: empréstimo,
   devolução, renovação, reserva e baixa de multa. Nada aqui grava o que pode
   ser derivado — disponibilidade, situação do empréstimo e valor da multa
   saem sempre de `Query`.

   A semente nasce com datas relativas a "agora". Guardada por muito tempo no
   navegador, a demonstração viraria uma biblioteca inteira em atraso — por
   isso é refeita depois de um dia. */
(function (global) {
  const KEY = 'lb-data';
  const SEED_TTL_MS = 24 * 3600000;
  const DAY_MS = 86400000;

  const nextId = (list) => (list.length ? Math.max.apply(null, list.map((i) => i.id)) + 1 : 1);

  let state = Data.seedData();
  const listeners = new Set();

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || !saved.state) return;
      // Semente antiga = biblioteca inteira em atraso: melhor recomeçar.
      if (Date.now() - (saved.state.seededAt || 0) > SEED_TTL_MS) return;
      state = saved.state;
    } catch (_) {}
  }

  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ state: state, version: 1 }));
    } catch (_) {}
  }

  function set(patch) {
    state = Object.assign({}, state, patch);
    persist();
    Array.from(listeners).forEach((cb) => cb(state));
  }

  const get = () => state;

  function subscribe(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  // ---- Acervo -------------------------------------------------------------

  function saveWork(patch) {
    const list = state.works;
    if (patch.id) {
      const updated = list.map((w) => (w.id === patch.id ? Object.assign({}, w, patch) : w));
      set({ works: updated });
      return updated.find((w) => w.id === patch.id);
    }
    const id = nextId(list);
    const title = patch.title != null ? patch.title : 'Nova obra';
    const created = {
      id: id,
      slug: patch.slug || Data.slugify(title) || 'obra-' + id,
      isbn: patch.isbn != null ? patch.isbn : '',
      title: title,
      subtitle: patch.subtitle != null ? patch.subtitle : '',
      authors: patch.authors != null ? patch.authors : [],
      publisher: patch.publisher != null ? patch.publisher : '',
      year: patch.year != null ? patch.year : new Date().getFullYear(),
      edition: patch.edition != null ? patch.edition : '1ª edição',
      language: patch.language != null ? patch.language : 'pt-BR',
      pages: patch.pages != null ? patch.pages : 0,
      synopsis: patch.synopsis != null ? patch.synopsis : '',
      subjectIds: patch.subjectIds != null ? patch.subjectIds : [],
      coverSeed: patch.coverSeed || 'capa-' + Data.slugify(title),
      replacementValue: patch.replacementValue != null ? patch.replacementValue : 80,
      addedAt: patch.addedAt != null ? patch.addedAt : new Date().toISOString(),
    };
    set({ works: list.concat([created]) });
    return created;
  }

  function removeWork(id) {
    const copyIds = state.copies.filter((c) => c.workId === id).map((c) => c.id);
    const loanIds = state.loans.filter((l) => copyIds.indexOf(l.copyId) !== -1).map((l) => l.id);
    set({
      works: state.works.filter((w) => w.id !== id),
      copies: state.copies.filter((c) => c.workId !== id),
      loans: state.loans.filter((l) => copyIds.indexOf(l.copyId) === -1),
      holds: state.holds.filter((h) => h.workId !== id),
      fines: state.fines.filter((f) => loanIds.indexOf(f.loanId) === -1),
    });
  }

  function saveCopy(patch) {
    const list = state.copies;
    if (patch.id) {
      const updated = list.map((c) => (c.id === patch.id ? Object.assign({}, c, patch) : c));
      set({ copies: updated });
      return updated.find((c) => c.id === patch.id);
    }
    const id = nextId(list);
    const created = {
      id: id,
      workId: patch.workId != null ? patch.workId : (state.works[0] ? state.works[0].id : 1),
      tombo: patch.tombo || 'T-' + String(id).padStart(5, '0'),
      state: patch.state != null ? patch.state : 'acervo',
      shelf: patch.shelf != null ? patch.shelf : '',
      acquiredAt: patch.acquiredAt != null ? patch.acquiredAt : new Date().toISOString(),
      note: patch.note,
    };
    set({ copies: list.concat([created]) });
    return created;
  }

  function removeCopy(id) {
    const loanIds = state.loans.filter((l) => l.copyId === id).map((l) => l.id);
    set({
      copies: state.copies.filter((c) => c.id !== id),
      loans: state.loans.filter((l) => l.copyId !== id),
      fines: state.fines.filter((f) => loanIds.indexOf(f.loanId) === -1),
    });
  }

  /** Baixa/retorno do exemplar: manutenção, extravio ou volta ao acervo. */
  function setCopyState(id, copyState, note) {
    set({
      copies: state.copies.map((c) =>
        c.id === id ? Object.assign({}, c, { state: copyState, note: note != null ? note : c.note }) : c
      ),
    });
  }

  // ---- Leitores -----------------------------------------------------------

  function saveReader(patch) {
    const list = state.readers;
    if (patch.id) {
      const updated = list.map((r) => (r.id === patch.id ? Object.assign({}, r, patch) : r));
      set({ readers: updated });
      return updated.find((r) => r.id === patch.id);
    }
    const id = nextId(list);
    const created = {
      id: id,
      name: patch.name != null ? patch.name : 'Novo leitor',
      email: patch.email != null ? patch.email : '',
      avatar: patch.avatar != null ? patch.avatar : '',
      document: patch.document != null ? patch.document : '',
      profile: patch.profile != null ? patch.profile : 'comunidade',
      registration: patch.registration || 'COM-' + String(10000 + id),
      joinedAt: patch.joinedAt != null ? patch.joinedAt : new Date().toISOString(),
      active: patch.active != null ? patch.active : true,
    };
    set({ readers: list.concat([created]) });
    return created;
  }

  function toggleReaderActive(id) {
    set({ readers: state.readers.map((r) => (r.id === id ? Object.assign({}, r, { active: !r.active }) : r)) });
  }

  // ---- Circulação ---------------------------------------------------------

  /**
   * Empréstimo: o prazo vem do perfil do leitor, e o resultado carrega qual
   * regra foi aplicada. Um exemplar separado para uma reserva só sai para o
   * leitor daquela reserva.
   */
  function lend(copyId, readerId, at, lentBy) {
    lentBy = lentBy || 'Balcão';
    const copy = Query.copyById(state.copies, copyId);
    const reader = Query.readerById(state.readers, readerId);
    if (!copy || !reader) return { ok: false, reason: 'sem-exemplar' };

    if (!reader.active) return { ok: false, reason: 'suspenso' };
    if (copy.state === 'manutencao' || copy.state === 'extraviado') {
      return { ok: false, reason: 'sem-exemplar' };
    }
    if (Query.activeLoanOfCopy(state.loans, copyId)) return { ok: false, reason: 'exemplar-ocupado' };

    // Exemplar separado no balcão pertence a quem está com a reserva.
    const ready = state.holds.find((h) => h.workId === copy.workId && h.status === 'disponivel');
    if (ready && ready.readerId !== readerId) {
      const holder = Query.readerById(state.readers, ready.readerId);
      return { ok: false, reason: 'reservado', holderName: holder ? holder.name : '' };
    }

    const term = state.rules.term[reader.profile];
    const inHand = Query.activeLoansOfReader(state.loans, readerId).length;
    if (inHand >= term.maxItems) {
      return { ok: false, reason: 'limite-itens', inHand: inHand, maxItems: term.maxItems };
    }

    const applied = Query.dueDateFor(reader.profile, at, state.rules);
    const loan = {
      id: nextId(state.loans),
      copyId: copyId,
      readerId: readerId,
      lentAt: new Date(at).toISOString(),
      dueAt: applied.dueAt,
      returnedAt: null,
      renewals: 0,
      lentBy: lentBy,
    };

    // A reserva do próprio leitor é dada por cumprida.
    const holds =
      ready && ready.readerId === readerId
        ? state.holds.map((h) => (h.id === ready.id ? Object.assign({}, h, { status: 'retirada' }) : h))
        : state.holds;

    set({
      loans: state.loans.concat([loan]),
      copies: state.copies.map((c) => (c.id === copyId ? Object.assign({}, c, { state: 'emprestado' }) : c)),
      holds: holds,
    });

    return {
      ok: true,
      loan: loan,
      applied: {
        profile: reader.profile,
        days: applied.days,
        maxItems: applied.maxItems,
        dueAt: applied.dueAt,
        skippedSunday: applied.skippedSunday,
      },
    };
  }

  /**
   * Devolução: calcula a multa na data recebida, devolve o exemplar ao acervo
   * e faz a fila da obra andar — quem não buscou perde a vez, a próxima passa
   * a "disponível para retirada".
   */
  function returnCopy(loanId, at) {
    const loan = Query.loanById(state.loans, loanId);
    if (!loan || loan.returnedAt !== null) return { ok: false };

    const copy = Query.copyById(state.copies, loan.copyId);
    if (!copy) return { ok: false };

    const breakdown = Query.fineFor(
      state.loans,
      state.copies,
      state.works,
      state.readers,
      state.rules,
      loanId,
      at
    );

    const returnedAt = new Date(at).toISOString();
    const loans = state.loans.map((l) => (l.id === loanId ? Object.assign({}, l, { returnedAt: returnedAt }) : l));

    // Só registra multa quando de fato houve atraso.
    let fines = state.fines;
    if (breakdown.lateDays > 0 && !state.fines.some((f) => f.loanId === loanId)) {
      fines = state.fines.concat([
        breakdown.exempt
          ? {
              id: nextId(state.fines),
              loanId: loanId,
              status: 'isenta',
              settledAt: returnedAt,
              waivedReason: 'Perfil isento de multa pelo regulamento',
            }
          : { id: nextId(state.fines), loanId: loanId, status: 'aberta', settledAt: null },
      ]);
    }

    const promotion = Query.promoteHold(state.holds, copy.workId, at, state.rules);

    set({
      loans: loans,
      fines: fines,
      holds: promotion.holds,
      copies: state.copies.map((c) => (c.id === copy.id ? Object.assign({}, c, { state: 'acervo' }) : c)),
    });

    return {
      ok: true,
      loan: Object.assign({}, loan, { returnedAt: returnedAt }),
      fine: breakdown,
      promoted: promotion.promoted,
      expired: promotion.expired,
    };
  }

  /** Renovação: recusa com fila, limite ou atraso — e diz por quê. */
  function renew(loanId, at) {
    const check = Query.canRenew(
      state.loans,
      state.holds,
      state.copies,
      state.readers,
      state.rules,
      loanId,
      at
    );
    if (!check.ok) {
      return {
        ok: false,
        reason: check.reason,
        waiting: check.waiting,
        used: check.used,
        max: check.max,
        lateDays: check.lateDays,
      };
    }

    const loan = Query.loanById(state.loans, loanId);
    const reader = Query.readerById(state.readers, loan.readerId);
    // Conta a partir do vencimento atual: renovar não encurta o prazo.
    const applied = Query.dueDateFor(reader.profile, new Date(loan.dueAt).getTime(), state.rules);

    set({
      loans: state.loans.map((l) =>
        l.id === loanId ? Object.assign({}, l, { dueAt: applied.dueAt, renewals: l.renewals + 1 }) : l
      ),
    });

    return {
      ok: true,
      used: loan.renewals + 1,
      max: applied.maxRenewals,
      dueAt: applied.dueAt,
      skippedSunday: applied.skippedSunday,
    };
  }

  // ---- Reservas -----------------------------------------------------------

  function createHold(workId, readerId, at) {
    const work = Query.workById(state.works, workId);
    if (!work) return null;
    // Já está na fila desta obra.
    if (
      state.holds.some(
        (h) =>
          h.workId === workId &&
          h.readerId === readerId &&
          (h.status === 'fila' || h.status === 'disponivel')
      )
    ) {
      return null;
    }

    const free = Query.availableCopies(state.copies, state.loans, workId).length > 0;
    const noQueue = !state.holds.some(
      (h) => h.workId === workId && (h.status === 'fila' || h.status === 'disponivel')
    );
    // Há exemplar livre e ninguém na frente: a reserva já nasce separada.
    const ready = free && noQueue;

    const hold = {
      id: nextId(state.holds),
      workId: workId,
      readerId: readerId,
      createdAt: new Date(at).toISOString(),
      status: ready ? 'disponivel' : 'fila',
      readyAt: ready ? new Date(at).toISOString() : null,
      expiresAt: ready ? new Date(at + state.rules.holdValidDays * DAY_MS).toISOString() : null,
    };

    set({ holds: state.holds.concat([hold]) });
    return hold;
  }

  function cancelHold(holdId) {
    set({ holds: state.holds.map((h) => (h.id === holdId ? Object.assign({}, h, { status: 'cancelada' }) : h)) });
  }

  /** Marca a reserva separada como retirada (o leitor buscou). */
  function pickUpHold(holdId, at) {
    const hold = state.holds.find((h) => h.id === holdId);
    if (!hold) return;
    const holds = state.holds.map((h) => (h.id === holdId ? Object.assign({}, h, { status: 'retirada' }) : h));
    // Com o balcão livre, a fila daquela obra pode andar.
    set({ holds: Query.promoteHold(holds, hold.workId, at, state.rules).holds });
  }

  /** Expira as vencidas e promove a próxima em toda a biblioteca. */
  function refreshHolds(at) {
    const result = Query.refreshAllHolds(state.holds, at, state.rules);
    if (!result.promoted && !result.expired.length) return;
    set({ holds: result.holds });
  }

  // ---- Multas -------------------------------------------------------------

  function settleFine(fineId, status, at, reason) {
    set({
      fines: state.fines.map((f) =>
        f.id === fineId
          ? Object.assign({}, f, {
              status: status,
              settledAt: status === 'aberta' ? null : new Date(at).toISOString(),
              waivedReason: status === 'isenta' ? (reason != null ? reason : f.waivedReason) : undefined,
            })
          : f
      ),
    });
  }

  function updateRules(patch) {
    set({ rules: Object.assign({}, state.rules, patch) });
  }

  function reset() {
    state = Data.seedData();
    persist();
    Array.from(listeners).forEach((cb) => cb(state));
  }

  load();

  global.LB = {
    get: get,
    subscribe: subscribe,
    saveWork: saveWork,
    removeWork: removeWork,
    saveCopy: saveCopy,
    removeCopy: removeCopy,
    setCopyState: setCopyState,
    saveReader: saveReader,
    toggleReaderActive: toggleReaderActive,
    lend: lend,
    returnCopy: returnCopy,
    renew: renew,
    createHold: createHold,
    cancelHold: cancelHold,
    pickUpHold: pickUpHold,
    refreshHolds: refreshHolds,
    settleFine: settleFine,
    updateRules: updateRules,
    reset: reset,
    VISITOR_READER_ID: Data.VISITOR_READER_ID,
  };
})(window);
