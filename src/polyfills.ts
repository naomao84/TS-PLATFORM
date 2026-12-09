// Polyfill for Map.prototype.getOrInsertComputed used by pdfjs-dist
// @ts-ignore
if (typeof Map.prototype.getOrInsertComputed === 'undefined') {
  // @ts-ignore
  Map.prototype.getOrInsertComputed = function (key, callbackfn) {
    if (this.has(key)) {
      return this.get(key);
    }
    const value = callbackfn(key);
    this.set(key, value);
    return value;
  };
}

// Polyfill for Map.prototype.getOrInsert
// @ts-ignore
if (typeof Map.prototype.getOrInsert === 'undefined') {
  // @ts-ignore
  Map.prototype.getOrInsert = function (key, value) {
    if (this.has(key)) {
      return this.get(key);
    }
    this.set(key, value);
    return value;
  };
}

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

// Safe in-memory fallback for localStorage / sessionStorage when opened as an offline HTML file (file:// opaque origin)
if (typeof window !== 'undefined') {
  const createMemoryStorage = (): Storage => {
    const store = new Map<string, string>();
    return {
      get length() {
        return store.size;
      },
      clear() {
        store.clear();
      },
      getItem(key: string) {
        return store.has(key) ? store.get(key)! : null;
      },
      key(index: number) {
        return Array.from(store.keys())[index] ?? null;
      },
      removeItem(key: string) {
        store.delete(key);
      },
      setItem(key: string, value: string) {
        store.set(String(key), String(value));
      },
    };
  };

  try {
    const testKey = '__storage_probe__';
    window.localStorage.setItem(testKey, testKey);
    window.localStorage.removeItem(testKey);
  } catch {
    try {
      const memLocal = createMemoryStorage();
      Object.defineProperty(window, 'localStorage', {
        value: memLocal,
        configurable: true,
        writable: true,
      });
    } catch {}
  }

  try {
    const testKey = '__session_probe__';
    window.sessionStorage.setItem(testKey, testKey);
    window.sessionStorage.removeItem(testKey);
  } catch {
    try {
      const memSession = createMemoryStorage();
      Object.defineProperty(window, 'sessionStorage', {
        value: memSession,
        configurable: true,
        writable: true,
      });
    } catch {}
  }
}

export {};

