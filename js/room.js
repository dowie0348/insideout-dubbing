/* 모둠 방 — PeerJS(WebRTC) 별 모양 연결로 녹음을 주고받아요 */
(function () {
  'use strict';

  const HOST_PREFIX = 'insideout-dub-';
  const CONNECT_TIMEOUT = 16000;

  function randomCode() {
    return String(1000 + Math.floor(Math.random() * 9000));
  }

  class Room {
    constructor(opts) {
      this.opts = opts || {};
      this.peer = null;
      this.code = null;
      this.isHost = false;
      this.active = false;
      this.stateName = 'idle';
      this.hostConn = null;
      this.conns = new Map();      // peerId -> DataConnection (host: members, member: 'host')
      this.memberNames = new Map(); // peerId -> 이름 (host)
      this.roster = [];             // member가 받은 명단
      this.seen = new Set();
    }

    mid() {
      return IO.util.uid(8) + '-' + Date.now().toString(36);
    }

    log(text) { if (this.opts.onLog) this.opts.onLog(text); }

    snapshot(message) {
      const members = this.isHost ? this.hostRoster() : this.roster;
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

    hostName() {
      return (this.opts.getName ? this.opts.getName() : '') || '방장';
    }

    hostRoster() {
      const list = [{ name: this.hostName(), isHost: true }];
      for (const name of this.memberNames.values()) list.push({ name, isHost: false });
      return list;
    }

    isDuplicate(data) {
      if (!data || !data.mid) return false;
      if (this.seen.has(data.mid)) return true;
      this.seen.add(data.mid);
      if (this.seen.size > 800) {
        const first = this.seen.values().next().value;
        this.seen.delete(first);
      }
      return false;
    }

    /* ---------- 방 만들기 ---------- */
    async create() {
      await this.leave(true);
      if (!window.Peer) throw new Error('PeerJS를 불러오지 못했어요.');
      let lastError = null;
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          return await this.openHost(randomCode());
        } catch (e) {
          lastError = e;
          if (e && (e.type === 'unavailable-id')) continue; // 코드가 겹치면 새 코드로
          throw e;
        }
      }
      throw lastError || new Error('방을 만들지 못했어요.');
    }

    openHost(code) {
      this.status('connecting', '모둠 방을 만드는 중…');
      return new Promise((resolve, reject) => {
        let settled = false;
        let peer;
        try {
          peer = new Peer(HOST_PREFIX + code, { debug: 0 });
        } catch (e) {
          reject(e);
          return;
        }
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          try { peer.destroy(); } catch (e) { /* noop */ }
          reject(new Error('방 만들기가 시간 초과됐어요. 인터넷 연결을 확인해 주세요.'));
        }, CONNECT_TIMEOUT);

        peer.on('open', () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          this.peer = peer;
          this.code = code;
          this.isHost = true;
          this.active = true;
          this.bindHost();
          this.status('connected', '방 코드 ' + code + ' · 친구를 기다리는 중');
          resolve(code);
        });

        peer.on('error', (err) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            try { peer.destroy(); } catch (e) { /* noop */ }
            reject(err);
            return;
          }
          this.handlePeerError(err);
        });

        peer.on('disconnected', () => {
          if (!this.active) return;
          this.status('error', '인터넷 연결이 잠시 끊겼어요. 다시 연결을 시도할게요…');
          try { peer.reconnect(); } catch (e) { /* noop */ }
        });
      });
    }

    bindHost() {
      this.peer.on('connection', (conn) => {
        conn.on('open', () => {
          this.conns.set(conn.peer, conn);
          this.log('친구 기기와 연결됐어요. 이름을 기다리는 중…');
        });
        conn.on('data', (data) => this.onHostData(conn, data));
        conn.on('close', () => {
          const name = this.memberNames.get(conn.peer);
          this.conns.delete(conn.peer);
          this.memberNames.delete(conn.peer);
          if (name) this.log(name + ' 님이 나갔어요');
          this.broadcastRoster();
          this.status('connected', name ? name + ' 님이 나갔어요' : undefined);
        });
        conn.on('error', (err) => {
          this.log('연결 오류: ' + ((err && (err.type || err.message)) || '알 수 없음'));
        });
      });
    }

    onHostData(conn, data) {
      if (!data || typeof data !== 'object') return;

      if (data.t === 'hello') {
        const name = String(data.name || '친구').slice(0, 12);
        this.memberNames.set(conn.peer, name);
        this.log(name + ' 님이 들어왔어요');
        this.broadcastRoster();
        this.status('connected');
        this.sendStateTo(conn);
        return;
      }

      if (this.isDuplicate(data)) return;

      if (data.t === 'rec') {
        if (this.opts.onRecording) this.opts.onRecording(data);
        this.relay(data, conn.peer);
      } else if (data.t === 'del') {
        if (this.opts.onDelete) this.opts.onDelete(data);
        this.relay(data, conn.peer);
      } else if (data.t === 'bye') {
        const name = this.memberNames.get(conn.peer);
        if (name) this.log(name + ' 님이 나갔어요');
      }
    }

    async sendStateTo(conn) {
      try {
        const list = await (this.opts.getRecordings ? this.opts.getRecordings() : []);
        for (const rec of list) {
          if (!this.conns.has(conn.peer)) return;
          if (!conn.open) return;
          try { conn.send(Object.assign({ t: 'rec', mid: this.mid(), bulk: true }, rec)); } catch (e) { /* noop */ }
          await IO.util.sleep(40);
        }
      } catch (e) {
        this.log('녹음을 보내지 못했어요.');
      }
    }

    broadcastRoster() {
      const members = this.hostRoster();
      this.conns.forEach((conn) => {
        if (conn.open) {
          try { conn.send({ t: 'roster', members, mid: this.mid() }); } catch (e) { /* noop */ }
        }
      });
    }

    /* ---------- 방 들어가기 ---------- */
    async join(code) {
      await this.leave(true);
      if (!window.Peer) throw new Error('PeerJS를 불러오지 못했어요.');
      this.status('connecting', '방 ' + code + '에 들어가는 중…');
      return new Promise((resolve, reject) => {
        let settled = false;
        let peer;
        const guestId = HOST_PREFIX + 'g-' + Date.now().toString(36).slice(-4) + IO.util.uid(4);
        try {
          peer = new Peer(guestId, { debug: 0 });
        } catch (e) {
          reject(e);
          return;
        }
        this.peer = peer;

        const fail = (err) => {
          if (settled) return;
          settled = true;
          try { peer.destroy(); } catch (e) { /* noop */ }
          reject(err);
        };
        const timer = setTimeout(() => fail(new Error('방을 찾지 못했어요. 코드를 확인해 주세요.')), CONNECT_TIMEOUT);

        peer.on('open', () => {
          let conn;
          try {
            conn = peer.connect(HOST_PREFIX + code, { reliable: true });
          } catch (e) {
            clearTimeout(timer);
            fail(e);
            return;
          }
          if (!conn) { clearTimeout(timer); fail(new Error('방에 연결하지 못했어요.')); return; }

          conn.on('open', () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            this.code = code;
            this.isHost = false;
            this.active = true;
            this.hostConn = conn;
            this.conns.set('host', conn);
            this.bindMember(conn);
            this.status('connected', '방 ' + code + '에 들어왔어요');
            this.send({ t: 'hello', name: this.hostName(), mid: this.mid() });
            this.pushLocalRecordings();
            resolve(code);
          });

          conn.on('error', (err) => {
            clearTimeout(timer);
            fail(err);
          });
        });

        peer.on('error', (err) => {
          if (!settled) {
            clearTimeout(timer);
            fail(err);
          } else {
            this.handlePeerError(err);
          }
        });
      });
    }

    bindMember(conn) {
      conn.on('data', (data) => this.onMemberData(data));
      conn.on('close', () => {
        this.active = false;
        this.hostConn = null;
        this.conns.delete('host');
        this.status('error', '방장과 연결이 끊어졌어요. 파일로 합치기를 써 보세요.');
      });
      conn.on('error', () => {
        this.status('error', '방 연결에 문제가 생겼어요.');
      });
    }

    onMemberData(data) {
      if (!data || typeof data !== 'object') return;
      if (this.isDuplicate(data)) return;
      if (data.t === 'roster') {
        this.roster = Array.isArray(data.members) ? data.members.slice() : [];
        this.status('connected');
      } else if (data.t === 'rec') {
        if (this.opts.onRecording) this.opts.onRecording(data);
      } else if (data.t === 'del') {
        if (this.opts.onDelete) this.opts.onDelete(data);
      }
    }

    async pushLocalRecordings() {
      const list = await (this.opts.getRecordings ? this.opts.getRecordings() : []);
      for (const rec of list) {
        if (!this.active || !this.hostConn || !this.hostConn.open) return;
        this.send(Object.assign({ t: 'rec', mid: this.mid(), bulk: true }, rec));
        await IO.util.sleep(60);
      }
    }

    /* ---------- 보내기 ---------- */
    send(msg) {
      if (this.hostConn && this.hostConn.open) {
        try { this.hostConn.send(msg); } catch (e) { /* noop */ }
      }
    }

    relay(msg, exceptPeerId) {
      this.conns.forEach((conn, peerId) => {
        if (peerId === exceptPeerId) return;
        if (conn.open) {
          try { conn.send(msg); } catch (e) { /* noop */ }
        }
      });
    }

    sendRecording(wire) {
      if (!this.active) return;
      const msg = Object.assign({ t: 'rec', mid: this.mid() }, wire);
      if (this.isHost) this.relay(msg, null);
      else this.send(msg);
    }

    sendDelete(payload) {
      if (!this.active) return;
      const msg = Object.assign({ t: 'del', mid: this.mid() }, payload);
      if (this.isHost) this.relay(msg, null);
      else this.send(msg);
    }

    handlePeerError(err) {
      const type = err && (err.type || err.message);
      if (type === 'peer-unavailable') {
        this.status('error', '그 코드의 방을 찾을 수 없어요. 코드를 다시 확인해 주세요.');
      } else if (type === 'network' || type === 'server-error' || type === 'socket-error') {
        this.status('error', '연결 서버에 닿지 않아요. 학교 와이파이라면 파일로 합쳐 보세요.');
      } else {
        this.log('연결 오류: ' + type);
      }
    }

    /* ---------- 나가기 ---------- */
    async leave(silent) {
      try {
        if (this.active && !this.isHost && this.hostConn && this.hostConn.open) {
          this.hostConn.send({ t: 'bye', mid: this.mid() });
        }
      } catch (e) { /* noop */ }
      try { if (this.peer) this.peer.destroy(); } catch (e) { /* noop */ }
      this.peer = null;
      this.code = null;
      this.isHost = false;
      this.active = false;
      this.hostConn = null;
      this.conns.clear();
      this.memberNames.clear();
      this.roster = [];
      this.seen.clear();
      this.stateName = 'idle';
      if (!silent) this.status('idle', '방에서 나왔어요');
    }
  }

  window.IO = window.IO || {};
  window.IO.Room = Room;
})();
