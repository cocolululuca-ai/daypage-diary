/* Daypage Diary PWA — Client Application Logic (Zero External Calls) */
(function () {
  'use strict';

  const WEEKDAYS_LONG = ['日曜日', '月曜日', '火曜日', '水曜日', '木曜日', '金曜日', '土曜日'];
  const WEEKDAYS_SHORT = ['日', '月', '火', '水', '木', '金', '土'];

  /* ---------------- Date Helpers (Strictly Local Timezone) ---------------- */

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatDateStr(date) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }

  function parseDateStr(str) {
    const [y, m, d] = str.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function getTodayStr() {
    return formatDateStr(new Date());
  }

  function getCurrentTimeStr() {
    const now = new Date();
    return `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  }

  function addDays(dateStr, delta) {
    const dt = parseDateStr(dateStr);
    dt.setDate(dt.getDate() + delta);
    return formatDateStr(dt);
  }

  function addMonthsClamped(dateStr, delta) {
    const dt = parseDateStr(dateStr);
    const targetDay = dt.getDate();
    dt.setDate(1);
    dt.setMonth(dt.getMonth() + delta);
    const maxDay = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
    dt.setDate(Math.min(targetDay, maxDay));
    return formatDateStr(dt);
  }

  function changeYearClamped(dateStr, targetYear) {
    const dt = parseDateStr(dateStr);
    const m = dt.getMonth();
    const d = dt.getDate();
    const maxDay = new Date(targetYear, m + 1, 0).getDate();
    return formatDateStr(new Date(targetYear, m, Math.min(d, maxDay)));
  }

  function diffDays(fromStr, toStr) {
    const a = parseDateStr(fromStr);
    const b = parseDateStr(toStr);
    const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((utcB - utcA) / 86400000);
  }

  function formatJpFullDate(dateStr) {
    const dt = parseDateStr(dateStr);
    return `${dt.getFullYear()}年${dt.getMonth() + 1}月${dt.getDate()}日`;
  }

  function formatJpDateWithWeekday(dateStr) {
    const dt = parseDateStr(dateStr);
    return `${dt.getFullYear()}年${dt.getMonth() + 1}月${dt.getDate()}日 (${WEEKDAYS_SHORT[dt.getDay()]})`;
  }

  function formatMonthLabel(year, monthIndex) {
    return `${year}年${monthIndex + 1}月`;
  }

  function formatBackupTimestamp(iso) {
    if (!iso) return '未実施';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '未実施';
    return `${dt.getFullYear()}/${pad2(dt.getMonth() + 1)}/${pad2(dt.getDate())} ${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
  }

  function getRelativeBadgeText(todayStr, selectedStr) {
    const delta = diffDays(todayStr, selectedStr);
    if (delta === 0) return { text: '今日', isFuture: false };
    if (delta === -1) return { text: '昨日', isFuture: false };
    if (delta === -2) return { text: '一昨日', isFuture: false };
    if (delta === 1) return { text: '明日', isFuture: true };
    if (delta === 2) return { text: '明後日', isFuture: true };
    if (delta < 0) return { text: `${Math.abs(delta)}日前`, isFuture: false };
    return { text: `${delta}日後`, isFuture: true };
  }

  /* ---------------- State ---------------- */

  const todayInitial = getTodayStr();
  const currentYearInitial = new Date().getFullYear();

  const state = {
    todayStr: todayInitial,
    selectedDate: todayInitial,
    calendarMode: 'week', // 'week' | 'month'
    viewYear: currentYearInitial,
    viewMonth: new Date().getMonth(),
    minYear: Math.min(2020, currentYearInitial - 6),
    maxYear: Math.max(2035, currentYearInitial + 9),
    weekStart: 0, // 0 = Sunday, 1 = Monday
    theme: 'dark',
    entries: [],
    throwbackEntries: [],
    throwbackExpanded: false,
    dateCountMap: new Map(),
    activeEntry: null,
    pendingImport: null,
    confirmCallback: null,
    toastTimer: null,
    swReady: false
  };

  /* ---------------- DOM References ---------------- */

  const els = {
    themeColorMeta: document.getElementById('themeColorMeta'),
    statusBarMeta: document.getElementById('statusBarMeta'),

    prevDayBtn: document.getElementById('prevDayBtn'),
    nextDayBtn: document.getElementById('nextDayBtn'),
    todayBtn: document.getElementById('todayBtn'),
    calendarToggleBtn: document.getElementById('calendarToggleBtn'),
    settingsBtn: document.getElementById('settingsBtn'),

    prevYearBtn: document.getElementById('prevYearBtn'),
    nextYearBtn: document.getElementById('nextYearBtn'),
    yearStrip: document.getElementById('yearStrip'),
    calPrevBtn: document.getElementById('calPrevBtn'),
    calNextBtn: document.getElementById('calNextBtn'),
    calendarMonthLabel: document.getElementById('calendarMonthLabel'),
    modeWeekBtn: document.getElementById('modeWeekBtn'),
    modeMonthBtn: document.getElementById('modeMonthBtn'),
    weekdayRow: document.getElementById('weekdayRow'),
    calendarGrid: document.getElementById('calendarGrid'),

    feedScroll: document.getElementById('feedScroll'),
    dayHeadingDate: document.getElementById('dayHeadingDate'),
    relativeBadge: document.getElementById('relativeBadge'),
    dayHeadingWeekday: document.getElementById('dayHeadingWeekday'),
    dayEntryCount: document.getElementById('dayEntryCount'),
    throwbackSection: document.getElementById('throwbackSection'),
    entryList: document.getElementById('entryList'),
    emptyState: document.getElementById('emptyState'),

    composerDock: document.getElementById('composerDock'),
    composerTargetHint: document.getElementById('composerTargetHint'),
    composerTargetText: document.getElementById('composerTargetText'),
    composerForm: document.getElementById('composerForm'),
    composerInput: document.getElementById('composerInput'),
    sendBtn: document.getElementById('sendBtn'),

    editModal: document.getElementById('editModal'),
    editCancelBtn: document.getElementById('editCancelBtn'),
    editSaveBtn: document.getElementById('editSaveBtn'),
    editDateLabel: document.getElementById('editDateLabel'),
    editTimeInput: document.getElementById('editTimeInput'),
    editTextarea: document.getElementById('editTextarea'),
    editDeleteBtn: document.getElementById('editDeleteBtn'),
    editCharCount: document.getElementById('editCharCount'),

    actionModal: document.getElementById('actionModal'),
    actionPreviewTime: document.getElementById('actionPreviewTime'),
    actionPreviewText: document.getElementById('actionPreviewText'),
    actionEditBtn: document.getElementById('actionEditBtn'),
    actionCopyBtn: document.getElementById('actionCopyBtn'),
    actionDeleteBtn: document.getElementById('actionDeleteBtn'),
    actionCancelBtn: document.getElementById('actionCancelBtn'),

    settingsModal: document.getElementById('settingsModal'),
    settingsCloseBtn: document.getElementById('settingsCloseBtn'),
    themeDarkBtn: document.getElementById('themeDarkBtn'),
    themeLightBtn: document.getElementById('themeLightBtn'),
    weekStartSunBtn: document.getElementById('weekStartSunBtn'),
    weekStartMonBtn: document.getElementById('weekStartMonBtn'),
    statTotalEntries: document.getElementById('statTotalEntries'),
    statTotalDays: document.getElementById('statTotalDays'),
    statLastBackup: document.getElementById('statLastBackup'),
    exportJsonBtn: document.getElementById('exportJsonBtn'),
    importJsonBtn: document.getElementById('importJsonBtn'),
    importFileInput: document.getElementById('importFileInput'),
    offlineStatusPill: document.getElementById('offlineStatusPill'),
    offlineStatusText: document.getElementById('offlineStatusText'),
    clearAllBtn: document.getElementById('clearAllBtn'),

    confirmModal: document.getElementById('confirmModal'),
    confirmTitle: document.getElementById('confirmTitle'),
    confirmDesc: document.getElementById('confirmDesc'),
    confirmCancelBtn: document.getElementById('confirmCancelBtn'),
    confirmOkBtn: document.getElementById('confirmOkBtn'),

    importModal: document.getElementById('importModal'),
    importSummaryBox: document.getElementById('importSummaryBox'),
    importMergeBtn: document.getElementById('importMergeBtn'),
    importReplaceBtn: document.getElementById('importReplaceBtn'),
    importCancelBtn: document.getElementById('importCancelBtn'),

    toast: document.getElementById('toast')
  };

  /* ---------------- Toast & Modals ---------------- */

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add('is-visible');
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      els.toast.classList.remove('is-visible');
    }, 2200);
  }

  function openModal(modalEl) {
    modalEl.hidden = false;
    requestAnimationFrame(() => {
      modalEl.classList.add('is-open');
    });
  }

  function closeModal(modalEl) {
    modalEl.classList.remove('is-open');
    setTimeout(() => {
      if (!modalEl.classList.contains('is-open')) {
        modalEl.hidden = true;
      }
    }, 260);
  }

  function openConfirm({ title, desc, confirmLabel = '削除する', onConfirm }) {
    els.confirmTitle.textContent = title;
    els.confirmDesc.textContent = desc;
    els.confirmOkBtn.textContent = confirmLabel;
    state.confirmCallback = onConfirm;
    openModal(els.confirmModal);
  }

  /* ---------------- Theme ---------------- */

  function applyTheme(theme, persist = false) {
    const safeTheme = theme === 'light' ? 'light' : 'dark';
    state.theme = safeTheme;
    document.documentElement.setAttribute('data-theme', safeTheme);
    els.themeColorMeta.setAttribute('content', safeTheme === 'light' ? '#F4F4F6' : '#000000');
    els.statusBarMeta.setAttribute('content', safeTheme === 'light' ? 'default' : 'black-translucent');

    const isDark = safeTheme === 'dark';
    els.themeDarkBtn.classList.toggle('is-active', isDark);
    els.themeDarkBtn.setAttribute('aria-checked', String(isDark));
    els.themeLightBtn.classList.toggle('is-active', !isDark);
    els.themeLightBtn.setAttribute('aria-checked', String(!isDark));

    try {
      localStorage.setItem('daypage_theme', safeTheme);
    } catch (e) {}

    if (persist) {
      DiaryDB.setMeta('theme', safeTheme).catch(() => {});
    }
  }

  function applyWeekStart(weekStart, persist = false) {
    const safe = weekStart === 1 ? 1 : 0;
    state.weekStart = safe;
    els.weekStartSunBtn.classList.toggle('is-active', safe === 0);
    els.weekStartMonBtn.classList.toggle('is-active', safe === 1);
    renderWeekdayRow();
    renderCalendarGrid();
    if (persist) {
      DiaryDB.setMeta('weekStart', safe).catch(() => {});
    }
  }

  /* ---------------- Year Range & Calendar ---------------- */

  function ensureYearInRange(year) {
    let changed = false;
    if (year - 2 < state.minYear) {
      state.minYear = year - 4;
      changed = true;
    }
    if (year + 2 > state.maxYear) {
      state.maxYear = year + 4;
      changed = true;
    }
    if (changed) {
      renderYearStrip();
    }
  }

  function renderYearStrip() {
    const activeYear = state.calendarMode === 'month' ? state.viewYear : parseDateStr(state.selectedDate).getFullYear();
    const realYear = new Date().getFullYear();
    const frag = document.createDocumentFragment();

    for (let y = state.minYear; y <= state.maxYear; y++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'year-chip';
      btn.textContent = String(y);
      btn.dataset.year = String(y);
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(y === activeYear));
      if (y === activeYear) btn.classList.add('is-selected');
      if (y === realYear) btn.classList.add('is-current-year');
      btn.addEventListener('click', () => {
        const nextDate = changeYearClamped(state.selectedDate, y);
        selectDate(nextDate, { scrollYear: true });
      });
      frag.appendChild(btn);
    }

    els.yearStrip.innerHTML = '';
    els.yearStrip.appendChild(frag);
    scrollActiveYearIntoView(false);
  }

  function syncYearChipSelection(smooth = true) {
    const activeYear = state.calendarMode === 'month' ? state.viewYear : parseDateStr(state.selectedDate).getFullYear();
    ensureYearInRange(activeYear);
    const chips = els.yearStrip.querySelectorAll('.year-chip');
    chips.forEach((chip) => {
      const isSelected = Number(chip.dataset.year) === activeYear;
      chip.classList.toggle('is-selected', isSelected);
      chip.setAttribute('aria-selected', String(isSelected));
    });
    scrollActiveYearIntoView(smooth);
  }

  function scrollActiveYearIntoView(smooth) {
    const active = els.yearStrip.querySelector('.year-chip.is-selected');
    if (!active) return;
    const targetLeft = active.offsetLeft - els.yearStrip.clientWidth / 2 + active.offsetWidth / 2;
    els.yearStrip.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: smooth ? 'smooth' : 'auto'
    });
  }

  function renderWeekdayRow() {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 7; i++) {
      const dayIdx = (state.weekStart + i) % 7;
      const el = document.createElement('div');
      el.className = 'weekday-label';
      if (dayIdx === 0) el.classList.add('is-sun');
      if (dayIdx === 6) el.classList.add('is-sat');
      el.textContent = WEEKDAYS_SHORT[dayIdx];
      frag.appendChild(el);
    }
    els.weekdayRow.innerHTML = '';
    els.weekdayRow.appendChild(frag);
  }

  function createDayCell(dt, isOutside) {
    const dateStr = formatDateStr(dt);
    const dayIdx = dt.getDay();
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'day-cell';
    btn.dataset.date = dateStr;
    btn.setAttribute('role', 'gridcell');
    btn.setAttribute('aria-label', `${formatJpDateWithWeekday(dateStr)}${state.dateCountMap.has(dateStr) ? '（記録あり）' : ''}`);

    if (isOutside) btn.classList.add('is-outside');
    if (dayIdx === 0) btn.classList.add('is-sun');
    if (dayIdx === 6) btn.classList.add('is-sat');
    if (dateStr === state.todayStr) btn.classList.add('is-today');
    if (dateStr === state.selectedDate) {
      btn.classList.add('is-selected');
      btn.setAttribute('aria-current', 'date');
    }
    if (state.dateCountMap.has(dateStr)) btn.classList.add('has-entry');

    const num = document.createElement('span');
    num.className = 'day-num';
    num.textContent = String(dt.getDate());

    const dot = document.createElement('span');
    dot.className = 'day-dot';
    dot.setAttribute('aria-hidden', 'true');

    btn.appendChild(num);
    btn.appendChild(dot);
    btn.addEventListener('click', () => {
      selectDate(dateStr);
    });
    return btn;
  }

  function renderCalendarGrid() {
    const isMonth = state.calendarMode === 'month';
    els.calendarGrid.classList.toggle('is-month', isMonth);
    els.modeWeekBtn.classList.toggle('is-active', !isMonth);
    els.modeMonthBtn.classList.toggle('is-active', isMonth);
    els.calendarToggleBtn.classList.toggle('is-active', isMonth);
    els.calendarToggleBtn.setAttribute('aria-pressed', String(isMonth));

    const frag = document.createDocumentFragment();

    if (!isMonth) {
      const sel = parseDateStr(state.selectedDate);
      const offset = (sel.getDay() - state.weekStart + 7) % 7;
      const start = new Date(sel.getFullYear(), sel.getMonth(), sel.getDate() - offset);
      state.viewYear = sel.getFullYear();
      state.viewMonth = sel.getMonth();
      els.calendarMonthLabel.textContent = formatMonthLabel(state.viewYear, state.viewMonth);
      els.calPrevBtn.setAttribute('aria-label', '前の週');
      els.calNextBtn.setAttribute('aria-label', '次の週');

      for (let i = 0; i < 7; i++) {
        const dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
        frag.appendChild(createDayCell(dt, false));
      }
    } else {
      els.calendarMonthLabel.textContent = formatMonthLabel(state.viewYear, state.viewMonth);
      els.calPrevBtn.setAttribute('aria-label', '前の月');
      els.calNextBtn.setAttribute('aria-label', '次の月');

      const firstOfMonth = new Date(state.viewYear, state.viewMonth, 1);
      const lead = (firstOfMonth.getDay() - state.weekStart + 7) % 7;
      const daysInMonth = new Date(state.viewYear, state.viewMonth + 1, 0).getDate();
      const totalCells = Math.ceil((lead + daysInMonth) / 7) * 7;

      for (let i = 0; i < totalCells; i++) {
        const dt = new Date(state.viewYear, state.viewMonth, 1 - lead + i);
        const isOutside = dt.getMonth() !== state.viewMonth;
        frag.appendChild(createDayCell(dt, isOutside));
      }
    }

    els.calendarGrid.innerHTML = '';
    els.calendarGrid.appendChild(frag);
    syncYearChipSelection(true);
  }

  function setCalendarMode(mode) {
    const nextMode = mode === 'month' ? 'month' : 'week';
    if (state.calendarMode === nextMode) return;
    state.calendarMode = nextMode;
    const sel = parseDateStr(state.selectedDate);
    state.viewYear = sel.getFullYear();
    state.viewMonth = sel.getMonth();
    renderCalendarGrid();
  }

  /* ---------------- Heading & Composer Hint ---------------- */

  function renderDayHeader() {
    const dt = parseDateStr(state.selectedDate);
    const isToday = state.selectedDate === state.todayStr;
    const rel = getRelativeBadgeText(state.todayStr, state.selectedDate);

    els.dayHeadingDate.textContent = formatJpFullDate(state.selectedDate);
    els.dayHeadingWeekday.textContent = WEEKDAYS_LONG[dt.getDay()];

    els.relativeBadge.textContent = rel.text;
    els.relativeBadge.classList.toggle('is-future', rel.isFuture);
    els.relativeBadge.hidden = false;

    els.todayBtn.classList.toggle('is-away', !isToday);

    const count = state.entries.length;
    els.dayEntryCount.textContent = count > 0 ? `${count}件の記録` : '';

    if (isToday) {
      els.composerTargetHint.hidden = true;
    } else {
      els.composerTargetText.textContent = `${formatJpDateWithWeekday(state.selectedDate)}に記録`;
      els.composerTargetHint.hidden = false;
    }
  }

  /* ---------------- Throwback ("On This Day") ---------------- */

  function renderThrowback() {
    const items = state.throwbackEntries;
    if (!items || items.length === 0) {
      els.throwbackSection.hidden = true;
      els.throwbackSection.innerHTML = '';
      return;
    }

    const selectedYear = parseDateStr(state.selectedDate).getFullYear();
    // Sort: past years newest-first first (last year, 2 years ago...), then future years if any
    const sorted = items.slice().sort((a, b) => {
      const da = selectedYear - a.year;
      const db = selectedYear - b.year;
      if (da > 0 && db <= 0) return -1;
      if (db > 0 && da <= 0) return 1;
      if (b.year !== a.year) return b.year - a.year;
      return (a.time || '').localeCompare(b.time || '');
    });

    const uniqueYears = Array.from(new Set(sorted.map((e) => e.year)));
    const yearSummary = uniqueYears.slice(0, 3).map((y) => `${y}年`).join('・') + (uniqueYears.length > 3 ? ' 他' : '');

    els.throwbackSection.hidden = false;
    els.throwbackSection.classList.toggle('is-expanded', state.throwbackExpanded);
    els.throwbackSection.innerHTML = '';

    const headerBtn = document.createElement('button');
    headerBtn.type = 'button';
    headerBtn.className = 'throwback-header';
    headerBtn.setAttribute('aria-expanded', String(state.throwbackExpanded));
    headerBtn.innerHTML = `
      <div class="throwback-title-wrap">
        <svg class="throwback-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 12a9 9 0 1 0 3-6.7L3 8"/>
          <path d="M3 3v5h5"/>
          <path d="M12 7v5l3 2"/>
        </svg>
        <div style="min-width:0">
          <div class="throwback-title">この日の振り返り · ${sorted.length}件</div>
          <div class="throwback-subtitle">${yearSummary}の記録（タップして表示）</div>
        </div>
      </div>
      <svg class="throwback-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M6 9l6 6 6-6"/>
      </svg>
    `;
    headerBtn.addEventListener('click', () => {
      state.throwbackExpanded = !state.throwbackExpanded;
      renderThrowback();
    });
    els.throwbackSection.appendChild(headerBtn);

    const list = document.createElement('div');
    list.className = 'throwback-preview-list';

    sorted.forEach((entry) => {
      const diffY = selectedYear - entry.year;
      const yearLabel = diffY > 0
        ? `${diffY}年前（${entry.year}年）`
        : diffY < 0
          ? `${Math.abs(diffY)}年後（${entry.year}年）`
          : `${entry.year}年`;

      const row = document.createElement('div');
      row.className = 'throwback-item';
      row.setAttribute('role', 'button');
      row.tabIndex = 0;

      const body = document.createElement('div');
      body.className = 'throwback-item-body';

      const meta = document.createElement('div');
      meta.className = 'throwback-item-meta';

      const yEl = document.createElement('span');
      yEl.className = 'throwback-year-label';
      yEl.textContent = yearLabel;

      const tEl = document.createElement('span');
      tEl.className = 'throwback-time-label';
      tEl.textContent = entry.time;

      meta.appendChild(yEl);
      meta.appendChild(tEl);

      const snippet = document.createElement('div');
      snippet.className = 'throwback-snippet';
      snippet.textContent = entry.text;

      body.appendChild(meta);
      body.appendChild(snippet);

      const jumpBtn = document.createElement('button');
      jumpBtn.type = 'button';
      jumpBtn.className = 'throwback-jump-btn';
      jumpBtn.textContent = '開く';
      jumpBtn.setAttribute('aria-label', `${formatJpFullDate(entry.date)}を開く`);
      jumpBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        selectDate(entry.date);
      });

      row.addEventListener('click', () => {
        state.throwbackExpanded = !state.throwbackExpanded;
        renderThrowback();
      });
      row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          state.throwbackExpanded = !state.throwbackExpanded;
          renderThrowback();
        }
      });

      row.appendChild(body);
      row.appendChild(jumpBtn);
      list.appendChild(row);
    });

    els.throwbackSection.appendChild(list);
  }

  /* ---------------- Entry Cards & Long-Press ---------------- */

  function attachCardInteractions(card, entry) {
    let pressTimer = null;
    let longPressed = false;
    let startX = 0;
    let startY = 0;

    function clearPress() {
      if (pressTimer) {
        clearTimeout(pressTimer);
        pressTimer = null;
      }
      card.classList.remove('is-pressing');
    }

    card.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.entry-menu-btn')) return;
      if (e.button !== undefined && e.button !== 0) return;

      longPressed = false;
      startX = e.clientX;
      startY = e.clientY;
      card.classList.add('is-pressing');

      pressTimer = setTimeout(() => {
        pressTimer = null;
        longPressed = true;
        card.classList.remove('is-pressing');
        if (navigator.vibrate) {
          try { navigator.vibrate(12); } catch (err) {}
        }
        openActionSheet(entry);
      }, 460);
    });

    card.addEventListener('pointermove', (e) => {
      if (!pressTimer) return;
      if (Math.hypot(e.clientX - startX, e.clientY - startY) > 10) {
        clearPress();
      }
    });

    card.addEventListener('pointerup', clearPress);
    card.addEventListener('pointercancel', clearPress);
    card.addEventListener('pointerleave', clearPress);

    card.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      clearPress();
      openActionSheet(entry);
    });

    card.addEventListener('click', (e) => {
      if (e.target.closest('.entry-menu-btn')) return;
      if (longPressed) {
        longPressed = false;
        return;
      }
      openEditSheet(entry);
    });
  }

  function renderEntries() {
    els.entryList.innerHTML = '';

    if (state.entries.length === 0) {
      els.emptyState.hidden = false;
      return;
    }

    els.emptyState.hidden = true;
    const frag = document.createDocumentFragment();

    state.entries.forEach((entry) => {
      const card = document.createElement('article');
      card.className = 'entry-card';
      card.setAttribute('role', 'listitem');
      card.dataset.entryId = entry.id;

      const header = document.createElement('div');
      header.className = 'entry-card-header';

      const meta = document.createElement('div');
      meta.className = 'entry-meta';

      const timeEl = document.createElement('span');
      timeEl.className = 'entry-time';
      timeEl.textContent = entry.time;
      meta.appendChild(timeEl);

      if (entry.isEdited) {
        const editedEl = document.createElement('span');
        editedEl.className = 'entry-edited';
        editedEl.textContent = '編集済';
        meta.appendChild(editedEl);
      }

      const menuBtn = document.createElement('button');
      menuBtn.type = 'button';
      menuBtn.className = 'entry-menu-btn';
      menuBtn.setAttribute('aria-label', '記録のメニューを開く');
      menuBtn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5.5" cy="12" r="1.8"/>
          <circle cx="12" cy="12" r="1.8"/>
          <circle cx="18.5" cy="12" r="1.8"/>
        </svg>
      `;
      menuBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openActionSheet(entry);
      });

      header.appendChild(meta);
      header.appendChild(menuBtn);

      const textEl = document.createElement('p');
      textEl.className = 'entry-text';
      textEl.textContent = entry.text;

      card.appendChild(header);
      card.appendChild(textEl);

      attachCardInteractions(card, entry);
      frag.appendChild(card);
    });

    els.entryList.appendChild(frag);
  }

  /* ---------------- Data Refresh & Navigation ---------------- */

  async function refreshCurrentView({ keepThrowbackState = false } = {}) {
    if (!keepThrowbackState) {
      state.throwbackExpanded = false;
    }
    const monthDay = state.selectedDate.slice(5, 10);
    const year = Number(state.selectedDate.slice(0, 4));

    const [entries, throwback, dateCountMap] = await Promise.all([
      DiaryDB.getEntriesByDate(state.selectedDate),
      DiaryDB.getEntriesByMonthDay(monthDay, year),
      DiaryDB.getDateCountMap()
    ]);

    state.entries = entries;
    state.throwbackEntries = throwback;
    state.dateCountMap = dateCountMap;

    renderCalendarGrid();
    renderDayHeader();
    renderThrowback();
    renderEntries();
  }

  async function selectDate(dateStr, { scrollToTop = true } = {}) {
    state.selectedDate = dateStr;
    const dt = parseDateStr(dateStr);
    state.viewYear = dt.getFullYear();
    state.viewMonth = dt.getMonth();
    ensureYearInRange(state.viewYear);
    await refreshCurrentView();
    if (scrollToTop) {
      els.feedScroll.scrollTop = 0;
    }
  }

  /* ---------------- Entry CRUD Actions ---------------- */

  function autoResizeComposer() {
    els.composerInput.style.height = 'auto';
    const nextHeight = Math.min(144, Math.max(40, els.composerInput.scrollHeight));
    els.composerInput.style.height = nextHeight + 'px';
  }

  function updateSendButtonState() {
    const hasText = els.composerInput.value.trim().length > 0;
    els.sendBtn.disabled = !hasText;
    els.sendBtn.classList.toggle('is-ready', hasText);
  }

  async function handleComposerSubmit(e) {
    if (e) e.preventDefault();
    const text = els.composerInput.value.trim();
    if (!text) return;

    try {
      await DiaryDB.addEntry({
        date: state.selectedDate,
        time: getCurrentTimeStr(),
        text
      });
      els.composerInput.value = '';
      autoResizeComposer();
      updateSendButtonState();
      await refreshCurrentView({ keepThrowbackState: true });
      requestAnimationFrame(() => {
        els.feedScroll.scrollTop = els.feedScroll.scrollHeight;
      });
    } catch (err) {
      showToast('保存できませんでした');
    }
  }

  function openEditSheet(entry) {
    state.activeEntry = entry;
    els.editDateLabel.textContent = formatJpDateWithWeekday(entry.date);
    els.editTimeInput.value = entry.time;
    els.editTextarea.value = entry.text;
    els.editCharCount.textContent = `${entry.text.length}文字`;
    openModal(els.editModal);
    setTimeout(() => {
      els.editTextarea.focus();
      const len = els.editTextarea.value.length;
      els.editTextarea.setSelectionRange(len, len);
    }, 260);
  }

  async function saveEditSheet() {
    if (!state.activeEntry) return;
    const text = els.editTextarea.value.trim();
    if (!text) {
      showToast('本文を入力してください');
      return;
    }
    try {
      await DiaryDB.updateEntry(state.activeEntry.id, {
        text,
        time: els.editTimeInput.value || state.activeEntry.time
      });
      closeModal(els.editModal);
      state.activeEntry = null;
      await refreshCurrentView({ keepThrowbackState: true });
      showToast('記録を更新しました');
    } catch (err) {
      showToast('更新できませんでした');
    }
  }

  function openActionSheet(entry) {
    state.activeEntry = entry;
    els.actionPreviewTime.textContent = `${formatJpDateWithWeekday(entry.date)} · ${entry.time}`;
    els.actionPreviewText.textContent = entry.text.replace(/\s+/g, ' ');
    openModal(els.actionModal);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        showToast('コピーしました');
        return;
      }
    } catch (e) {}

    // Fallback for older iOS WebViews
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      document.execCommand('copy');
      document.body.removeChild(ta);
      showToast('コピーしました');
    } catch (e) {
      showToast('コピーできませんでした');
    }
  }

  function confirmDeleteEntry(entry) {
    openConfirm({
      title: 'この記録を削除しますか？',
      desc: `${formatJpDateWithWeekday(entry.date)} ${entry.time}\n削除した記録は元に戻せません。`,
      confirmLabel: '削除する',
      onConfirm: async () => {
        try {
          await DiaryDB.deleteEntry(entry.id);
          await refreshCurrentView({ keepThrowbackState: true });
          showToast('記録を削除しました');
        } catch (err) {
          showToast('削除できませんでした');
        }
      }
    });
  }

  /* ---------------- Settings & Backup ---------------- */

  async function refreshSettingsStats() {
    const stats = await DiaryDB.getStats();
    els.statTotalEntries.textContent = String(stats.totalEntries);
    els.statTotalDays.textContent = String(stats.totalDays);
    els.statLastBackup.textContent = formatBackupTimestamp(stats.lastBackupAt);
    updateOfflineBadge();
  }

  function updateOfflineBadge() {
    const ready = Boolean(state.swReady || (navigator.serviceWorker && navigator.serviceWorker.controller));
    if (ready) {
      els.offlineStatusText.textContent = 'オフライン動作準備完了';
    } else if (!('serviceWorker' in navigator)) {
      els.offlineStatusText.textContent = '端末内保存（IndexedDB）有効';
    } else {
      els.offlineStatusText.textContent = 'オフラインキャッシュ準備中…';
    }
  }

  async function openSettingsSheet() {
    await refreshSettingsStats();
    openModal(els.settingsModal);
  }

  async function handleExportJson() {
    try {
      const payload = await DiaryDB.exportAllData();
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const filename = `daypage-backup-${getTodayStr()}.json`;

      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);

      await refreshSettingsStats();
      showToast(`バックアップを保存しました（${payload.entryCount}件）`);
    } catch (err) {
      showToast('書き出しに失敗しました');
    }
  }

  function handleImportFileSelected(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const normalized = DiaryDB.normalizeImportedPayload(String(reader.result || ''));
        if (normalized.entries.length === 0) {
          showToast('読み込める記録がありませんでした');
          return;
        }
        state.pendingImport = normalized;

        const rangeText = normalized.minDate && normalized.maxDate
          ? `${formatJpFullDate(normalized.minDate)} 〜 ${formatJpFullDate(normalized.maxDate)}`
          : '-';
        const skippedHtml = normalized.skipped > 0
          ? `<br>形式不正でスキップ: <strong>${normalized.skipped}件</strong>`
          : '';
        els.importSummaryBox.innerHTML =
          `ファイル内の記録数: <strong>${normalized.entries.length}件</strong><br>` +
          `期間: <strong>${rangeText}</strong>` +
          skippedHtml;

        openModal(els.importModal);
      } catch (err) {
        showToast('JSONファイルの形式が正しくありません');
      }
    };
    reader.onerror = () => {
      showToast('ファイルを読み込めませんでした');
    };
    reader.readAsText(file, 'utf-8');
  }

  async function executeImport(mode) {
    if (!state.pendingImport) return;
    const payload = state.pendingImport;
    state.pendingImport = null;
    closeModal(els.importModal);

    try {
      const count = await DiaryDB.importEntries(payload, mode);
      if (mode === 'replace' && payload.settings) {
        if (payload.settings.theme) applyTheme(payload.settings.theme, false);
        if (payload.settings.weekStart !== null) applyWeekStart(payload.settings.weekStart, false);
      }
      await refreshCurrentView();
      await refreshSettingsStats();
      showToast(mode === 'replace' ? `${count}件の記録に復元しました` : `${count}件の記録を統合しました`);
    } catch (err) {
      showToast('復元に失敗しました');
    }
  }

  /* ---------------- Keyboard / Viewport Handling (iPhone) ---------------- */

  function setupViewportHandler() {
    if (!window.visualViewport) return;
    const vv = window.visualViewport;

    const update = () => {
      // Calculate software keyboard height cleanly
      const keyboardHeight = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      document.documentElement.style.setProperty('--keyboard-offset', `${Math.round(keyboardHeight)}px`);
    };

    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    window.addEventListener('orientationchange', () => setTimeout(update, 180));
  }

  /* ---------------- Calendar Touch Swipe ---------------- */

  function setupCalendarSwipe() {
    let startX = 0;
    let startY = 0;
    let tracking = false;

    els.calendarGrid.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      tracking = true;
    }, { passive: true });

    els.calendarGrid.addEventListener('touchend', (e) => {
      if (!tracking || e.changedTouches.length !== 1) return;
      tracking = false;
      const dx = e.changedTouches[0].clientX - startX;
      const dy = e.changedTouches[0].clientY - startY;
      if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
      shiftCalendar(dx < 0 ? 1 : -1);
    }, { passive: true });
  }

  function shiftCalendar(dir) {
    if (state.calendarMode === 'week') {
      selectDate(addDays(state.selectedDate, dir * 7));
    } else {
      const next = new Date(state.viewYear, state.viewMonth + dir, 1);
      state.viewYear = next.getFullYear();
      state.viewMonth = next.getMonth();
      ensureYearInRange(state.viewYear);
      renderCalendarGrid();
    }
  }

  /* ---------------- Date Rollover Check on Resume ---------------- */

  function checkTodayRollover() {
    const nowToday = getTodayStr();
    if (nowToday !== state.todayStr) {
      const wasOnOldToday = state.selectedDate === state.todayStr;
      state.todayStr = nowToday;
      if (wasOnOldToday) {
        selectDate(nowToday);
      } else {
        renderCalendarGrid();
        renderDayHeader();
      }
    }
  }

  /* ---------------- Event Binding ---------------- */

  function bindEvents() {
    // Top bar navigation
    els.prevDayBtn.addEventListener('click', () => selectDate(addDays(state.selectedDate, -1)));
    els.nextDayBtn.addEventListener('click', () => selectDate(addDays(state.selectedDate, 1)));
    els.todayBtn.addEventListener('click', () => {
      state.todayStr = getTodayStr();
      selectDate(state.todayStr);
    });
    els.calendarToggleBtn.addEventListener('click', () => {
      setCalendarMode(state.calendarMode === 'week' ? 'month' : 'week');
    });
    els.settingsBtn.addEventListener('click', openSettingsSheet);

    // Year navigation
    els.prevYearBtn.addEventListener('click', () => {
      const curYear = state.calendarMode === 'month' ? state.viewYear : parseDateStr(state.selectedDate).getFullYear();
      selectDate(changeYearClamped(state.selectedDate, curYear - 1));
    });
    els.nextYearBtn.addEventListener('click', () => {
      const curYear = state.calendarMode === 'month' ? state.viewYear : parseDateStr(state.selectedDate).getFullYear();
      selectDate(changeYearClamped(state.selectedDate, curYear + 1));
    });

    // Week / Month arrows and mode switch
    els.calPrevBtn.addEventListener('click', () => shiftCalendar(-1));
    els.calNextBtn.addEventListener('click', () => shiftCalendar(1));
    els.modeWeekBtn.addEventListener('click', () => setCalendarMode('week'));
    els.modeMonthBtn.addEventListener('click', () => setCalendarMode('month'));

    // Composer
    els.composerInput.addEventListener('input', () => {
      autoResizeComposer();
      updateSendButtonState();
    });
    els.composerInput.addEventListener('keydown', (e) => {
      // Allow Enter for newlines & Japanese IME conversion; Cmd/Ctrl+Enter submits
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        handleComposerSubmit();
      }
    });
    els.composerForm.addEventListener('submit', handleComposerSubmit);

    // Edit Modal
    els.editCancelBtn.addEventListener('click', () => {
      closeModal(els.editModal);
      state.activeEntry = null;
    });
    els.editSaveBtn.addEventListener('click', saveEditSheet);
    els.editTextarea.addEventListener('input', () => {
      els.editCharCount.textContent = `${els.editTextarea.value.length}文字`;
    });
    els.editTextarea.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        saveEditSheet();
      }
    });
    els.editDeleteBtn.addEventListener('click', () => {
      const entry = state.activeEntry;
      if (!entry) return;
      closeModal(els.editModal);
      setTimeout(() => confirmDeleteEntry(entry), 120);
    });
    els.editModal.addEventListener('click', (e) => {
      if (e.target === els.editModal) {
        closeModal(els.editModal);
        state.activeEntry = null;
      }
    });

    // Action Sheet
    els.actionEditBtn.addEventListener('click', () => {
      const entry = state.activeEntry;
      closeModal(els.actionModal);
      if (entry) setTimeout(() => openEditSheet(entry), 140);
    });
    els.actionCopyBtn.addEventListener('click', () => {
      const entry = state.activeEntry;
      closeModal(els.actionModal);
      if (entry) copyText(entry.text);
    });
    els.actionDeleteBtn.addEventListener('click', () => {
      const entry = state.activeEntry;
      closeModal(els.actionModal);
      if (entry) setTimeout(() => confirmDeleteEntry(entry), 140);
    });
    els.actionCancelBtn.addEventListener('click', () => closeModal(els.actionModal));
    els.actionModal.addEventListener('click', (e) => {
      if (e.target === els.actionModal) closeModal(els.actionModal);
    });

    // Settings Modal
    els.settingsCloseBtn.addEventListener('click', () => closeModal(els.settingsModal));
    els.settingsModal.addEventListener('click', (e) => {
      if (e.target === els.settingsModal) closeModal(els.settingsModal);
    });
    els.themeDarkBtn.addEventListener('click', () => applyTheme('dark', true));
    els.themeLightBtn.addEventListener('click', () => applyTheme('light', true));
    els.weekStartSunBtn.addEventListener('click', () => applyWeekStart(0, true));
    els.weekStartMonBtn.addEventListener('click', () => applyWeekStart(1, true));
    els.exportJsonBtn.addEventListener('click', handleExportJson);
    els.importJsonBtn.addEventListener('click', () => els.importFileInput.click());
    els.importFileInput.addEventListener('change', handleImportFileSelected);

    els.clearAllBtn.addEventListener('click', () => {
      openConfirm({
        title: 'すべての記録を削除しますか？',
        desc: '端末内の日記データがすべて消去されます。\n必要に応じて先にJSONバックアップを保存してください。',
        confirmLabel: 'すべて削除',
        onConfirm: async () => {
          try {
            await DiaryDB.clearAllEntries();
            await refreshCurrentView();
            await refreshSettingsStats();
            showToast('すべての記録を削除しました');
          } catch (err) {
            showToast('削除に失敗しました');
          }
        }
      });
    });

    // Confirm Modal
    els.confirmCancelBtn.addEventListener('click', () => {
      state.confirmCallback = null;
      closeModal(els.confirmModal);
    });
    els.confirmOkBtn.addEventListener('click', async () => {
      const fn = state.confirmCallback;
      state.confirmCallback = null;
      closeModal(els.confirmModal);
      if (typeof fn === 'function') await fn();
    });
    els.confirmModal.addEventListener('click', (e) => {
      if (e.target === els.confirmModal) {
        state.confirmCallback = null;
        closeModal(els.confirmModal);
      }
    });

    // Import Modal
    els.importMergeBtn.addEventListener('click', () => executeImport('merge'));
    els.importReplaceBtn.addEventListener('click', () => executeImport('replace'));
    els.importCancelBtn.addEventListener('click', () => {
      state.pendingImport = null;
      closeModal(els.importModal);
    });
    els.importModal.addEventListener('click', (e) => {
      if (e.target === els.importModal) {
        state.pendingImport = null;
        closeModal(els.importModal);
      }
    });

    // Close modals with Escape
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      [els.confirmModal, els.importModal, els.actionModal, els.editModal, els.settingsModal].forEach((m) => {
        if (!m.hidden) closeModal(m);
      });
    });

    // Resume / visibility rollover
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkTodayRollover();
    });

    setupCalendarSwipe();
    setupViewportHandler();
  }

  /* ---------------- Service Worker & Persistence ---------------- */

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) {
      updateOfflineBadge();
      return;
    }

    navigator.serviceWorker.register('./sw.js', { scope: './' })
      .then((reg) => {
        if (reg.active || navigator.serviceWorker.controller) {
          state.swReady = true;
          updateOfflineBadge();
        }
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'activated' || worker.state === 'installed') {
              state.swReady = true;
              updateOfflineBadge();
            }
          });
        });
      })
      .catch(() => {
        updateOfflineBadge();
      });

    navigator.serviceWorker.ready.then(() => {
      state.swReady = true;
      updateOfflineBadge();
    }).catch(() => {});

    // Ask browser to keep IndexedDB persistent when possible
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      navigator.storage.persist().catch(() => {});
    }
  }

  /* ---------------- Initialize ---------------- */

  async function init() {
    bindEvents();

    // Load theme & weekStart from IndexedDB (falling back to localStorage for theme)
    let savedTheme = 'dark';
    try {
      savedTheme = localStorage.getItem('daypage_theme') === 'light' ? 'light' : 'dark';
    } catch (e) {}

    try {
      await DiaryDB.openDB();
      const [dbTheme, dbWeekStart] = await Promise.all([
        DiaryDB.getMeta('theme', null),
        DiaryDB.getMeta('weekStart', 0)
      ]);
      if (dbTheme === 'light' || dbTheme === 'dark') {
        savedTheme = dbTheme;
      } else {
        await DiaryDB.setMeta('theme', savedTheme);
      }
      applyTheme(savedTheme, false);
      applyWeekStart(dbWeekStart, false);
    } catch (err) {
      applyTheme(savedTheme, false);
      applyWeekStart(0, false);
      showToast('端末内ストレージの初期化に失敗しました');
    }

    renderYearStrip();
    await refreshCurrentView();
    registerServiceWorker();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
