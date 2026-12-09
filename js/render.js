/* 완성 영상 / 합친 음성 만들기 */
(function () {
  'use strict';

  function pickVideoMime() {
    if (!window.MediaRecorder) return '';
    // Chrome의 MediaRecorder는 mp4를 지원한다고 답해도 실제로는 빈 파일이 나오는 경우가 있어
    // WebM을 먼저 쓰고, WebM을 못 쓰는 브라우저(Safari 등)에서만 mp4로 간다.
    const list = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4'
    ];
    for (const m of list) {
      try { if (MediaRecorder.isTypeSupported(m)) return m; } catch (e) { /* noop */ }
    }
    return '';
  }

  function onceEvent(el, name, timeout) {
    return new Promise((resolve) => {
      let done = false;
      const on = () => {
        if (done) return;
        done = true;
        el.removeEventListener(name, on);
        resolve(true);
      };
      el.addEventListener(name, on, { once: true });
      if (timeout) setTimeout(() => { if (!done) { done = true; el.removeEventListener(name, on); resolve(false); } }, timeout);
    });
  }

  async function mix(recordings, duration) {
    const sampleRate = 44100;
    const OfflineCtor = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OfflineCtor) throw new Error('이 브라우저에서는 소리 합치기를 지원하지 않아요.');
    const offline = new OfflineCtor(2, Math.ceil(duration * sampleRate), sampleRate);
    let used = 0;
    for (const rec of recordings) {
      let buf = null;
      try { buf = await IO.Audio.decode(rec); } catch (e) { console.warn('소리를 읽지 못했어요', rec.lineId, e); continue; }
      if (!buf) continue;
      const src = offline.createBufferSource();
      src.buffer = buf;
      const gain = offline.createGain();
      gain.gain.value = 0.95;
      src.connect(gain).connect(offline.destination);
      src.start(Math.max(0, rec.start || 0));
      used++;
    }
    if (!used) throw new Error('합칠 녹음이 없어요.');
    const rendered = await offline.startRendering();
    return IO.Audio.normalize(rendered, 0.92);
  }

  function hexA(hex, a) {
    const h = String(hex || '#666').replace('#', '');
    const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    const n = parseInt(v, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawCaptions(ctx, W, H, items) {
    if (!items || !items.length) return;
    ctx.save();
    ctx.textBaseline = 'middle';
    const maxW = W - 96;
    let y = H - 62;
    items.slice(0, 3).forEach((it) => {
      const label = (it.emoji ? it.emoji + ' ' : '') + it.name;
      const font = (s) => '800 ' + s + 'px "Pretendard Variable","Pretendard","Jua",system-ui,sans-serif';
      let size = 38;
      ctx.font = font(size);
      while (size > 22 && ctx.measureText(label).width + 18 + ctx.measureText(it.text).width + 68 > maxW) {
        size -= 2;
        ctx.font = font(size);
      }
      const lw = ctx.measureText(label).width;
      const tw = ctx.measureText(it.text).width;
      const boxW = Math.min(maxW, lw + 18 + tw + 66);
      const boxH = size + 30;
      const x = (W - boxW) / 2;
      const top = y - boxH / 2;
      ctx.fillStyle = 'rgba(12,8,20,0.28)';
      roundRect(ctx, x + 4, top + 6, boxW, boxH, 18);
      ctx.fill();
      ctx.fillStyle = hexA(it.color, 0.95);
      roundRect(ctx, x, top, boxW, boxH, 18);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.24)';
      roundRect(ctx, x + 14, top + 7, lw + 22, boxH - 14, 12);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(label, x + 25, y + 1);
      ctx.fillText(it.text, x + 25 + lw + 18, y + 1);
      y -= boxH + 10;
    });
    ctx.restore();
  }

  function drawFrame(ctx, video, W, H, captions) {
    ctx.fillStyle = '#0b0812';
    ctx.fillRect(0, 0, W, H);
    if (video && video.readyState >= 2) {
      const vw = video.videoWidth || W;
      const vh = video.videoHeight || H;
      const scale = Math.max(W / vw, H / vh);
      const dw = vw * scale;
      const dh = vh * scale;
      try { ctx.drawImage(video, (W - dw) / 2, (H - dh) / 2, dw, dh); } catch (e) { /* 프레임이 아직 없을 때 */ }
    }
    if (captions && captions.length) drawCaptions(ctx, W, H, captions);
  }

  async function renderVideo(opts) {
    const {
      video, recordings, duration, includeSubtitles, getCaption, onProgress, shouldCancel
    } = opts;

    const W = 1280;
    const H = 720;
    onProgress && onProgress({ phase: 'mix', pct: 0 });

    const mixed = await mix(recordings, duration);
    if (shouldCancel && shouldCancel()) { const e = new Error('사용자가 중단했어요'); e.canceled = true; throw e; }
    onProgress && onProgress({ phase: 'mix', pct: 0.08 });

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    canvas.style.cssText = 'position:fixed;left:-10000px;top:0;width:2px;height:2px;opacity:0;pointer-events:none;';
    document.body.appendChild(canvas);
    const ctx2d = canvas.getContext('2d', { alpha: false });
    drawFrame(ctx2d, video, W, H, includeSubtitles ? getCaption(0) : []);

    const videoStream = canvas.captureStream(30);
    const actx = IO.Audio.getCtx();
    await actx.resume();
    const dest = actx.createMediaStreamDestination();
    const src = actx.createBufferSource();
    src.buffer = mixed;
    const monitor = actx.createGain();
    monitor.gain.value = 0.9;
    src.connect(dest);
    src.connect(monitor).connect(actx.destination);

    const stream = new MediaStream();
    videoStream.getVideoTracks().forEach((t) => stream.addTrack(t));
    dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));

    const mime = pickVideoMime();
    const isMp4 = /mp4/i.test(mime);
    const videoBits = isMp4 ? 4500000 : 3200000;
    let recorder;
    try {
      recorder = new MediaRecorder(stream, mime
        ? { mimeType: mime, videoBitsPerSecond: videoBits, audioBitsPerSecond: 128000 }
        : { videoBitsPerSecond: videoBits });
    } catch (e) {
      videoStream.getTracks().forEach((t) => t.stop());
      dest.stream.getTracks().forEach((t) => t.stop());
      canvas.remove();
      throw new Error('이 브라우저에서는 영상 녹화를 지원하지 않아요. 크롬이나 엣지를 써 주세요.');
    }

    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise((resolve) => { recorder.onstop = resolve; });

    const prev = { time: video.currentTime, muted: video.muted, paused: video.paused, loop: video.loop };
    video.loop = false;
    video.muted = true;
    video.pause();
    if (video.currentTime > 0.02) {
      video.currentTime = 0;
      await onceEvent(video, 'seeked', 2000);
    }

    let raf = 0;
    let ended = false;
    let cancelled = false;

    const loop = () => {
      if (!ended) {
        drawFrame(ctx2d, video, W, H, includeSubtitles ? getCaption(video.currentTime) : []);
        const p = Math.min(1, Math.max(0, video.currentTime / duration));
        onProgress && onProgress({ phase: 'render', pct: 0.08 + p * 0.92 });
        raf = requestAnimationFrame(loop);
      }
    };

    recorder.start(300);
    src.start();
    try {
      await video.play();
    } catch (e) {
      try { recorder.stop(); } catch (err) { /* noop */ }
      try { src.stop(); } catch (err) { /* noop */ }
      videoStream.getTracks().forEach((t) => t.stop());
      dest.stream.getTracks().forEach((t) => t.stop());
      canvas.remove();
      video.muted = prev.muted;
      throw new Error('영상을 재생하지 못했어요. 재생 버튼을 한 번 누른 뒤 다시 시도해 주세요.');
    }
    raf = requestAnimationFrame(loop);

    await new Promise((resolve) => {
      const check = () => {
        if (shouldCancel && shouldCancel()) { cancelled = true; resolve(); return; }
        if (video.ended) { ended = true; resolve(); return; }
        if (video.currentTime >= duration - 0.04) { ended = true; resolve(); return; }
        setTimeout(check, 150);
      };
      check();
    });

    cancelAnimationFrame(raf);
    drawFrame(ctx2d, video, W, H, includeSubtitles ? getCaption(Math.min(duration - 0.1, video.currentTime)) : []);
    await new Promise((r) => setTimeout(r, 260));
    try { recorder.stop(); } catch (e) { /* noop */ }
    try { src.stop(); } catch (e) { /* noop */ }
    await stopped;
    video.pause();
    videoStream.getTracks().forEach((t) => t.stop());
    dest.stream.getTracks().forEach((t) => t.stop());
    canvas.remove();

    video.muted = prev.muted;
    try { video.currentTime = Math.min(prev.time, duration - 0.05); } catch (e) { /* noop */ }

    if (cancelled) {
      const e = new Error('사용자가 중단했어요');
      e.canceled = true;
      throw e;
    }
    const type = recorder.mimeType || mime || 'video/webm';
    const blob = new Blob(chunks, { type });
    if (!blob.size || blob.size < 4096) throw new Error('영상 파일이 너무 작아요. 다른 브라우저(크롬·엣지)에서 다시 시도해 주세요.');
    const ext = /mp4/i.test(type) ? 'mp4' : 'webm';
    return { blob, ext, mime: type };
  }

  window.IO = window.IO || {};
  window.IO.Render = { mix, renderVideo, pickVideoMime, drawFrame };
})();
