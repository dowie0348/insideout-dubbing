/* 인사이드 아웃 더빙 스튜디오 — 앱 */
(function () {
  'use strict';

  const D = window.IO_SCRIPT;
  if (!D) {
    document.body.innerHTML = '<div style="padding:48px;font:800 16px system-ui">대본 데이터를 불러오지 못했어요. 새로고침해 주세요.</div>';
    return;
  }

  const CH = D.characters;
  const LINES = D.lines;
  const SCENES = D.scenes;
  const ROLES = D.roles;
  const DURATION = D.meta.duration;
  const TOTAL = LINES.length;
  const GRACE = 1.0;
  const LS_PREFIX = 'io-dub:';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtTime = (t) => {
    t = Math.max(0, t || 0);
    const m = Math.floor(t / 60);
    const s = Math.floor(t % 60);
    return m + ':' + String(s).padStart(2, '0');
  };
  const fmtSec = (t) => (Math.round(t * 10) / 10).toFixed(1);

  const LS = {
    get(k, d) { try { const v = localStorage.getItem(LS_PREFIX + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(LS_PREFIX + k, JSON.stringify(v)); } catch (e) { /* 저장 못 해도 계속 */ } }
  };

  const MY_DEVICE = (function () {
    let id = null;
    try { id = localStorage.getItem(LS_PREFIX + 'device'); } catch (e) { /* noop */ }
    if (!id) {
      id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : ('dev-' + IO.util.uid(10) + Date.now().toString(36));
      try { localStorage.setItem(LS_PREFIX + 'device', id); } catch (e) { /* noop */ }
    }
    return id;
  })();

  const lineById = new Map(LINES.map((l) => [l.id, l]));
  const cardMap = new Map();

  const state = {
    recordings: new Map(),
    wire: new Map(),
    notes: LS.get('notes', {}) || {},
    texts: LS.get('texts', {}) || {},
    role: LS.get('role', 'all') || 'all',
    onlyMine: false,
    follow: LS.get('follow', true) !== false,
    countdown: Number(LS.get('countdown', 3)) === 0 ? 0 : 3,
    subtitleInVideo: LS.get('subtitle', true) !== false,
    userName: LS.get('userName', '') || '',
    groupName: LS.get('groupName', '') || '',
    recording: null,
    preview: false,
    sources: [],
    master: null,
    micStream: null,
    micAnalyser: null,
    micBuf: null,
    listenAudio: null,
    listenBtn: null,
    activeIds: [],
    room: null,
    roomStatus: null,
    rendering: false,
    cancelRender: false,
    countingDown: false
  };
  let countdownToken = 0;

  /* ---------------- DOM ---------------- */
  const el = {};
  function grabDom() {
    const ids = [
      'video', 'videoShell', 'subtitleLayer', 'tapPlay', 'countdown', 'countdownNum', 'camBadge', 'renderOverlay',
      'playBtn', 'playIcon', 'playLabel', 'restartBtn', 'timeRead', 'followToggle', 'previewBtn', 'originalBtn',
      'exportBtn', 'importBtn', 'wavBtn', 'videoBtn', 'subtitleInVideo',
      'recordedCount', 'totalCount', 'summaryFill', 'summaryMembers',
      'groupName', 'userName', 'roomBtn', 'roomBtnLabel', 'helpBtn',
      'roleChips', 'roleSelect', 'onlyMine', 'scriptList', 'lineTotal',
      'recHud', 'hudLine', 'hudMeter', 'hudTime', 'stopRecBtn',
      'roomModal', 'roomStatus', 'roomStatusText', 'roomConnected', 'roomCode', 'copyCodeBtn',
      'roomMembers', 'leaveRoomBtn', 'roomJoin', 'createRoomBtn', 'joinCodeInput', 'joinRoomBtn',
      'roomLog', 'roomExportBtn', 'roomImportBtn',
      'helpModal', 'renderModal', 'renderPhase', 'renderFill', 'renderPct', 'renderEta', 'renderCancelBtn',
      'originalModal', 'originalFrame',
      'toasts', 'importFile', 'roomImportFile', 'openRoomLink'
    ];
    ids.forEach((id) => { el[id] = document.getElementById(id); });
    el.scriptList = $('#scriptList');
  }

  /* ---------------- 초기화 ---------------- */
  function init() {
    grabDom();
    el.groupName.value = state.groupName;
    el.userName.value = state.userName;
    el.followToggle.checked = state.follow;
    el.subtitleInVideo.checked = state.subtitleInVideo;
    el.totalCount.textContent = String(TOTAL);
    el.lineTotal.textContent = String(TOTAL);
    el.timeRead.innerHTML = '0:00 <span>/ ' + fmtTime(DURATION) + '</span>';

    buildChips();
    if (state.role.indexOf('char:') === 0 ? !CH[state.role.slice(5)] : !ROLES.some((r) => r.id === state.role)) {
      state.role = 'all';
    }
    buildScript();
    syncRoleUI();
    applyFilter();
    bindEvents();
    initRoom();
    updateSummary();
    updateCountdownUI();
    syncFrame();

    loadRecordings();

    if (!IO.Store.supported) {
      toast('이 브라우저는 자동 저장을 지원하지 않아요. 내보내기로 꼭 백업해 주세요.', 'warn', 6000);
    }
    if (location.protocol === 'file:') {
      toast('파일로 열면 마이크를 쓸 수 없어요. 배포된 주소로 열어 주세요.', 'warn', 7000);
    }
  }

  async function loadRecordings() {
    try {
      const recs = await IO.Store.all();
      recs.sort((a, b) => a.lineId - b.lineId).forEach((r) => {
        if (!lineById.has(r.lineId)) return;
        state.recordings.set(r.lineId, r);
        updateCard(r.lineId);
      });
      updateSummary();
      if (recs.length) toast('이 기기에 저장된 녹음 ' + recs.length + '개를 불러왔어요.', 'ok');
    } catch (e) {
      console.warn('저장된 녹음을 불러오지 못했어요', e);
      toast('저장된 녹음을 불러오지 못했어요. 새로 녹음해 주세요.', 'warn');
    }
  }

  /* ---------------- 대본 그리기 ---------------- */
  function buildChips() {
    el.roleChips.innerHTML = '';
    ROLES.forEach((role) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'role-chip';
      b.dataset.role = role.id;
      b.style.setProperty('--c', role.color);
      b.innerHTML = '<span class="dot" aria-hidden="true"></span>' + esc(role.label);
      b.addEventListener('click', () => setRole(role.id));
      el.roleChips.appendChild(b);
    });

    const opts = ['<option value="all">배역 하나만 고르기</option>'];
    Object.keys(CH).forEach((key) => {
      const c = CH[key];
      opts.push('<option value="char:' + key + '">' + c.emoji + ' ' + esc(c.name) + '</option>');
    });
    el.roleSelect.innerHTML = opts.join('');
    el.roleSelect.addEventListener('change', () => setRole(el.roleSelect.value));
  }

  function buildScript() {
    const frag = document.createDocumentFragment();
    SCENES.forEach((scene) => {
      const head = document.createElement('div');
      head.className = 'scene-head';
      head.dataset.scene = String(scene.id);
      head.innerHTML = '<span class="scene-no">장면 ' + scene.id + '</span>'
        + '<span class="scene-title">' + esc(scene.title) + '</span>'
        + '<span class="scene-time">' + fmtTime(scene.start) + '–' + fmtTime(scene.end) + '</span>';
      frag.appendChild(head);

      LINES.filter((l) => l.scene === scene.id).forEach((line) => {
        const card = buildCard(line);
        cardMap.set(line.id, card);
        frag.appendChild(card);
      });
    });
    el.scriptList.replaceChildren(frag);
  }

  function buildCard(line) {
    const ch = CH[line.speaker];
    const card = document.createElement('article');
    card.className = 'line-card';
    card.dataset.id = String(line.id);
    card.dataset.speaker = line.speaker;
    card.style.setProperty('--c', ch.color);
    card.style.setProperty('--c-soft', ch.soft);

    const note = state.notes[line.id] != null ? state.notes[line.id] : line.direction;
    const text = state.texts[line.id] != null ? state.texts[line.id] : line.text;
    const editableText = !!line.example;

    card.innerHTML = ''
      + '<div class="card-top">'
      +   '<span class="line-no">' + String(line.id).padStart(2, '0') + '</span>'
      +   '<button class="time-chip" type="button" data-jump="' + line.start + '" title="이 대사로 이동">'
      +     '<span class="play-dot" aria-hidden="true">▶</span>' + fmtSec(line.start) + '–' + fmtSec(line.end)
      +   '</button>'
      +   '<span class="speaker-chip"><span class="emoji" aria-hidden="true">' + ch.emoji + '</span>' + esc(ch.name) + '</span>'
      +   '<span class="mine-tag" hidden>내 배역</span>'
      +   '<span class="rec-live"><span aria-hidden="true">●</span> 녹음 중</span>'
      +   '<button class="rec-btn" type="button" data-act="record" aria-label="' + line.id + '번 대사 녹음">'
      +     '<span class="rec-ico" aria-hidden="true">🎤</span><span class="rec-txt">녹음</span>'
      +   '</button>'
      + '</div>'
      + '<div class="card-body">'
      +   '<div class="dir-row">'
      +     '<span class="dir-label">연출</span>'
      +     '<span class="dir-text" contenteditable="true" spellcheck="false" data-note="' + line.id + '" data-placeholder="눌러서 연출 메모를 적어 보세요" role="textbox" aria-label="연출 메모"></span>'
      +   '</div>'
      +   '<p class="line-text"' + (editableText ? ' contenteditable="true" spellcheck="false" data-text="' + line.id + '" role="textbox" aria-label="효과음 문장"' : '') + '>' + esc(text) + '</p>'
      +   (editableText ? '<p class="example-hint">예시 문장이에요. 눌러서 우리 모둠만의 소리로 바꿔 보세요.</p>' : '')
      + '</div>'
      + '<div class="card-foot">'
      +   '<span class="rec-info" data-info>아직 녹음이 없어요</span>'
      +   '<div class="card-actions" data-actions></div>'
      + '</div>';

    const dir = card.querySelector('.dir-text');
    dir.textContent = note || '';
    dir.addEventListener('input', () => {
      const v = dir.textContent.replace(/\s+/g, ' ').trim();
      if (v) state.notes[line.id] = v; else delete state.notes[line.id];
      LS.set('notes', state.notes);
    });
    dir.addEventListener('blur', () => {
      const v = dir.textContent.replace(/\s+/g, ' ').trim();
      if (dir.textContent !== v) dir.textContent = v;
    });

    const textEl = card.querySelector('.line-text[data-text]');
    if (textEl) {
      textEl.addEventListener('input', () => {
        const v = textEl.textContent.replace(/\s+/g, ' ').trim();
        if (v && v !== line.text) state.texts[line.id] = v; else delete state.texts[line.id];
        LS.set('texts', state.texts);
      });
    }

    return card;
  }

  function updateCard(lineId) {
    const card = cardMap.get(lineId);
    const line = lineById.get(lineId);
    if (!card || !line) return;
    const rec = state.recordings.get(lineId);
    const info = card.querySelector('[data-info]');
    const actions = card.querySelector('[data-actions]');

    if (!rec) {
      card.classList.remove('has-rec');
      info.innerHTML = '<span class="muted">아직 녹음이 없어요</span>';
      actions.innerHTML = '';
      return;
    }
    card.classList.add('has-rec');
    const isMine = rec.deviceId === MY_DEVICE;
    info.innerHTML = '<span class="taken">' + (isMine ? '🎙 내 목소리' : '🎙 ' + esc(rec.recorderName)) + '</span>'
      + '<span class="dur">' + fmtSec(rec.duration) + '초</span>';
    actions.innerHTML = ''
      + '<button class="mini-btn" type="button" data-act="listen" data-id="' + lineId + '">▶ 듣기</button>'
      + '<button class="mini-btn" type="button" data-act="rerecord" data-id="' + lineId + '">🔄 다시</button>'
      + '<button class="mini-btn danger" type="button" data-act="delete" data-id="' + lineId + '" aria-label="' + lineId + '번 대사 녹음 지우기">🗑</button>';
  }

  /* ---------------- 역할 필터 ---------------- */
  function currentRole() {
    if (state.role.indexOf('char:') === 0) {
      const key = state.role.slice(5);
      if (CH[key]) return { id: state.role, label: CH[key].name, members: [key], color: CH[key].color };
    }
    return ROLES.find((r) => r.id === state.role) || ROLES[0];
  }

  function setRole(id) {
    state.role = id;
    LS.set('role', id);
    syncRoleUI();
    applyFilter();
    const role = currentRole();
    if (role.members.length) {
      const first = LINES.find((l) => role.members.indexOf(l.speaker) >= 0);
      if (first) {
        const card = cardMap.get(first.id);
        if (card && !card.classList.contains('hidden-by-filter')) {
          setTimeout(() => scrollToCard(first.id, false), 60);
        }
      }
    }
  }

  function syncRoleUI() {
    $$('.role-chip', el.roleChips).forEach((b) => b.classList.toggle('is-on', b.dataset.role === state.role));
    el.roleSelect.value = state.role.indexOf('char:') === 0 ? state.role : 'all';
    const role = currentRole();
    const canOnly = role.members.length > 0;
    el.onlyMine.disabled = !canOnly;
    if (!canOnly) {
      el.onlyMine.checked = false;
      state.onlyMine = false;
    }
  }

  function applyFilter() {
    const role = currentRole();
    const members = role.members;
    const restrict = members.length > 0;
    const onlyMode = restrict && state.onlyMine;

    LINES.forEach((line) => {
      const card = cardMap.get(line.id);
      if (!card) return;
      const mine = restrict && members.indexOf(line.speaker) >= 0;
      card.classList.toggle('mine', mine);
      card.classList.toggle('dim', restrict && !mine);
      card.classList.toggle('hidden-by-filter', onlyMode && !mine);
      const tag = card.querySelector('.mine-tag');
      if (tag) tag.hidden = !mine;
    });

    SCENES.forEach((scene) => {
      const head = el.scriptList.querySelector('.scene-head[data-scene="' + scene.id + '"]');
      if (!head) return;
      const anyVisible = LINES.some((l) => {
        if (l.scene !== scene.id) return false;
        const card = cardMap.get(l.id);
        return card && !card.classList.contains('hidden-by-filter');
      });
      head.classList.toggle('hidden-by-filter', !anyVisible);
    });
  }

  /* ---------------- 영상 동기화 ---------------- */
  let ticking = false;

  function startTicker() {
    if (ticking) return;
    ticking = true;
    const step = () => {
      if (!ticking) return;
      syncFrame();
      if (!el.video.paused && !el.video.ended) requestAnimationFrame(step);
      else ticking = false;
    };
    requestAnimationFrame(step);
  }

  function syncFrame() {
    if (state.rendering) return;
    const v = el.video;
    const t = v.currentTime || 0;
    const active = LINES.filter((l) => t >= l.start - 0.03 && t < l.end);
    const ids = active.map((l) => l.id);
    const changed = ids.length !== state.activeIds.length || ids.some((v2, i) => v2 !== state.activeIds[i]);

    if (changed) {
      state.activeIds.forEach((id) => {
        const c = cardMap.get(id);
        if (c) c.classList.remove('active');
      });
      ids.forEach((id) => {
        const c = cardMap.get(id);
        if (c) c.classList.add('active');
      });
      state.activeIds = ids;
      renderSubtitle(active);
      if (state.follow && active.length && !state.recording && !state.rendering) {
        scrollToCard(active[active.length - 1].id);
      }
    }
    updateTimeRead(t);
  }

  let lastTimeLabel = '';
  function updateTimeRead(t) {
    const label = fmtTime(t) + ' / ' + fmtTime(DURATION);
    if (label === lastTimeLabel) return;
    lastTimeLabel = label;
    el.timeRead.innerHTML = fmtTime(t) + ' <span>/ ' + fmtTime(DURATION) + '</span>';
  }

  function subtitleItems(active) {
    return active.map((l) => {
      const ch = CH[l.speaker];
      const card = cardMap.get(l.id);
      const textEl = card && card.querySelector('.line-text[data-text]');
      const text = textEl ? (textEl.textContent || '').trim() : (state.texts[l.id] || l.text);
      return { id: l.id, name: ch.name, color: ch.color, emoji: ch.emoji, text };
    });
  }

  function renderSubtitle(active) {
    const items = subtitleItems(active);
    if (!items.length) {
      el.subtitleLayer.classList.remove('show');
      el.subtitleLayer.innerHTML = '';
      return;
    }
    el.subtitleLayer.innerHTML = items.map((it) =>
      '<div class="sub-line" style="--c:' + it.color + '">'
      + '<span class="sub-who">' + it.emoji + ' ' + esc(it.name) + '</span>'
      + '<span class="sub-say">' + esc(it.text) + '</span>'
      + '</div>'
    ).join('');
    el.subtitleLayer.classList.add('show');
  }

  function scrollToCard(id, smooth) {
    const card = cardMap.get(id);
    if (!card || card.classList.contains('hidden-by-filter')) return;
    const list = el.scriptList;
    if (list.scrollHeight <= list.clientHeight + 8) return;
    const top = card.offsetTop - list.clientHeight * 0.3;
    list.scrollTo({ top: Math.max(0, top), behavior: smooth === false ? 'auto' : 'smooth' });
  }

  function updatePlayUI() {
    const v = el.video;
    const playing = !v.paused && !v.ended;
    el.videoShell.classList.toggle('is-playing', playing);
    el.playIcon.textContent = playing ? '❚❚' : '▶';
    el.playLabel.textContent = playing ? '일시정지' : '재생';
    if (playing) startTicker();
    syncFrame();
  }

  /* ---------------- 영상 제어 ---------------- */
  function seekTo(t) {
    const v = el.video;
    const target = clamp(Number(t) || 0, 0, Math.max(0, DURATION - 0.05));
    return new Promise((resolve) => {
      if (Math.abs(v.currentTime - target) < 0.012) { syncFrame(); resolve(); return; }
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        v.removeEventListener('seeked', finish);
        syncFrame();
        resolve();
      };
      v.addEventListener('seeked', finish);
      setTimeout(finish, 900);
      try { v.currentTime = target; } catch (e) { finish(); }
    });
  }

  function togglePlay() {
    const v = el.video;
    if (state.rendering) return;
    if (v.paused || v.ended) {
      if (v.ended) v.currentTime = 0;
      v.play().catch((err) => {
        if (err && err.name === 'AbortError') return; // 다른 동작으로 재생이 끊긴 경우
        toast('영상을 재생할 수 없어요. 화면을 한 번 눌러 주세요.', 'warn');
      });
    } else {
      v.pause();
    }
  }

  function jumpTo(t) {
    if (state.recording) { toast('녹음 중에는 이동할 수 없어요.'); return; }
    if (state.preview) stopPreview();
    el.video.pause();
    seekTo(t).then(() => {
      if (state.follow) scrollToCard(currentLineAt(t));
    });
  }

  function currentLineAt(t) {
    let candidate = null;
    LINES.forEach((l) => {
      if (t >= l.start - 0.03 && t < l.end) candidate = l;
    });
    if (candidate) return candidate.id;
    const next = LINES.find((l) => l.start > t);
    return next ? next.id : LINES[LINES.length - 1].id;
  }

  /* ---------------- 녹음 ---------------- */
  async function ensureMic() {
    if (state.micStream && state.micStream.getAudioTracks().some((t) => t.readyState === 'live')) return state.micStream;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('이 브라우저에서는 마이크를 쓸 수 없어요.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    });
    state.micStream = stream;
    try {
      const ctx = IO.Audio.getCtx();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      src.connect(analyser);
      state.micAnalyser = analyser;
      state.micBuf = new Uint8Array(analyser.fftSize);
    } catch (e) { /* 레벨 표시만 못 할 뿐 */ }
    return stream;
  }

  function micLevel() {
    if (!state.micAnalyser || !state.micBuf) return 0;
    state.micAnalyser.getByteTimeDomainData(state.micBuf);
    let sum = 0;
    const buf = state.micBuf;
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i] - 128) / 128;
      sum += v * v;
    }
    return Math.min(1, Math.sqrt(sum / buf.length) * 4.2);
  }

  async function beginRecord(lineId) {
    if (state.rendering) return;
    if (state.countingDown) { cancelCountdown(); toast('녹음 시작을 취소했어요.'); return; }
    if (state.recording) { toast('이미 녹음 중이에요. 먼저 멈춰 주세요.'); return; }
    const line = lineById.get(lineId);
    if (!line) return;
    const name = (state.userName || '').trim();
    if (!name) {
      el.userName.focus();
      el.userName.classList.add('need');
      setTimeout(() => el.userName.classList.remove('need'), 1800);
      toast('먼저 위쪽 "내 이름"을 적어 주세요!', 'warn');
      return;
    }

    if (state.preview) stopPreview();
    el.video.pause();

    try {
      await ensureMic();
    } catch (e) {
      toast('마이크를 켤 수 없어요. 주소창의 자물쇠/카메라 아이콘에서 마이크를 허용해 주세요.', 'bad', 8000);
      return;
    }

    await IO.Audio.resume();

    const countdown = state.countdown;
    const token = ++countdownToken;
    if (countdown > 0) {
      state.countingDown = true;
      el.countdown.hidden = false;
      for (let i = countdown; i >= 1; i--) {
        if (token !== countdownToken) { el.countdown.hidden = true; state.countingDown = false; return; }
        el.countdownNum.textContent = String(i);
        el.countdownNum.classList.remove('pop');
        void el.countdownNum.offsetWidth;
        el.countdownNum.classList.add('pop');
        IO.Audio.beep(i === 1 ? 880 : 620, 0.09, 0.1);
        await sleep(720);
      }
      if (token !== countdownToken) { el.countdown.hidden = true; state.countingDown = false; return; }
      state.countingDown = false;
      IO.Audio.beep(1040, 0.16, 0.13);
      el.countdown.hidden = true;
    }

    await seekTo(line.start);
    startMediaRecorder(line);
  }

  function cancelCountdown() {
    countdownToken++;
    state.countingDown = false;
    el.countdown.hidden = true;
  }

  function startMediaRecorder(line) {
    const mime = IO.Audio.pickAudioMime();
    let recorder;
    try {
      recorder = new MediaRecorder(state.micStream, mime
        ? { mimeType: mime, audioBitsPerSecond: 128000 }
        : undefined);
    } catch (e) {
      toast('녹음을 시작할 수 없어요: ' + (e.message || '브라우저 오류'), 'bad');
      return;
    }
    const chunks = [];
    const note = {
      lineId: line.id,
      line,
      recorder,
      chunks,
      startedAt: performance.now(),
      playStarted: false,
      cancelled: false,
      stream: state.micStream
    };
    state.recording = note;

    recorder.addEventListener('dataavailable', (e) => {
      if (e.data && e.data.size) chunks.push(e.data);
    });
    recorder.addEventListener('stop', () => finishRecording(note));
    recorder.addEventListener('error', () => {
      toast('녹음 중 문제가 생겼어요. 다시 해 볼까요?', 'bad');
      stopRecording();
    });

    try { recorder.start(200); } catch (e) {
      state.recording = null;
      toast('녹음을 시작할 수 없어요.', 'bad');
      return;
    }
    note.safety = setTimeout(() => {
      if (state.recording === note) stopRecording();
    }, ((line.end - line.start) + GRACE + 3) * 1000);

    markRecordingCard(line.id, true);
    el.camBadge.hidden = false;
    el.recHud.hidden = false;
    el.hudLine.textContent = line.id + '번 대사 · ' + CH[line.speaker].name;
    el.hudTime.textContent = '0.0초';
    el.hudMeter.style.width = '0%';
    document.body.classList.add('is-recording');

    el.video.play().then(() => {
      note.playStarted = true;
      monitorRecording(note);
    }).catch(() => {
      toast('영상이 재생되지 않아 녹음을 멈췄어요.', 'warn');
      stopRecording();
    });
  }

  function monitorRecording(note) {
    const line = note.line;
    const step = () => {
      if (state.recording !== note) return;
      const t = el.video.currentTime;
      if (!note.playStarted) {
        if (!el.video.paused) note.playStarted = true;
      } else if (el.video.paused || el.video.ended) {
        stopRecording();
        return;
      }
      const elapsed = Math.max(0, t - line.start);
      el.hudTime.textContent = fmtSec(elapsed) + '초';
      el.hudMeter.style.width = Math.round(micLevel() * 100) + '%';
      const stopAt = Math.min(line.end + GRACE, DURATION - 0.05);
      if (t >= stopAt || el.video.ended) {
        stopRecording();
        return;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function stopRecording(cancel) {
    const note = state.recording;
    if (!note) return;
    state.recording = null;
    note.cancelled = !!cancel;
    if (note.safety) clearTimeout(note.safety);
    try { note.recorder.stop(); } catch (e) { /* noop */ }
    el.video.pause();
    markRecordingCard(note.lineId, false);
    el.camBadge.hidden = true;
    el.recHud.hidden = true;
    document.body.classList.remove('is-recording');
  }

  function markRecordingCard(lineId, on) {
    const card = cardMap.get(lineId);
    if (!card) return;
    card.classList.toggle('recording', on);
    const btn = card.querySelector('[data-act="record"]');
    if (btn) {
      btn.innerHTML = on
        ? '<span class="rec-ico" aria-hidden="true">⏹</span><span class="rec-txt">멈춤</span>'
        : '<span class="rec-ico" aria-hidden="true">🎤</span><span class="rec-txt">녹음</span>';
      btn.setAttribute('aria-label', on ? lineId + '번 대사 녹음 멈추기' : lineId + '번 대사 녹음');
    }
    const live = card.querySelector('.rec-live');
    if (live) live.style.display = on ? 'inline-flex' : '';
  }

  async function finishRecording(note) {
    const line = note.line;
    const blob = new Blob(note.chunks, { type: note.recorder.mimeType || 'audio/webm' });
    releaseMic(note.stream);
    if (note.cancelled || !blob.size) {
      if (!note.cancelled) toast('녹음이 비어 있어요. 다시 해 볼까요?', 'warn');
      updateCard(line.id);
      return;
    }

    let duration = 0;
    try {
      duration = await IO.Audio.durationOf(blob);
      IO.Audio.forget('probe');
    } catch (e) {
      duration = Math.min(line.end - line.start + GRACE, DURATION - line.start);
    }

    const rec = {
      lineId: line.id,
      recorderName: (state.userName || '').trim().slice(0, 12) || '이름 없음',
      deviceId: MY_DEVICE,
      mime: blob.type || 'audio/webm',
      duration: clamp(duration, 0.2, Math.max(0.4, DURATION - line.start)),
      start: line.start,
      createdAt: Date.now(),
      blob
    };
    await saveRecording(rec);
    toast('✅ ' + line.id + '번 대사 녹음 완료!', 'ok');
  }

  function releaseMic(fromStream) {
    if (fromStream && state.micStream !== fromStream) return;
    if (state.recording && state.recording.stream === state.micStream) return;
    if (state.micStream) {
      try { state.micStream.getTracks().forEach((t) => t.stop()); } catch (e) { /* noop */ }
    }
    state.micStream = null;
    state.micAnalyser = null;
    state.micBuf = null;
  }

  async function saveRecording(rec, opts) {
    const options = opts || {};
    state.recordings.set(rec.lineId, rec);
    state.wire.delete(rec.lineId);
    IO.Audio.forget(rec.lineId);
    try { await IO.Store.put(rec); } catch (e) { console.warn('저장 실패', e); }
    updateCard(rec.lineId);
    updateSummary();
    if (options.broadcast !== false && state.room && state.room.active) {
      wireOf(rec).then((w) => state.room.sendRecording(w)).catch(() => {});
    }
  }

  async function removeRecordingLocal(lineId) {
    if (!state.recordings.has(lineId)) return;
    state.recordings.delete(lineId);
    state.wire.delete(lineId);
    IO.Audio.forget(lineId);
    try { await IO.Store.remove(lineId); } catch (e) { console.warn(e); }
    updateCard(lineId);
    updateSummary();
  }

  function askDelete(lineId) {
    const rec = state.recordings.get(lineId);
    if (!rec) return;
    const who = rec.deviceId === MY_DEVICE ? '내 목소리' : rec.recorderName + ' 님의 목소리';
    if (!window.confirm(lineId + '번 대사 녹음(' + who + ')을 지울까요?\n지우면 되돌릴 수 없어요.')) return;
    removeRecordingLocal(lineId);
    if (state.room && state.room.active) {
      state.room.sendDelete({ lineId, deviceId: rec.deviceId, recorderName: rec.recorderName });
    }
    toast('녹음을 지웠어요.');
  }

  function listen(lineId, btn) {
    const rec = state.recordings.get(lineId);
    if (!rec) return;
    if (state.listenAudio) {
      state.listenAudio.pause();
      if (state.listenBtn) state.listenBtn.classList.remove('is-playing');
      state.listenAudio = null;
      state.listenBtn = null;
    }
    if (state.recording) { toast('녹음 중에는 들을 수 없어요.'); return; }
    if (state.preview) stopPreview();
    el.video.pause();

    const audio = new Audio(URL.createObjectURL(rec.blob));
    state.listenAudio = audio;
    state.listenBtn = btn || null;
    if (btn) btn.classList.add('is-playing');
    const cleanup = () => {
      if (state.listenAudio === audio) {
        state.listenAudio = null;
        state.listenBtn = null;
      }
      if (btn) btn.classList.remove('is-playing');
      URL.revokeObjectURL(audio.src);
    };
    audio.addEventListener('ended', cleanup);
    audio.addEventListener('error', () => { cleanup(); toast('이 녹음을 재생하지 못했어요.', 'warn'); });
    audio.play().catch(() => { cleanup(); toast('소리를 재생할 수 없어요. 화면을 한 번 눌러 주세요.', 'warn'); });
  }

  /* ---------------- 미리보기(전체 더빙) ---------------- */
  function master() {
    if (!state.master) {
      const ctx = IO.Audio.getCtx();
      state.master = ctx.createGain();
      state.master.gain.value = 1;
      state.master.connect(ctx.destination);
    }
    return state.master;
  }

  function stopSources() {
    state.sources.forEach((s) => { try { s.stop(); } catch (e) { /* noop */ } });
    state.sources = [];
  }

  function scheduleFrom(t) {
    stopSources();
    const ctx = IO.Audio.getCtx();
    const base = ctx.currentTime + 0.1;
    state.recordings.forEach((rec) => {
      const buf = IO.Audio.peek(rec.lineId, rec.createdAt);
      if (!buf) return;
      const rel = rec.start - t;
      if (rel + buf.duration <= 0.03) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      gain.gain.value = 0.95;
      src.connect(gain).connect(master());
      try {
        src.start(base + Math.max(0, rel), Math.max(0, -rel));
        state.sources.push(src);
      } catch (e) { /* noop */ }
    });
  }

  async function prepareAudio() {
    const recs = Array.from(state.recordings.values());
    const results = await Promise.allSettled(recs.map((r) => IO.Audio.decode(r)));
    const failed = results.filter((r) => r.status === 'rejected').length;
    if (failed) toast(failed + '개 녹음을 읽지 못했어요. 다시 녹음해 주세요.', 'warn', 5000);
  }

  async function startPreview() {
    if (state.rendering) return;
    if (!state.recordings.size) { toast('먼저 대사를 녹음해 주세요!', 'warn'); return; }
    if (state.recording) { toast('녹음 중에는 미리보기를 할 수 없어요.'); return; }
    el.previewBtn.disabled = true;
    try {
      await IO.Audio.resume();
      await prepareAudio();
      state.preview = true;
      el.previewBtn.classList.add('is-on');
      el.previewBtn.querySelector('.preview-label').textContent = '미리보기 멈추기';
      await seekTo(0);
      await el.video.play().catch((err) => {
        if (err && err.name === 'AbortError') return; // 원본 보기 등으로 재생이 끊긴 경우
        toast('영상을 재생할 수 없어요.', 'warn');
      });
    } finally {
      el.previewBtn.disabled = false;
    }
  }

  function stopPreview() {
    state.preview = false;
    stopSources();
    el.previewBtn.classList.remove('is-on');
    el.previewBtn.querySelector('.preview-label').textContent = '전체 더빙 미리보기';
  }

  /* ---------------- 요약 ---------------- */
  function updateSummary() {
    const n = state.recordings.size;
    el.recordedCount.textContent = String(n);
    el.summaryFill.style.width = (TOTAL ? (n / TOTAL) * 100 : 0) + '%';
    const st = state.roomStatus;
    if (st && st.active) {
      el.summaryMembers.hidden = false;
      el.summaryMembers.innerHTML = st.members.map((m) => '<span class="m-chip">' + (m.isHost ? '👑 ' : '') + esc(m.name) + '</span>').join('');
    } else {
      el.summaryMembers.hidden = true;
      el.summaryMembers.innerHTML = '';
    }
  }

  /* ---------------- 모달 / 토스트 ---------------- */
  const ORIGINAL_EMBED = 'https://www.youtube.com/embed/huySQ4l52a4?start=50&rel=0';

  function openOriginal() {
    if (state.recording) stopRecording();
    if (state.preview) stopPreview();
    el.video.pause();
    if (el.originalFrame) el.originalFrame.src = ORIGINAL_EMBED;
    openModal(el.originalModal);
  }

  let lastFocus = null;
  function openModal(modal) {
    if (!modal) return;
    lastFocus = document.activeElement;
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    const f = modal.querySelector('button, input, select, [tabindex]');
    setTimeout(() => { if (f) f.focus({ preventScroll: true }); }, 40);
  }
  function closeModal(modal) {
    if (!modal) return;
    modal.hidden = true;
    if (modal === el.originalModal && el.originalFrame) el.originalFrame.src = 'about:blank';
    if (!document.querySelector('.modal:not([hidden])')) document.body.style.overflow = '';
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* noop */ } }
  }
  function closeAnyModal() {
    $$('.modal:not([hidden])').forEach(closeModal);
  }

  function toast(message, kind, ms) {
    const box = document.createElement('div');
    box.className = 'toast ' + (kind || '');
    box.textContent = message;
    el.toasts.appendChild(box);
    const life = ms || (kind === 'bad' ? 6000 : 3600);
    setTimeout(() => {
      box.style.transition = 'opacity .3s, transform .3s';
      box.style.opacity = '0';
      box.style.transform = 'translateY(8px)';
      setTimeout(() => box.remove(), 340);
    }, life);
  }

  /* ---------------- 내보내기 / 가져오기 ---------------- */
  async function wireOf(rec) {
    const cached = state.wire.get(rec.lineId);
    if (cached && cached.createdAt === rec.createdAt) return cached;
    const audio = await IO.util.blobToB64(rec.blob);
    const wire = {
      lineId: rec.lineId,
      recorderName: rec.recorderName,
      deviceId: rec.deviceId,
      mime: rec.mime,
      duration: rec.duration,
      start: rec.start,
      createdAt: rec.createdAt,
      audio
    };
    state.wire.set(rec.lineId, wire);
    return wire;
  }

  async function applyIncoming(msg) {
    if (!msg || !msg.lineId || !msg.audio) return false;
    const line = lineById.get(Number(msg.lineId));
    if (!line) return false;
    const local = state.recordings.get(line.id);
    if (local) {
      if (local.deviceId !== msg.deviceId) {
        if (local.deviceId === MY_DEVICE) return false; // 내 목소리는 지키기
        if ((Number(msg.createdAt) || 0) <= (Number(local.createdAt) || 0)) return false;
      }
    }
    let blob;
    try { blob = IO.util.b64ToBlob(msg.audio, msg.mime || 'audio/webm'); } catch (e) { return false; }
    if (!blob.size) return false;
    const rec = {
      lineId: line.id,
      recorderName: String(msg.recorderName || '친구').slice(0, 12),
      deviceId: msg.deviceId || 'unknown',
      mime: msg.mime || blob.type || 'audio/webm',
      duration: clamp(Number(msg.duration) || (line.end - line.start + GRACE), 0.2, Math.max(0.4, DURATION - line.start)),
      start: Number.isFinite(Number(msg.start)) ? Number(msg.start) : line.start,
      createdAt: Number(msg.createdAt) || Date.now(),
      blob
    };
    await saveRecording(rec, { broadcast: false });
    return true;
  }

  function applyIncomingDelete(msg) {
    if (!msg || !msg.lineId) return;
    const local = state.recordings.get(msg.lineId);
    if (!local) return;
    if (msg.deviceId && local.deviceId !== msg.deviceId) return;
    removeRecordingLocal(msg.lineId);
  }

  async function buildProject() {
    const recordings = [];
    for (const rec of state.recordings.values()) recordings.push(await wireOf(rec));
    return {
      format: 'insideout-dubbing-project',
      version: 1,
      app: 'insideout-dubbing',
      exportedAt: new Date().toISOString(),
      groupName: state.groupName,
      userName: state.userName,
      deviceId: MY_DEVICE,
      notes: state.notes,
      texts: state.texts,
      recordings
    };
  }

  async function exportProject() {
    if (!state.recordings.size) { toast('내보낼 녹음이 없어요. 먼저 녹음해 주세요.', 'warn'); return; }
    toast('녹음을 파일로 담고 있어요…');
    try {
      const project = await buildProject();
      const blob = new Blob([JSON.stringify(project)], { type: 'application/json' });
      const name = ((state.groupName || '모둠') + '_' + (state.userName || '내녹음')).replace(/[\\/:*?"<>|\s]+/g, '_');
      IO.util.downloadBlob(blob, '인사이드아웃_더빙_' + name + '.json');
      toast('📤 파일을 저장했어요. 친구에게 보내 주세요.', 'ok', 4500);
    } catch (e) {
      toast('파일을 만들지 못했어요: ' + (e.message || e), 'bad');
    }
  }

  async function importFile(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!data || data.format !== 'insideout-dubbing-project') {
        throw new Error('우리 앱에서 내보낸 파일이 아니에요.');
      }
      let accepted = 0;
      let skipped = 0;
      const list = Array.isArray(data.recordings) ? data.recordings : [];
      for (const item of list) {
        const ok = await applyIncoming(item);
        if (ok) {
          accepted++;
          if (state.room && state.room.active) {
            const rec = state.recordings.get(Number(item.lineId));
            if (rec) wireOf(rec).then((w) => state.room.sendRecording(w)).catch(() => {});
          }
        } else skipped++;
      }
      if (data.notes && typeof data.notes === 'object') {
        Object.keys(data.notes).forEach((k) => {
          if (state.notes[k] == null) state.notes[k] = data.notes[k];
        });
        LS.set('notes', state.notes);
        refreshNotes();
      }
      if (data.texts && typeof data.texts === 'object') {
        Object.keys(data.texts).forEach((k) => {
          if (state.texts[k] == null) state.texts[k] = data.texts[k];
        });
        LS.set('texts', state.texts);
        refreshTexts();
      }
      toast('📥 녹음 ' + accepted + '개를 합쳤어요' + (skipped ? ' (' + skipped + '개는 이미 있어서 건너뜀)' : ''), accepted ? 'ok' : 'warn', 5500);
    } catch (e) {
      toast('파일을 읽지 못했어요: ' + (e.message || e), 'bad', 6000);
    }
  }

  function refreshNotes() {
    LINES.forEach((line) => {
      if (state.notes[line.id] == null) return;
      const card = cardMap.get(line.id);
      const dir = card && card.querySelector('.dir-text');
      if (dir && document.activeElement !== dir) dir.textContent = state.notes[line.id];
    });
  }

  function refreshTexts() {
    LINES.forEach((line) => {
      if (state.texts[line.id] == null || !line.example) return;
      const card = cardMap.get(line.id);
      const t = card && card.querySelector('.line-text[data-text]');
      if (t && document.activeElement !== t) t.textContent = state.texts[line.id];
    });
  }

  /* ---------------- 완성 영상 / 음성 ---------------- */
  let lastRenderPct = -1;
  function updateRenderUI(phase, pct) {
    const p = Math.round(clamp(pct, 0, 1) * 100);
    if (p === lastRenderPct) return;
    lastRenderPct = p;
    el.renderFill.style.width = p + '%';
    el.renderPct.textContent = p + '%';
    if (phase === 'mix') {
      el.renderPhase.textContent = '소리를 섞고 있어요…';
      el.renderEta.textContent = '잠시만요';
    } else {
      el.renderPhase.textContent = '영상을 만들고 있어요…';
      const remain = Math.max(0, DURATION * (1 - clamp((pct - 0.08) / 0.92, 0, 1)));
      el.renderEta.textContent = remain > 1 ? '약 ' + Math.ceil(remain) + '초 남음' : '거의 다 됐어요!';
    }
  }

  async function downloadVideo() {
    if (state.rendering) return;
    if (!state.recordings.size) { toast('먼저 대사를 녹음해 주세요!', 'warn'); return; }
    if (state.recording) { toast('녹음을 먼저 멈춰 주세요.'); return; }
    if (state.preview) stopPreview();
    state.rendering = true;
    state.cancelRender = false;
    lastRenderPct = -1;
    document.body.classList.add('is-rendering');
    el.videoShell.classList.add('is-rendering');
    el.video.style.visibility = 'hidden';
    el.renderOverlay.hidden = false;
    el.renderFill.style.width = '0%';
    el.renderPct.textContent = '0%';
    el.renderPhase.textContent = '소리를 섞고 있어요…';
    el.renderEta.textContent = '잠시만요';
    el.renderCancelBtn.disabled = false;
    openModal(el.renderModal);

    try {
      const result = await IO.Render.renderVideo({
        video: el.video,
        recordings: Array.from(state.recordings.values()),
        duration: DURATION,
        includeSubtitles: el.subtitleInVideo.checked,
        getCaption: (t) => subtitleItems(LINES.filter((l) => t >= l.start - 0.03 && t < l.end)),
        onProgress: (p) => updateRenderUI(p.phase, p.pct),
        canvasHost: el.renderOverlay,
        shouldCancel: () => state.cancelRender
      });
      IO.util.downloadBlob(result.blob, '인사이드아웃_더빙_완성.' + result.ext);
      closeModal(el.renderModal);
      toast('🎉 완성 영상을 저장했어요! (' + result.ext.toUpperCase() + ')', 'ok', 6000);
    } catch (e) {
      if (e && e.canceled) {
        toast('영상 만들기를 중단했어요.');
      } else {
        console.error(e);
        toast('영상을 만들지 못했어요: ' + (e.message || '알 수 없는 오류'), 'bad', 7000);
      }
      closeModal(el.renderModal);
    } finally {
      state.rendering = false;
      document.body.classList.remove('is-rendering');
      el.videoShell.classList.remove('is-rendering');
      el.video.style.visibility = '';
      el.renderOverlay.hidden = true;
      el.video.muted = false;
      syncFrame();
    }
  }

  async function downloadWav() {
    if (!state.recordings.size) { toast('먼저 대사를 녹음해 주세요!', 'warn'); return; }
    if (state.rendering) return;
    toast('소리를 합치고 있어요…');
    try {
      await IO.Audio.resume();
      const buffer = await IO.Render.mix(Array.from(state.recordings.values()), DURATION);
      const blob = IO.Audio.encodeWav(buffer);
      IO.util.downloadBlob(blob, '인사이드아웃_더빙_합친음성.wav');
      toast('🔊 합친 음성을 저장했어요.', 'ok');
    } catch (e) {
      console.error(e);
      toast('소리를 저장하지 못했어요: ' + (e.message || e), 'bad');
    }
  }

  /* ---------------- 모둠 방 ---------------- */
  function initRoom() {
    if (!window.IO || !window.IO.Room) {
      if (el.createRoomBtn) el.createRoomBtn.disabled = true;
      if (el.joinRoomBtn) el.joinRoomBtn.disabled = true;
      el.joinCodeInput.disabled = true;
      updateRoomUI({ active: false, state: 'error', code: null, isHost: false, count: 0, members: [], message: '모둠 방을 쓰려면 인터넷 연결이 필요해요. 아래 파일로 합치기를 이용해 주세요.' });
      logRoom('모둠 방 기능을 불러오지 못했어요. 파일로 합치기를 써 주세요.');
      return;
    }
    state.room = new IO.Room({
      getName: () => (state.userName || '').trim() || '모둠원',
      getRecordings: async () => {
        const out = [];
        for (const rec of state.recordings.values()) out.push(await wireOf(rec));
        return out;
      },
      onRecording: async (msg) => {
        const line = lineById.get(Number(msg.lineId));
        const ok = await applyIncoming(msg);
        if (ok && !msg.bulk) {
          logRoom('🎙 ' + (msg.recorderName || '친구') + ' 님의 ' + (line ? line.id + '번' : '') + ' 대사가 도착했어요');
          toast((msg.recorderName || '친구') + ' 님의 ' + (line ? line.id + '번' : '') + ' 대사가 도착했어요!', 'ok');
        } else if (!ok && !msg.bulk) {
          logRoom('⚠️ ' + (line ? line.id + '번' : '') + ' 대사는 이미 녹음이 있어서 ' + (msg.recorderName || '친구') + ' 님 녹음을 건너뛰었어요');
        }
      },
      onDelete: (msg) => applyIncomingDelete(msg),
      onStatus: (st) => updateRoomUI(st),
      onLog: (text) => logRoom(text)
    });
    updateRoomUI({ active: false, state: 'idle', code: null, isHost: false, count: 0, members: [], message: '아직 연결되지 않았어요' });
  }

  function updateRoomUI(st) {
    state.roomStatus = st;
    const live = !!st.active;
    el.roomBtn.classList.toggle('is-live', live);
    el.roomBtnLabel.textContent = live ? ('방 ' + st.code + ' · ' + st.count + '명') : '모둠 방';
    el.roomStatusText.textContent = st.message || (live ? '모둠 방에 연결됐어요.' : '아직 연결되지 않았어요');
    el.roomStatus.classList.toggle('is-live', live);
    el.roomStatus.classList.toggle('is-error', st.state === 'error');
    el.roomConnected.hidden = !live;
    el.roomJoin.hidden = live;
    if (live) {
      el.roomCode.textContent = String(st.code || '----');
      el.roomMembers.innerHTML = (st.members || []).map((m) =>
        '<li>' + (m.isHost ? '<span class="host-star" aria-hidden="true">👑</span> ' : '') + esc(m.name) + (m.isHost ? ' <span style="font-weight:700;color:#A99DB8">방장</span>' : '') + '</li>'
      ).join('');
    }
    updateSummary();
  }

  function logRoom(text) {
    if (!el.roomLog || !text) return;
    const li = document.createElement('li');
    li.textContent = text;
    el.roomLog.appendChild(li);
    while (el.roomLog.children.length > 8) el.roomLog.removeChild(el.roomLog.firstElementChild);
    el.roomLog.scrollTop = el.roomLog.scrollHeight;
  }

  async function createRoom() {
    if (!state.room) return;
    el.createRoomBtn.disabled = true;
    el.createRoomBtn.textContent = '방을 만드는 중…';
    try {
      const code = await state.room.create();
      logRoom('방을 만들었어요. 코드 ' + code + ' — 친구들에게 알려 주세요!');
      toast('모둠 방이 열렸어요! 코드 ' + code, 'ok', 6000);
    } catch (e) {
      logRoom('방 만들기 실패: ' + (e.type || e.message || e));
      toast('방을 만들지 못했어요. 인터넷을 확인하거나 파일로 합쳐 주세요.', 'bad', 6000);
    } finally {
      el.createRoomBtn.disabled = false;
      el.createRoomBtn.textContent = '모둠 방 만들기';
    }
  }

  async function joinRoom() {
    if (!state.room) return;
    const code = (el.joinCodeInput.value || '').replace(/\D/g, '');
    if (code.length !== 4) { toast('4자리 방 코드를 입력해 주세요.', 'warn'); el.joinCodeInput.focus(); return; }
    el.joinRoomBtn.disabled = true;
    el.joinRoomBtn.textContent = '들어가는 중…';
    try {
      await state.room.join(code);
      logRoom('방 ' + code + '에 들어왔어요.');
      toast('모둠 방 ' + code + '에 들어왔어요!', 'ok');
    } catch (e) {
      logRoom('들어가기 실패: ' + (e.type || e.message || e));
      toast('방에 들어가지 못했어요. 코드를 확인해 주세요.', 'bad', 6000);
    } finally {
      el.joinRoomBtn.disabled = false;
      el.joinRoomBtn.textContent = '들어가기';
    }
  }

  async function leaveRoom() {
    if (!state.room) return;
    await state.room.leave();
    logRoom('방에서 나왔어요.');
  }

  /* ---------------- 이벤트 ---------------- */
  function bindEvents() {
    el.groupName.addEventListener('input', () => {
      state.groupName = el.groupName.value.trim().slice(0, 12);
      LS.set('groupName', state.groupName);
    });
    el.userName.addEventListener('input', () => {
      state.userName = el.userName.value.trim().slice(0, 12);
      LS.set('userName', state.userName);
    });

    el.video.addEventListener('play', () => {
      updatePlayUI();
      if (state.preview) scheduleFrom(el.video.currentTime);
    });
    el.video.addEventListener('pause', () => {
      updatePlayUI();
      if (state.preview) stopSources();
    });
    el.video.addEventListener('ended', () => {
      updatePlayUI();
      if (state.preview) {
        stopPreview();
      }
    });
    el.video.addEventListener('seeked', () => {
      syncFrame();
      if (state.preview && !el.video.paused) scheduleFrom(el.video.currentTime);
    });
    el.video.addEventListener('timeupdate', () => { if (el.video.paused) syncFrame(); });
    el.video.addEventListener('loadedmetadata', () => { updateTimeRead(el.video.currentTime); });
    el.video.addEventListener('error', () => {
      toast('영상을 불러오지 못했어요. 새로고침해 주세요.', 'bad', 7000);
    });

    el.playBtn.addEventListener('click', togglePlay);
    el.tapPlay.addEventListener('click', () => { el.video.play().catch(() => {}); });
    el.restartBtn.addEventListener('click', () => {
      if (state.preview) { stopPreview(); }
      el.video.pause();
      seekTo(0);
    });
    el.followToggle.addEventListener('change', () => {
      state.follow = el.followToggle.checked;
      LS.set('follow', state.follow);
    });
    el.onlyMine.addEventListener('change', () => {
      state.onlyMine = el.onlyMine.checked;
      applyFilter();
    });
    el.subtitleInVideo.addEventListener('change', () => {
      state.subtitleInVideo = el.subtitleInVideo.checked;
      LS.set('subtitle', state.subtitleInVideo);
    });

    el.previewBtn.addEventListener('click', () => {
      if (state.preview) {
        stopPreview();
        el.video.pause();
      } else {
        startPreview();
      }
    });

    $$('.seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        state.countdown = Number(b.dataset.countdown) === 0 ? 0 : 3;
        LS.set('countdown', state.countdown);
        updateCountdownUI();
      });
    });

    el.exportBtn.addEventListener('click', exportProject);
    el.importBtn.addEventListener('click', () => el.importFile.click());
    el.importFile.addEventListener('change', () => {
      const f = el.importFile.files && el.importFile.files[0];
      el.importFile.value = '';
      importFile(f);
    });
    el.wavBtn.addEventListener('click', downloadWav);
    el.videoBtn.addEventListener('click', downloadVideo);
    el.renderCancelBtn.addEventListener('click', () => {
      state.cancelRender = true;
      el.renderCancelBtn.disabled = true;
      el.renderPhase.textContent = '멈추고 있어요…';
    });

    el.scriptList.addEventListener('click', (e) => {
      const jump = e.target.closest('[data-jump]');
      if (jump) { jumpTo(Number(jump.dataset.jump)); return; }
      const act = e.target.closest('[data-act]');
      if (!act) return;
      const card = act.closest('.line-card');
      const id = Number(act.dataset.id || (card && card.dataset.id));
      const action = act.dataset.act;
      if (action === 'record' || action === 'rerecord') {
        if (state.recording) stopRecording();
        else beginRecord(id);
      } else if (action === 'listen') {
        listen(id, act);
      } else if (action === 'delete') {
        askDelete(id);
      }
    });

    el.stopRecBtn.addEventListener('click', () => {
      if (state.countingDown) cancelCountdown();
      else stopRecording();
    });

    el.helpBtn.addEventListener('click', () => openModal(el.helpModal));
    el.originalBtn.addEventListener('click', openOriginal);
    el.roomBtn.addEventListener('click', () => openModal(el.roomModal));
    el.openRoomLink.addEventListener('click', () => openModal(el.roomModal));

    $$('[data-close]').forEach((b) => {
      b.addEventListener('click', () => {
        const modal = document.getElementById(b.dataset.close);
        if (state.rendering && modal === el.renderModal) return;
        closeModal(modal);
      });
    });

    el.createRoomBtn.addEventListener('click', createRoom);
    el.joinRoomBtn.addEventListener('click', joinRoom);
    el.leaveRoomBtn.addEventListener('click', leaveRoom);
    el.joinCodeInput.addEventListener('input', () => {
      el.joinCodeInput.value = el.joinCodeInput.value.replace(/\D/g, '').slice(0, 4);
    });
    el.joinCodeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); joinRoom(); }
    });
    el.copyCodeBtn.addEventListener('click', async () => {
      const code = el.roomCode.textContent;
      try {
        await navigator.clipboard.writeText(code);
        toast('방 코드 ' + code + '를 복사했어요.', 'ok');
      } catch (e) {
        toast('방 코드: ' + code + ' (길게 눌러 복사하세요)');
      }
    });
    el.roomExportBtn.addEventListener('click', exportProject);
    el.roomImportBtn.addEventListener('click', () => el.roomImportFile.click());
    el.roomImportFile.addEventListener('change', () => {
      const f = el.roomImportFile.files && el.roomImportFile.files[0];
      el.roomImportFile.value = '';
      importFile(f);
    });

    document.addEventListener('keydown', onKeydown);

    // 오디오 잠금 풀기
    const unlock = () => { IO.Audio.resume(); document.removeEventListener('pointerdown', unlock); };
    document.addEventListener('pointerdown', unlock, { once: true });

    // 탭을 닫을 때 미리보기 정리
    window.addEventListener('pagehide', () => { stopSources(); });
  }

  function onKeydown(e) {
    const tag = (e.target && e.target.tagName) || '';
    const editing = /INPUT|TEXTAREA|SELECT/.test(tag) || (e.target && e.target.isContentEditable);
    const modalOpen = document.querySelector('.modal:not([hidden])');

    if (e.key === 'Escape') {
      if (modalOpen && !(state.rendering && modalOpen === el.renderModal)) {
        closeModal(modalOpen);
        e.preventDefault();
      }
      return;
    }
    if (editing) return;
    if (modalOpen) return;

    if (e.code === 'Space') {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (state.recording) return;
      el.video.pause();
      seekTo(el.video.currentTime - 2);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (state.recording) return;
      el.video.pause();
      seekTo(el.video.currentTime + 2);
    } else if (e.key === 'r' || e.key === 'R') {
      if (state.recording) { stopRecording(); return; }
      const id = currentLineAt(el.video.currentTime);
      e.preventDefault();
      beginRecord(id);
    }
  }

  function updateCountdownUI() {
    $$('.seg-btn').forEach((b) => {
      b.classList.toggle('is-on', Number(b.dataset.countdown) === state.countdown);
    });
  }

  /* 시작 */
  init();
})();
