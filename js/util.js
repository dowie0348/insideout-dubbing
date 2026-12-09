/* 공통 도우미 */
(function () {
  'use strict';

  function abToB64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return btoa(binary);
  }

  function b64ToBytes(b64) {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function b64ToBlob(b64, mime) {
    return new Blob([b64ToBytes(b64)], { type: mime || 'application/octet-stream' });
  }

  async function blobToB64(blob) {
    return abToB64(await blob.arrayBuffer());
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function debounce(fn, ms) {
    let t = 0;
    return function (...args) {
      clearTimeout(t);
      t = setTimeout(() => fn.apply(this, args), ms);
    };
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function uid(len) {
    const bytes = new Uint8Array(len || 6);
    (crypto.getRandomValues ? crypto : { getRandomValues: (a) => a.map(() => Math.random() * 256) }).getRandomValues(bytes);
    return Array.from(bytes, (b) => (b % 36).toString(36)).join('');
  }

  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

  window.IO = window.IO || {};
  window.IO.util = { abToB64, b64ToBytes, b64ToBlob, blobToB64, downloadBlob, debounce, sleep, uid, clamp };
})();
