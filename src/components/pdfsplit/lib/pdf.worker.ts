if (typeof (Promise as any).withResolvers === 'undefined') {
  // @ts-ignore
  Promise.withResolvers = function () {
    let resolve, reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}

// Polyfill for Uint8Array.prototype.toHex used by pdfjs-dist
// @ts-ignore
if (typeof Uint8Array.prototype.toHex === 'undefined') {
  // @ts-ignore
  Uint8Array.prototype.toHex = function () {
    // @ts-ignore
    return Array.from(this).map(b => b.toString(16).padStart(2, '0')).join('');
  };
}

if (typeof Object.hasOwn === 'undefined') {
  Object.hasOwn = function (obj, prop) {
    return Object.prototype.hasOwnProperty.call(obj, prop);
  };
}

import 'pdfjs-dist/build/pdf.worker.mjs';
