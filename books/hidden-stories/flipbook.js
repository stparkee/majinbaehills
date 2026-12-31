/* ══════════════════════════════════════════════════════════════
   건축현장 숨은 이야기 · 3D 플립북 뷰어 엔진 (의존성 0)
   - PC(≥900px): 2쪽 펼침 + CSS 3D rotateY 책장 넘김 (rAF 구동)
   - 모바일(<900px): 단면 뷰 + 스와이프 + 하단 이전/다음 바
   ══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ── 12쪽 데이터 ─────────────────────────── */
  const PAGES = [
    { n: 1,  label: '앞표지' },
    { n: 2,  label: '표제지' },
    { n: 3,  label: '저자 소개' },
    { n: 4,  label: '프롤로그 ①' },
    { n: 5,  label: '프롤로그 ②' },
    { n: 6,  label: '프롤로그 ③' },
    { n: 7,  label: '목차' },
    { n: 8,  label: '전체 목차 ①' },
    { n: 9,  label: '전체 목차 ②' },
    { n: 10, label: '이 책을 읽는 법' },
    { n: 11, label: 'PART 01 간지' },
    { n: 12, label: '판권지' }
  ].map(function (p) {
    p.src = 'pages/p' + String(p.n).padStart(2, '0') + '.webp';
    p.th = 'pages/thumbs/t' + String(p.n).padStart(2, '0') + '.webp';
    return p;
  });

  const TOTAL = PAGES.length;        // 12
  const LEAVES = TOTAL / 2;          // 6장 (책장) → 펼침 뷰 0..6
  const LAST_VIEW = LEAVES;          // 6
  const AR = 875 / 1240;             // A5 비율
  const ZOOMS = [1, 1.35, 1.7];
  const DESKTOP_MIN = 900;
  const TOC_PAGE = 7;

  const $ = function (sel) { return document.querySelector(sel); };

  const app = $('#app');
  const viewport = $('#viewport');
  const stage = $('#stage');
  const bookStage = $('#bookStage');
  const bookEl = $('#book');
  const mBook = $('#mBook');
  const topbar = $('#topbar');
  const bottombar = $('#bottombar');
  const pager = $('#pager');
  const pageText = $('#pageText');
  const pageLabel = $('#pageLabel');
  const slider = $('#slider');
  const sliderInfo = $('#sliderInfo');
  const ticksEl = $('#ticks');
  const thumbsEl = $('#thumbs');
  const drawer = $('#drawer');
  const backdrop = $('#backdrop');
  const zoomText = $('#zoomText');
  const soundText = $('#soundText');
  const fullText = $('#fullText');
  const btnPrev = $('#btnPrev');
  const btnNext = $('#btnNext');
  const btnToc = $('#btnToc');
  const btnGrid = $('#btnGrid');
  const btnZoom = $('#btnZoom');
  const btnPdf = $('#btnPdf');
  const btnFull = $('#btnFull');
  const btnSound = $('#btnSound');
  const arrowPrev = $('#arrowPrev');
  const arrowNext = $('#arrowNext');
  const btnCloseDrawer = $('#btnCloseDrawer');

  /* ── 상태 ────────────────────────────────── */
  const state = {
    mode: window.innerWidth >= DESKTOP_MIN ? 'spread' : 'single',
    view: 0,          // PC: 0..6
    page: 1,          // 기준 쪽 (1..12)
    zoomIdx: 0,
    zoom: 1,
    sound: true,
    drawer: false
  };

  const leaves = [];
  let mPages = [];
  let wantView = null;     // 목표 뷰 (빠른 연속 클릭 시 목적지)
  let runnerActive = false;

  /* ── 쪽 ↔ 뷰 매핑 ────────────────────────── */
  function pageToView(p) {
    if (p <= 1) return 0;
    if (p >= TOTAL) return LAST_VIEW;
    return Math.floor((p - 2) / 2) + 1;       // 2→1, 3→1, 4→2 … 10→5, 11→5
  }
  function viewFirstPage(v) {
    if (v === 0) return 1;
    if (v === LAST_VIEW) return TOTAL;
    return 2 * v;                              // v=1→2 … v=5→10
  }
  function viewPages(v) {
    if (v === 0) return [1];
    if (v === LAST_VIEW) return [TOTAL];
    return [2 * v, 2 * v + 1];
  }
  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  /* ── DOM 구성 ────────────────────────────── */
  function faceHTML(side, n) {
    const p = PAGES[n - 1];
    return '<div class="face ' + side + '">' +
      '<img src="' + p.src + '" alt="' + n + '쪽 · ' + p.label + '" draggable="false">' +
      '<span class="shade"></span><span class="gloss"></span>' +
      '</div>';
  }

  function buildBook() {
    for (let k = 0; k < LEAVES; k++) {
      const leaf = document.createElement('div');
      leaf.className = 'leaf';
      leaf.dataset.k = String(k);
      leaf.innerHTML = faceHTML('front', 2 * k + 1) + faceHTML('back', 2 * k + 2);
      bookEl.appendChild(leaf);
      leaves.push(leaf);
    }
  }

  function buildMobile() {
    PAGES.forEach(function (p) {
      const d = document.createElement('div');
      d.className = 'm-page';
      d.dataset.page = String(p.n);
      d.innerHTML = '<img src="' + p.src + '" alt="' + p.n + '쪽 · ' + p.label + '" draggable="false">';
      mBook.appendChild(d);
    });
    mPages = Array.prototype.slice.call(mBook.children);
  }

  function buildThumbs() {
    thumbsEl.innerHTML = PAGES.map(function (p) {
      return '<button type="button" class="thumb" data-page="' + p.n + '" aria-label="' + p.n + '쪽 ' + p.label + '로 이동">' +
        '<span class="timg"><img src="' + p.th + '" alt="" draggable="false"><i>' + String(p.n).padStart(2, '0') + '</i></span>' +
        '<span class="tlabel">' + p.label + '</span></button>';
    }).join('');
  }

  function buildTicks() {
    ticksEl.innerHTML = PAGES.map(function (p) {
      return '<button type="button" class="tick" data-page="' + p.n + '" tabindex="-1">' + p.n + '</button>';
    }).join('');
  }

  /* ── 레이아웃 ────────────────────────────── */
  function layout() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const newMode = w >= DESKTOP_MIN ? 'spread' : 'single';
    state.mode = newMode;
    app.dataset.mode = newMode;
    app.dataset.zoom = state.zoom > 1 ? 'on' : 'off';

    // 모드 전환 시 기준 쪽 유지
    if (newMode === 'spread') {
      state.view = pageToView(state.page);
    }

    const topH = topbar.getBoundingClientRect().height;
    const botH = bottombar.getBoundingClientRect().height;

    let pw;
    if (newMode === 'spread') {
      const availW = w - 150;                 // 좌우 화살표(52+16×2)와 여백
      const availH = h - topH - botH - 46;
      pw = Math.floor(Math.min(availW / 2, availH * AR));
    } else {
      const availW = w - 18;
      const availH = h - topH - botH - 28;
      pw = Math.floor(Math.min(availW, availH * AR));
    }
    pw = Math.max(120, pw);
    pw = Math.round(pw * state.zoom);
    const ph = Math.round(pw / AR);

    document.documentElement.style.setProperty('--pw', pw + 'px');
    document.documentElement.style.setProperty('--ph', ph + 'px');

    if (newMode === 'spread') {
      applyViewInstant(state.view);
    } else {
      showMobilePage(state.page, 1, false);
    }
    updateChrome();

    if (state.zoom > 1) centerScroll();
  }

  function centerScroll() {
    requestAnimationFrame(function () {
      viewport.scrollLeft = Math.max(0, (viewport.scrollWidth - viewport.clientWidth) / 2);
      viewport.scrollTop = Math.max(0, (viewport.scrollHeight - viewport.clientHeight) / 2);
    });
  }

  /* ── PC 펼침 뷰 ──────────────────────────── */
  function applyZ(v) {
    leaves.forEach(function (leaf, k) {
      leaf.style.zIndex = k < v ? String(k + 1) : String(100 - k);
    });
  }

  function setStageOffset(v, animate) {
    // view 0(표지 단독): 오른쪽 반쪽 책장을 왼쪽으로 25%(=PW/2) 옮겨 중앙 정렬
    // view 6(뒤표지 단독): 왼쪽 반쪽 책장을 오른쪽으로 25% 옮겨 중앙 정렬
    const x = v === 0 ? '-25%' : v === LAST_VIEW ? '25%' : '0%';
    if (!animate) {
      bookStage.classList.add('no-anim');
      bookStage.style.transform = 'translateX(' + x + ')';
      void bookStage.offsetWidth;
      requestAnimationFrame(function () { bookStage.classList.remove('no-anim'); });
    } else {
      bookStage.classList.remove('no-anim');
      bookStage.style.transform = 'translateX(' + x + ')';
    }
  }

  function applyViewInstant(v) {
    state.view = v;
    bookStage.dataset.view = String(v);
    leaves.forEach(function (leaf, k) {
      leaf.classList.remove('turning');
      leaf.classList.toggle('flipped', k < v);
      leaf.style.transform = '';
      leaf.querySelectorAll('.shade,.gloss').forEach(function (el) { el.style.opacity = '0'; });
    });
    applyZ(v);
    setStageOffset(v, false);
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function flipStep(dir, dur) {
    return new Promise(function (resolve) {
      const s = state.view;
      const fwd = dir > 0;
      const leaf = fwd ? leaves[s] : leaves[s - 1];
      if (!leaf) { resolve(); return; }

      const from = fwd ? 0 : -180;
      const to = fwd ? -180 : 0;
      const newView = s + dir;
      const k = Number(leaf.dataset.k);

      leaf.style.zIndex = '200';
      leaf.classList.add('turning');
      playRustle(fwd);
      setStageOffset(newView, true);

      const shades = leaf.querySelectorAll('.shade');
      const glosses = leaf.querySelectorAll('.gloss');
      const t0 = performance.now();

      function frame(now) {
        const t = Math.min(1, (now - t0) / dur);
        const e = easeInOutCubic(t);
        const ang = from + (to - from) * e;
        leaf.style.transform = 'rotateY(' + ang.toFixed(2) + 'deg)';
        const pulse = Math.sin(Math.PI * t);
        const sh = (0.5 * pulse).toFixed(3);
        const gl = (0.3 * pulse).toFixed(3);
        shades[0].style.opacity = sh;
        shades[1].style.opacity = sh;
        glosses[0].style.opacity = gl;
        glosses[1].style.opacity = gl;
        if (t < 1) {
          requestAnimationFrame(frame);
        } else {
          leaf.classList.remove('turning');
          leaf.style.transform = '';
          leaf.classList.toggle('flipped', k < newView);
          shades[0].style.opacity = '0';
          shades[1].style.opacity = '0';
          glosses[0].style.opacity = '0';
          glosses[1].style.opacity = '0';
          state.view = newView;
          state.page = viewFirstPage(newView);
          bookStage.dataset.view = String(newView);
          applyZ(newView);
          updateChrome();
          resolve();
        }
      }
      requestAnimationFrame(frame);
    });
  }

  function requestView(v) {
    wantView = clamp(v, 0, LAST_VIEW);
    if (!runnerActive) runRunner();
  }

  async function runRunner() {
    runnerActive = true;
    try {
      while (wantView !== null && wantView !== state.view) {
        const dir = wantView > state.view ? 1 : -1;
        const steps = Math.abs(wantView - state.view);
        await flipStep(dir, steps > 1 ? 420 : 820);
      }
    } finally {
      wantView = null;
      runnerActive = false;
      updateChrome();
    }
  }

  function currentViewTarget() {
    return wantView !== null ? wantView : state.view;
  }

  /* ── 모바일 단면 뷰 ──────────────────────── */
  function showMobilePage(n, dir, animate) {
    mPages.forEach(function (el, i) {
      const p = i + 1;
      el.classList.remove('is-active', 'in-next', 'in-prev');
      if (p === n) {
        if (animate) {
          void el.offsetWidth;
          el.classList.add('is-active', dir > 0 ? 'in-next' : 'in-prev');
        } else {
          el.classList.add('is-active');
        }
      }
    });
  }

  function goPage(n, dir) {
    n = clamp(n, 1, TOTAL);
    if (n === state.page) return;
    const prev = state.page;
    if (dir === undefined) dir = n > prev ? 1 : -1;
    state.page = n;
    showMobilePage(n, dir, true);
    playRustle(dir > 0);
    updateChrome();
  }

  /* ── 공통 이동 ───────────────────────────── */
  function next() {
    if (state.mode === 'spread') requestView(currentViewTarget() + 1);
    else goPage(state.page + 1, 1);
  }
  function prev() {
    if (state.mode === 'spread') requestView(currentViewTarget() - 1);
    else goPage(state.page - 1, -1);
  }
  function jumpToPage(p) {
    p = clamp(p, 1, TOTAL);
    if (state.mode === 'spread') {
      state.page = p;
      const v = pageToView(p);
      if (v === state.view) updateChrome();
      else requestView(v);
    } else {
      goPage(p);
    }
  }

  /* ── 상단·하단 UI 갱신 ───────────────────── */
  function visiblePages() {
    if (state.mode === 'spread') return viewPages(state.view);
    return [state.page];
  }

  let sliderDragging = false;

  function updateChrome() {
    let text, label;
    if (state.mode === 'spread') {
      const v = state.view;
      if (v === 0) { text = '1 / ' + TOTAL; label = PAGES[0].label; }
      else if (v === LAST_VIEW) { text = TOTAL + ' / ' + TOTAL; label = PAGES[TOTAL - 1].label; }
      else {
        const a = 2 * v, b = 2 * v + 1;
        text = a + '-' + b + ' / ' + TOTAL;
        label = PAGES[a - 1].label + ' · ' + PAGES[b - 1].label;
      }
    } else {
      text = state.page + ' / ' + TOTAL;
      label = PAGES[state.page - 1].label;
    }
    pageText.textContent = text;
    pageLabel.textContent = label;

    if (!sliderDragging) {
      slider.value = String(state.page);
      sliderInfo.textContent = state.page + '쪽 · ' + PAGES[state.page - 1].label;
    }
    const pct = ((Number(slider.value) - 1) / (TOTAL - 1)) * 100;
    slider.style.setProperty('--fill', pct.toFixed(2) + '%');

    const vis = visiblePages();
    document.querySelectorAll('.tick').forEach(function (t) {
      t.classList.toggle('active', vis.indexOf(Number(t.dataset.page)) !== -1);
    });
    document.querySelectorAll('.thumb').forEach(function (th) {
      th.classList.toggle('active', vis.indexOf(Number(th.dataset.page)) !== -1);
    });

    const atStart = state.mode === 'spread' ? state.view === 0 : state.page === 1;
    const atEnd = state.mode === 'spread' ? state.view === LAST_VIEW : state.page === TOTAL;
    btnPrev.disabled = atStart;
    btnNext.disabled = atEnd;
    arrowPrev.disabled = atStart;
    arrowNext.disabled = atEnd;

    zoomText.textContent = '확대 ' + Math.round(state.zoom * 100) + '%';

    try {
      const h = '#p=' + state.page;
      if (location.hash !== h) history.replaceState(null, '', h);
    } catch (e) { /* file:// 등에서 막히면 무시 */ }
  }

  /* ── 서랍 ────────────────────────────────── */
  function openDrawer() {
    state.drawer = true;
    drawer.classList.add('open');
    drawer.setAttribute('aria-hidden', 'false');
    backdrop.classList.add('show');
    backdrop.setAttribute('aria-hidden', 'false');
    btnGrid.setAttribute('aria-expanded', 'true');
    const act = thumbsEl.querySelector('.thumb.active') || thumbsEl.querySelector('.thumb');
    if (act) act.scrollIntoView({ block: 'nearest' });
  }
  function closeDrawer() {
    if (!state.drawer) return;
    state.drawer = false;
    drawer.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
    backdrop.classList.remove('show');
    backdrop.setAttribute('aria-hidden', 'true');
    btnGrid.setAttribute('aria-expanded', 'false');
  }
  function toggleDrawer() { if (state.drawer) closeDrawer(); else openDrawer(); }

  /* ── 확대 / 전체화면 / 소리 ───────────────── */
  function cycleZoom() {
    state.zoomIdx = (state.zoomIdx + 1) % ZOOMS.length;
    state.zoom = ZOOMS[state.zoomIdx];
    layout();
  }

  function toggleFullscreen() {
    const doc = document;
    const el = doc.documentElement;
    if (!doc.fullscreenElement) {
      if (el.requestFullscreen) {
        const p = el.requestFullscreen();
        if (p && p.catch) p.catch(function () {});
      }
    } else if (doc.exitFullscreen) {
      doc.exitFullscreen();
    }
  }
  function onFullscreenChange() {
    const on = !!document.fullscreenElement;
    btnFull.setAttribute('aria-pressed', on ? 'true' : 'false');
    fullText.textContent = on ? '전체화면 끄기' : '전체화면';
  }

  function toggleSound() {
    state.sound = !state.sound;
    btnSound.setAttribute('aria-pressed', state.sound ? 'true' : 'false');
    soundText.textContent = state.sound ? '소리 켜짐' : '소리 꺼짐';
    if (state.sound) playRustle(true);
  }

  /* ── 페이지 넘김 소리 (Web Audio 합성) ─────── */
  let actx = null;
  function playRustle(fwd) {
    if (!state.sound) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!actx) actx = new AC();
      if (actx.state === 'suspended') actx.resume();
      const dur = 0.42, sr = actx.sampleRate, len = Math.floor(sr * dur);
      const buf = actx.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.04 * w) / 1.04;      // 갈색 소음
        d[i] = last * 3.4;
      }
      const src = actx.createBufferSource();
      src.buffer = buf;
      const bp = actx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 0.85;
      const t = actx.currentTime;
      bp.frequency.setValueAtTime(fwd ? 2300 : 1500, t);
      bp.frequency.exponentialRampToValueAtTime(fwd ? 700 : 1900, t + dur);
      const g = actx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.085, t + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(bp);
      bp.connect(g);
      g.connect(actx.destination);
      src.start(t);
      src.stop(t + dur + 0.02);
    } catch (e) { /* 소리 실패는 조용히 무시 */ }
  }

  /* ── 이벤트 연결 ─────────────────────────── */
  function bindEvents() {
    btnNext.addEventListener('click', next);
    btnPrev.addEventListener('click', prev);
    arrowNext.addEventListener('click', next);
    arrowPrev.addEventListener('click', prev);
    btnToc.addEventListener('click', function () { jumpToPage(TOC_PAGE); });
    btnGrid.addEventListener('click', toggleDrawer);
    btnZoom.addEventListener('click', cycleZoom);
    btnFull.addEventListener('click', toggleFullscreen);
    btnSound.addEventListener('click', toggleSound);
    btnCloseDrawer.addEventListener('click', closeDrawer);
    backdrop.addEventListener('click', closeDrawer);
    document.addEventListener('fullscreenchange', onFullscreenChange);

    // PC: 무대 좌/우 절반 클릭으로 이전/다음
    stage.addEventListener('click', function (e) {
      if (state.mode !== 'spread') return;
      const x = e.clientX;
      if (x > window.innerWidth / 2) next(); else prev();
    });

    // 서랍 썸네일
    thumbsEl.addEventListener('click', function (e) {
      const btn = e.target.closest('.thumb');
      if (!btn) return;
      jumpToPage(Number(btn.dataset.page));
      closeDrawer();
    });

    // 하단 눈금
    ticksEl.addEventListener('click', function (e) {
      const btn = e.target.closest('.tick');
      if (!btn) return;
      jumpToPage(Number(btn.dataset.page));
    });

    // 슬라이더 (드래그 중 미리보기 → 놓으면 이동)
    slider.addEventListener('pointerdown', function () { sliderDragging = true; });
    window.addEventListener('pointerup', function () { sliderDragging = false; });
    slider.addEventListener('input', function () {
      const n = Number(slider.value);
      sliderInfo.textContent = n + '쪽 · ' + PAGES[n - 1].label;
      pageText.textContent = n + ' / ' + TOTAL;
      pageLabel.textContent = PAGES[n - 1].label;
      const pct = ((n - 1) / (TOTAL - 1)) * 100;
      slider.style.setProperty('--fill', pct.toFixed(2) + '%');
    });
    slider.addEventListener('change', function () {
      sliderDragging = false;
      jumpToPage(Number(slider.value));
      updateChrome();
    });

    // 키보드
    window.addEventListener('keydown', function (e) {
      const tgt = e.target;
      if (tgt && tgt.closest && tgt.closest('input, textarea, select')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      switch (e.key) {
        case 'ArrowRight':
        case 'PageDown':
          e.preventDefault(); next(); break;
        case ' ':
          if (tgt && tgt.closest && tgt.closest('button, a')) return;
          e.preventDefault(); next(); break;
        case 'ArrowLeft':
        case 'PageUp':
          e.preventDefault(); prev(); break;
        case 'Home':
          e.preventDefault(); jumpToPage(1); break;
        case 'End':
          e.preventDefault(); jumpToPage(TOTAL); break;
        case 'Escape':
          closeDrawer(); break;
        case 'g': case 'G':
          toggleDrawer(); break;
      }
    });

    // 모바일: 탭(좌 30% 이전 / 나머지 다음) + 좌우 스와이프 (Pointer Events)
    let ptr = null;
    viewport.addEventListener('pointerdown', function (e) {
      if (state.mode !== 'single') return;
      ptr = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
    });
    viewport.addEventListener('pointerup', function (e) {
      if (state.mode !== 'single' || !ptr || ptr.id !== e.pointerId) return;
      const dx = e.clientX - ptr.x;
      const dy = e.clientY - ptr.y;
      const dt = performance.now() - ptr.t;
      ptr = null;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        if (dx < 0) next(); else prev();
        return;
      }
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && dt < 600) {
        if (e.clientX < window.innerWidth * 0.3) prev(); else next();
      }
    });
    viewport.addEventListener('pointercancel', function () { ptr = null; });

    // 리사이즈
    let rTimer = null;
    window.addEventListener('resize', function () {
      clearTimeout(rTimer);
      rTimer = setTimeout(function () { layout(); }, 90);
    });

    // 해시(#p=N) 변경 대응
    window.addEventListener('hashchange', function () {
      const p = parseHash();
      if (p && p !== state.page) jumpToPage(p);
    });
  }

  function parseHash() {
    const m = /[#&?]p=(\d+)/.exec(location.hash || '');
    if (!m) return null;
    const n = Number(m[1]);
    return (n >= 1 && n <= TOTAL) ? n : null;
  }

  /* ── 시작 ────────────────────────────────── */
  function init() {
    buildBook();
    buildMobile();
    buildThumbs();
    buildTicks();
    bindEvents();

    const startPage = parseHash() || 1;
    state.page = startPage;
    if (window.innerWidth >= DESKTOP_MIN) state.view = pageToView(startPage);

    layout();

    // 웹폰트/이미지 로드 뒤 미세 조정
    window.addEventListener('load', function () { layout(); });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { layout(); });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
