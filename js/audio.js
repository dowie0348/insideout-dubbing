/* 소리 도우미 — 디코딩, 캐시, WAV 만들기 */
(function () {
  'use strict';

  let ctx = null;
  const cache = new Map(); // "lineId:createdAt" -> AudioBuffer
  const MAX_CACHE = 48;

  function getCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new Error('이 브라우저는 Web Audio를 지원하지 않아요.');
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function resume() {
    try { return getCtx().resume(); } catch (e) { return Promise.resolve(); }
  }

  function keyOf(rec) {
    return rec.lineId + ':' + (rec.createdAt || 0);
  }

  async function decode(rec) {
    const key = keyOf(rec);
    if (cache.has(key)) return cache.get(key);
    const ab = await rec.blob.arrayBuffer();
    const audioCtx = getCtx();
    const buf = await new Promise((resolve, reject) => {
      // decodeAudioData는 ArrayBuffer를 비워 버리므로 사본을 넘긴다
      const p = audioCtx.decodeAudioData(ab.slice(0), resolve, reject);
      if (p && p.then) p.then(resolve, reject);
    });
    if (!buf || !buf.duration) throw new Error('소리를 읽지 못했어요');
    cache.set(key, buf);
    if (cache.size > MAX_CACHE) {
      const first = cache.keys().next().value;
      if (first) cache.delete(first);
    }
    return buf;
  }

  function peek(lineId, createdAt) {
    return cache.get(lineId + ':' + (createdAt || 0)) || null;
  }

  function forget(lineId) {
    for (const k of Array.from(cache.keys())) {
      if (k.indexOf(lineId + ':') === 0) cache.delete(k);
    }
  }

  async function durationOf(blob) {
    const buf = await decode({ lineId: 'probe', createdAt: Date.now(), blob });
    return buf.duration;
  }

  function pickAudioMime() {
    if (!window.MediaRecorder) return '';
    const list = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/ogg;codecs=opus',
      'audio/mp4'
    ];
    for (const m of list) {
      try { if (MediaRecorder.isTypeSupported(m)) return m; } catch (e) { /* noop */ }
    }
    return '';
  }

  function normalize(buffer, target) {
    let peak = 0;
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < data.length; i++) {
        const v = Math.abs(data[i]);
        if (v > peak) peak = v;
      }
    }
    const goal = target || 0.95;
    if (peak > 0.0001 && (peak > goal || peak < goal * 0.35)) {
      const gain = Math.min(4, goal / peak);
      for (let c = 0; c < buffer.numberOfChannels; c++) {
        const data = buffer.getChannelData(c);
        for (let i = 0; i < data.length; i++) data[i] *= gain;
      }
    }
    return buffer;
  }

  function encodeWav(buffer) {
    const numCh = Math.min(2, buffer.numberOfChannels);
    const len = buffer.length;
    const sampleRate = buffer.sampleRate;
    const dataSize = len * numCh * 2;
    const ab = new ArrayBuffer(44 + dataSize);
    const view = new DataView(ab);

    function str(off, s) { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); }
    str(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    str(8, 'WAVE');
    str(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numCh, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * numCh * 2, true);
    view.setUint16(32, numCh * 2, true);
    view.setUint16(34, 16, true);
    str(36, 'data');
    view.setUint32(40, dataSize, true);

    const chans = [];
    for (let c = 0; c < numCh; c++) chans.push(buffer.getChannelData(c));
    let off = 44;
    for (let i = 0; i < len; i++) {
      for (let c = 0; c < numCh; c++) {
        let s = chans[c][i];
        s = Math.max(-1, Math.min(1, s));
        view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        off += 2;
      }
    }
    return new Blob([ab], { type: 'audio/wav' });
  }

  function beep(freq, dur, gain) {
    try {
      const c = getCtx();
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = c.currentTime;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain || 0.12, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (dur || 0.12));
      osc.connect(g).connect(c.destination);
      osc.start(t);
      osc.stop(t + (dur || 0.12) + 0.03);
    } catch (e) { /* 소리는 실패해도 괜찮아요 */ }
  }

  window.IO = window.IO || {};
  window.IO.Audio = { getCtx, resume, decode, peek, forget, durationOf, pickAudioMime, normalize, encodeWav, beep };
})();
