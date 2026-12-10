/* 모둠 방 — Firebase Realtime Database HTTPS(REST)로 녹음을 주고받아요.
   WebRTC(P2P)·UDP를 쓰지 않고 443 포트 https 통신만 하므로 학교 와이파이에서도 동작해요.
   - 방 정보: insideoutRooms/{4자리 코드}
   - 1.5초마다 작은 값을 폴링해 새 녹음/삭제만 내려받아요. */
(function () {
  'use strict';

  const DB = 'https://healing-263grade1-default-rtdb.firebaseio.com/insideoutRooms';
  const POLL_MS = 1500;      // 새 소식 확인 주기
  const BEAT_MS = 5000;      // 내가 방에 있다는 표시 주기
  const STALE_MS = 15000;    // 이만큼 조용하면 나간 사람으로 봐요
  const NET_TIMEOUT = 20000; // 한 번 요청이 이보다 오래 걸리면 실패로 봐요
  const KEEP_ROOM_MS = 14 * 24 * 60 * 60 * 1000; // 14일 지난 방은 정리

  function randomCode() {
    return String(1000 + Math.floor(Math.random() * 9000));
  }

  function newClientId() {
    return IO.util.uid(8) + '-' + Date.now().toString(36);
  }

  async function once(path, init) {
    const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) { /* noop */ } }, NET_TIMEOUT) : 0;
    try {
      const res = await fetch(DB + path, Object.assign(
        { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined },
        init || {}
      ));
      if (!res.ok) {
        const err = new Error('HTTP ' + res.status);
        err.status = res.status;
        throw err;
      }
      const text = await res.text();
      if (!text) return null;
      try { return JSON.parse(text); } catch (e) { return null; }
    } finally {
      clearTimeout(timer);
    }
  }

  async function request(path, init, opts) {
    const tries = 1 + ((opts && opts.retry) || 0);
    let last = null;
    for (let i = 0; i < tries; i++) {
      try {
        return await once(path, init);
      } catch (e) {
        last = e;
        if (e && e.status && e.status < 500) throw e; // 4xx는 다시 해도 같아요
        if (i < tries - 1) await IO.util.sleep(500);
      }
    }
    throw last;
  }

  const getNode = (path) => request(path);
  const putNode = (path, body, opts) => request(path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }, opts);
  const deleteNode = (path) => request(path, { method: 'DELETE' });

  class Room {
    constructor(opts) {
      this.opts = opts || {};
      this.active = false;
      this.code = null;
      this.isHost = false;
      this.stateName = 'idle';
      this.clientId = newClientId();
      this.hostId = null;

      this.roster = [];             // [{ name, isHost }]
      this.memberNames = new Map();  // clientId -> 이름 (입·퇴장 로그용)
      this.remote = new Map();       // lineId(문자열) -> 이미 반영한 녹음 createdAt
      this.deleted = new Map();      // lineId(문자열) -> 이미 반영한 삭제 ts
      this.lastRev = 0;
      this.pollTimer = 0;
      this.beatTimer = 0;
      this.failures = 0;
      this.pending = new Map();   // 올리지 못한 녹음 (lineId -> wire)
      this.flushing = false;
      this.needsSync = false;     // 방 목록을 다시 받아야 해요

      // 다른 탭에 있다가 돌아오면 바로 확인해요 (백그라운드 탭은 타이머가 느려져요)
      this.onVisible = () => {
        if (!this.active) return;
        if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
        this.beat();
        this.pull();
      };
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisible);
    }

    log(text) { if (this.opts.onLog) this.opts.onLog(text); }

    hostName() {
      return (this.opts.getName ? this.opts.getName() : '') || '방장';
    }

    snapshot(message) {
      const members = this.roster;
      return {
        active: this.active,
        code: this.code,
        isHost: this.isHost,
        state: this.stateName,
        message: message || '',
        members: members.slice(),
        count: Math.max(members.length, this.active ? 1 : 0)
      };
    }

    status(stateName, message) {
      if (stateName) this.stateName = stateName;
      if (this.opts.onStatus) this.opts.onStatus(this.snapshot(message));
    }

    /* ---------- 방 만들기 ---------- */
    async create() {
      await this.leave(true);
      this.clientId = newClientId();
      this.status('connecting', '모둠 방을 만드는 중…');
      let lastError = null;

      for (let attempt = 0; attempt < 4; attempt++) {
        const code = randomCode();
        try {
          const taken = await getNode('/' + code + '/meta.json');
          if (taken) continue; // 같은 코드의 방이 이미 있어요 → 새 코드로
          this.code = code;
          this.isHost = true;
          this.hostId = this.clientId;
          await putNode('/' + code + '/meta.json', {
            createdAt: Date.now(),
            hostId: this.clientId,
            hostName: this.hostName()
          });
          await this.beat();
          this.active = true;
          this.rememberRoom(code);
          this.startLoop();
          this.status('connected', '방 코드 ' + code + ' · 친구를 기다리는 중');
          this.sweepOldRooms(code);
          return code;
        } catch (e) {
          lastError = e;
          this.code = null;
          this.isHost = false;
          this.hostId = null;
        }
      }
      this.stateName = 'error';
      throw new Error('방을 만들지 못했어요. 인터넷 연결을 확인해 주세요.'
        + (lastError ? ' (' + (lastError.message || lastError) + ')' : ''));
    }

    /* ---------- 방 들어가기 ---------- */
    async join(code) {
      await this.leave(true);
      this.clientId = newClientId();
      this.status('connecting', '방 ' + code + '에 들어가는 중…');

      let meta = null;
      let netError = null;
      for (let attempt = 0; attempt < 2 && !meta; attempt++) {
        try {
          meta = await getNode('/' + code + '/meta.json');
        } catch (e) {
          netError = e;
          if (attempt === 0) await IO.util.sleep(600);
        }
      }
      if (!meta || !meta.createdAt) {
        this.stateName = 'error';
        if (netError && !netError.status) {
          throw new Error('인터넷 연결을 확인해 주세요. 방 정보를 받지 못했어요.');
        }
        throw new Error('방을 찾지 못했어요. 코드를 확인해 주세요.');
      }

      this.code = code;
      this.isHost = false;
      this.hostId = meta.hostId || null;
      this.active = true;

      try {
        await this.beat();
      } catch (e) { /* 첫 표시는 다음 박자에 */ }

      this.startLoop();

      try {
        await this.syncRoom(true);
      } catch (e) {
        this.needsSync = true;
        this.log('방에 있던 녹음을 받지 못했어요. 잠시 뒤 다시 시도할게요.');
      }

      this.status('connected', '방 ' + code + '에 들어왔어요');
      this.pushLocalRecordings();
      return code;
    }

    /* ---------- 내가 방에 있다는 표시 ---------- */
    async beat() {
      if (!this.active || !this.code) return;
      try {
        await putNode('/' + this.code + '/members/' + this.clientId + '.json', {
          name: this.hostName(),
          isHost: !!this.isHost,
          ts: Date.now()
        });
      } catch (e) { /* 다음 박자에 다시 */ }
    }

    /* ---------- 확인 주기 ---------- */
    startLoop() {
      this.stopLoop();
      const tick = async () => {
        if (!this.active) return;
        await this.pull();
        if (!this.active) return;
        this.pollTimer = setTimeout(tick, POLL_MS);
      };
      this.beatTimer = setInterval(() => { this.beat(); }, BEAT_MS);
      this.pollTimer = setTimeout(tick, 400);
    }

    stopLoop() {
      if (this.pollTimer) clearTimeout(this.pollTimer);
      if (this.beatTimer) clearInterval(this.beatTimer);
      this.pollTimer = 0;
      this.beatTimer = 0;
    }

    async pull() {
      if (!this.active || !this.code) return;
      const code = this.code;
      try {
        const [rev, members] = await Promise.all([
          getNode('/' + code + '/rev.json'),
          getNode('/' + code + '/members.json')
        ]);
        if (!this.active || this.code !== code) return;
        this.failures = 0;
        if (this.stateName === 'error') this.status('connected', '다시 연결됐어요');

        const revN = rev && rev.n ? Number(rev.n) : 0;
        if (revN !== this.lastRev || this.needsSync) {
          this.lastRev = revN;
          this.needsSync = false;
          await this.syncRoom(false);
        }
        this.applyMembers(members || {});
        if (this.pending.size) this.flushPending();
      } catch (e) {
        this.failures += 1;
        if (this.failures === 3 && this.active) {
          this.status('error', '방 연결이 잠시 끊겼어요. 다시 연결하는 중…');
        }
      }
    }

    applyMembers(members) {
      const now = Date.now();
      const rows = [];
      Object.keys(members || {}).forEach((id) => {
        const m = members[id];
        if (!m || !m.ts) return;
        if (now - Number(m.ts) > STALE_MS) return;
        rows.push({ id, name: String(m.name || '친구').slice(0, 12), isHost: !!m.isHost });
      });
      rows.sort((a, b) => (b.isHost ? 1 : 0) - (a.isHost ? 1 : 0));

      const nextNames = new Map();
      rows.forEach((r) => nextNames.set(r.id, r.name));

      // 들어온 사람 / 나간 사람 알림
      nextNames.forEach((name, id) => {
        if (id !== this.clientId && !this.memberNames.has(id)) this.log(name + ' 님이 들어왔어요');
      });
      this.memberNames.forEach((name, id) => {
        if (!nextNames.has(id)) this.log(name + ' 님이 나갔어요');
      });

      const same = rows.length === this.roster.length
        && rows.every((r, i) => this.roster[i].name === r.name && !!this.roster[i].isHost === r.isHost);

      this.memberNames = nextNames;
      this.roster = rows.map((r) => ({ name: r.name, isHost: r.isHost }));
      if (!same) this.status('connected');
    }

    /* ---------- 방 안의 녹음/삭제 받아오기 ---------- */
    async syncRoom(initial) {
      if (!this.code) return false;
      const code = this.code;
      let recs = null;
      let dels = null;
      try {
        const out = await Promise.all([
          getNode('/' + code + '/recordings.json'),
          getNode('/' + code + '/deletes.json')
        ]);
        recs = out[0];
        dels = out[1];
      } catch (e) {
        this.needsSync = true; // 다음 확인 때 다시
        return false;
      }
      if (!this.active || this.code !== code) return false;

      Object.keys(dels || {}).forEach((key) => {
        const d = dels[key];
        if (!d || !d.ts) return;
        const ts = Number(d.ts);
        if ((this.deleted.get(key) || 0) >= ts) return;
        this.deleted.set(key, ts);
        const applied = this.remote.get(key) || 0;
        if (applied && applied < ts) {
          this.remote.delete(key);
          if (this.opts.onDelete) this.opts.onDelete({ lineId: Number(key), deviceId: d.deviceId });
        }
      });

      const keys = Object.keys(recs || {});
      for (const key of keys) {
        if (!this.active || this.code !== code) return;
        const m = recs[key];
        if (!m || !m.createdAt) continue;
        const createdAt = Number(m.createdAt);
        if ((this.deleted.get(key) || 0) >= createdAt) continue;
        if ((this.remote.get(key) || 0) >= createdAt) continue;

        let audio = null;
        try {
          audio = await getNode('/' + code + '/audio/' + key + '.json');
        } catch (e) {
          this.needsSync = true;
          continue; // 조금 있다가 다시
        }
        if (!audio || !audio.audio) continue;

        this.remote.set(key, createdAt);
        if (this.opts.onRecording) {
          try {
            await this.opts.onRecording({
              t: 'rec',
              lineId: Number(key),
              recorderName: m.recorderName || '친구',
              deviceId: m.deviceId || 'unknown',
              mime: m.mime || 'audio/webm',
              duration: Number(m.duration) || 0,
              start: Number(m.start) || 0,
              createdAt,
              audio: audio.audio,
              bulk: !!initial
            });
          } catch (e) { /* 한 건 실패해도 나머지는 계속 */ }
        }
      }
    }

    /* ---------- 녹음 올리기 ---------- */
    async upload(wire) {
      if (!this.active || !this.code || !wire || !wire.lineId) return false;
      const code = this.code;
      const key = String(wire.lineId);
      const createdAt = Number(wire.createdAt) || Date.now();
      const shown = this.pending.has(key);
      try {
        const existing = await getNode('/' + code + '/recordings/' + key + '.json');
        if (!this.active || this.code !== code) return false;
        if (existing && existing.deviceId !== wire.deviceId && Number(existing.createdAt) >= createdAt) {
          this.remote.set(key, Number(existing.createdAt));
          this.pending.delete(key);
          return true; // 방에 이미 더 새 녹음이 있어요
        }
        const audio = wire.audio;
        if (!audio) return false;
        await putNode('/' + code + '/audio/' + key + '.json', {
          audio,
          deviceId: wire.deviceId || this.clientId,
          createdAt
        }, { retry: 1 });
        await putNode('/' + code + '/recordings/' + key + '.json', {
          lineId: Number(wire.lineId),
          recorderName: String(wire.recorderName || '친구').slice(0, 12),
          deviceId: wire.deviceId || this.clientId,
          mime: wire.mime || 'audio/webm',
          duration: Number(wire.duration) || 0,
          start: Number(wire.start) || 0,
          createdAt,
          ts: Date.now()
        }, { retry: 1 });
        this.remote.set(key, createdAt);
        this.pending.delete(key);
        await this.bumpRev();
        return true;
      } catch (e) {
        if (this.active) this.pending.set(key, wire);
        if (!shown) this.log('녹음을 방에 올리지 못했어요. 연결되면 다시 보낼게요.');
        return false;
      }
    }

    async flushPending() {
      if (this.flushing || !this.active || !this.pending.size) return;
      this.flushing = true;
      try {
        const entry = this.pending.entries().next();
        if (!entry.done) await this.upload(entry.value[1]);
      } finally {
        this.flushing = false;
      }
    }

    send(msg) {
      if (!msg || !this.active) return;
      if (msg.t === 'rec') this.upload(msg);
      else if (msg.t === 'del') this.sendDelete(msg);
    }

    sendRecording(wire) {
      if (!this.active || !wire) return;
      this.upload(wire);
    }

    async sendDelete(payload) {
      if (!this.active || !this.code || !payload || !payload.lineId) return;
      const code = this.code;
      const key = String(payload.lineId);
      const ts = Date.now();
      try {
        await putNode('/' + code + '/deletes/' + key + '.json', {
          deviceId: payload.deviceId || '',
          recorderName: payload.recorderName || '',
          ts
        });
        this.deleted.set(key, ts);
        this.remote.delete(key);
        try { await deleteNode('/' + code + '/recordings/' + key + '.json'); } catch (e) { /* noop */ }
        try { await deleteNode('/' + code + '/audio/' + key + '.json'); } catch (e) { /* noop */ }
        await this.bumpRev();
      } catch (e) {
        this.log('녹음 삭제를 방에 알리지 못했어요.');
      }
    }

    async bumpRev() {
      if (!this.active || !this.code) return;
      const n = Math.max(Date.now(), (this.lastRev || 0) + 1);
      this.lastRev = n;
      try {
        await putNode('/' + this.code + '/rev.json', { n, by: this.clientId });
      } catch (e) { /* 다음 확인 때 다시 */ }
    }

    async pushLocalRecordings() {
      if (!this.active) return;
      let list = [];
      try {
        list = await (this.opts.getRecordings ? this.opts.getRecordings() : []);
      } catch (e) { return; }
      for (const rec of list) {
        if (!this.active) return;
        await this.upload(rec);
        await IO.util.sleep(120);
      }
    }

    /* ---------- 14일 지난 방 정리 (저장 공간 보호) ---------- */
    async sweepOldRooms(keepCode) {
      try {
        const index = await getNode('/_index.json');
        if (!index) return;
        const now = Date.now();
        const olds = Object.keys(index).filter((code) => {
          if (code === keepCode) return false;
          const t = Number(index[code]);
          return t && now - t > KEEP_ROOM_MS;
        }).slice(0, 5);
        for (const code of olds) {
          try {
            const meta = await getNode('/' + code + '/meta.json');
            if (meta && meta.createdAt && now - Number(meta.createdAt) < KEEP_ROOM_MS) {
              await putNode('/_index/' + code + '.json', Number(meta.createdAt));
              continue;
            }
            await deleteNode('/' + code + '.json');
            await deleteNode('/_index/' + code + '.json');
          } catch (e) { /* 하나 실패해도 나머지 계속 */ }
        }
      } catch (e) { /* 정리는 못 해도 괜찮아요 */ }
    }

    async rememberRoom(code) {
      try { await putNode('/_index/' + code + '.json', Date.now()); } catch (e) { /* noop */ }
    }

    /* ---------- 나가기 ---------- */
    async leave(silent) {
      const wasActive = this.active;
      const code = this.code;
      const id = this.clientId;

      this.active = false;
      this.stopLoop();

      if (wasActive && code) {
        try { await deleteNode('/' + code + '/members/' + id + '.json'); } catch (e) { /* noop */ }
      }

      this.code = null;
      this.isHost = false;
      this.hostId = null;
      this.stateName = 'idle';
      this.roster = [];
      this.memberNames = new Map();
      this.remote.clear();
      this.deleted.clear();
      this.pending.clear();
      this.needsSync = false;
      this.lastRev = 0;
      this.failures = 0;

      if (!silent) {
        this.status('idle', wasActive ? '방에서 나왔어요' : '아직 연결되지 않았어요');
      }
    }
  }

  window.IO = window.IO || {};
  window.IO.Room = Room;
})();
