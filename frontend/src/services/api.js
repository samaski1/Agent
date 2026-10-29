const handleResponse = async (response) => {
  if (!response.ok) {
    let errorMsg = 'An unexpected error occurred.';
    let errData = null;
    try {
      const data = await response.json();
      errorMsg = data.error || errorMsg;
      errData = data;
    } catch (e) { /* Optional fallback handled by the surrounding workflow. */ }

    const err = new Error(errorMsg);
    err.status = response.status;
    err.data = errData;
    throw err;
  }

  try {
    const text = await response.text();
    if (!text || text.trim() === '') return null;
    return JSON.parse(text);
  } catch (e) {
    console.error('[api.js] Failed to parse response JSON:', e);
    throw new Error('The server returned an invalid response. Please retry.', { cause: e });
  }
};

const TAB_ID_KEY = 'pmo_tab_id_v1';
let tabChannel = null;
try {
  if (typeof window !== 'undefined' && typeof BroadcastChannel === 'function') {
    tabChannel = new BroadcastChannel('pmo-tab-sessions');
  }
} catch { /* Some browsers disable cross-tab messaging. */ }
let tabReady;

const createTabId = () => {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  const bytes = window.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
const tabInstance = tabChannel ? createTabId() : null;

export const getTabId = () => {
  if (typeof window === 'undefined') return null;
  try {
    let id = window.sessionStorage.getItem(TAB_ID_KEY);
    if (!id) {
      id = createTabId();
      window.sessionStorage.setItem(TAB_ID_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
};

// A duplicated browser tab may inherit sessionStorage. Detect a live tab with
// the same ID before the first request so signing in here cannot replace it.
if (tabChannel) {
  tabChannel.addEventListener('message', event => {
    const message = event.data;
    if (message?.type === 'probe' && message.instance !== tabInstance && message.tabId === getTabId()) {
      tabChannel.postMessage({ type: 'occupied', target: message.instance, probe: message.probe });
    }
  });
  window.addEventListener('pagehide', () => tabChannel.close(), { once: true });
}

export const getReadyTabId = () => {
  if (!tabChannel) return Promise.resolve(getTabId());
  if (!tabReady) {
    tabReady = new Promise(resolve => {
      const currentId = getTabId();
      const probe = createTabId();
      let occupied = false;
      const onMessage = event => {
        if (event.data?.type === 'occupied' && event.data.target === tabInstance && event.data.probe === probe) occupied = true;
      };
      tabChannel.addEventListener('message', onMessage);
      tabChannel.postMessage({ type: 'probe', instance: tabInstance, tabId: currentId, probe });
      setTimeout(() => {
        tabChannel.removeEventListener('message', onMessage);
        if (occupied) {
          try { window.sessionStorage.setItem(TAB_ID_KEY, createTabId()); } catch { /* Storage is unavailable. */ }
        }
        resolve(getTabId());
      }, 120);
    });
  }
  return tabReady;
};

// A login always starts a fresh tab session. This also covers duplicated tabs
// when their copied sessionStorage ID was not detected by BroadcastChannel.
export const beginTabLogin = async () => {
  await getReadyTabId();
  if (typeof window === 'undefined') return null;
  try {
    const id = createTabId();
    window.sessionStorage.setItem(TAB_ID_KEY, id);
    tabReady = Promise.resolve(id);
    return id;
  } catch {
    return getTabId();
  }
};

export const tabFetch = async (url, options = {}) => {
  const tabId = await getReadyTabId();
  if (!tabId || typeof window === 'undefined' || !window.location?.origin) {
    return fetch(url, { ...options, credentials: 'include' });
  }
  const headers = new Headers(options.headers || {});
  const target = new URL(url, window.location.origin);
  const apiOrigin = new URL(import.meta.env.VITE_API_URL || '/api', window.location.origin).origin;
  // The admin console has its own cookie, separate from work-tab sessions.
  // A work tab ID on its notification requests would make the server ignore it.
  if (window.location.pathname.startsWith('/admin')) {
    headers.delete('X-PMO-Tab-Id');
  } else if (tabId && (target.origin === window.location.origin || target.origin === apiOrigin)) {
    headers.set('X-PMO-Tab-Id', tabId);
  }
  return fetch(url, { ...options, headers, credentials: 'include' });
};

const getAuthHeaders = () => {
  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json'
  };
  const tabId = getTabId();
  if (tabId && !window.location.pathname.startsWith('/admin')) headers['X-PMO-Tab-Id'] = tabId;
  return headers;
};

const resilientFetch = async (endpoint, options, retries = 2, delayMs = 600) => {
  const apiBase = import.meta.env.VITE_API_URL || '/api';
  if (endpoint.startsWith('/auth/dev-login?') || (endpoint === '/auth/login' && options.method === 'POST')) {
    await beginTabLogin();
  }
  const retryLimit = options.method === 'GET' ? retries : 0;
  for (let attempt = 0; attempt <= retryLimit; attempt++) {
    try {
      const res = await tabFetch(`${apiBase}${endpoint}`, options);
      if (res.status === 401 && !endpoint.startsWith('/auth/') && typeof window !== 'undefined') {
        window.dispatchEvent(new Event('pmo-session-expired'));
      }
      if (res.status === 503 && attempt < retryLimit) {
        await new Promise(r => setTimeout(r, delayMs));
        continue;
      }
      return res;
    } catch (err) {
      if (attempt < retryLimit) {
        await new Promise(r => setTimeout(r, delayMs));
        continue;
      }
      throw err;
    }
  }
};

export const api = {
  upload: async (endpoint, formData) => {
    const response = await resilientFetch(endpoint, {
      method: 'POST', credentials: 'include', body: formData
    });
    return handleResponse(response);
  },
  get: async (endpoint) => {
    const response = await resilientFetch(endpoint, {
      method: 'GET',
      headers: getAuthHeaders(),
      credentials: 'include' // Required for HttpOnly cookies
    });
    return handleResponse(response);
  },

  post: async (endpoint, data, options = {}) => {
    const response = await resilientFetch(endpoint, {
      method: 'POST',
      headers: getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify(data),
      signal: options.signal
    });
    return handleResponse(response);
  },

  put: async (endpoint, data) => {
    const response = await resilientFetch(endpoint, {
      method: 'PUT',
      headers: getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify(data)
    });
    return handleResponse(response);
  },

  patch: async (endpoint, data) => {
    const response = await resilientFetch(endpoint, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify(data)
    });
    return handleResponse(response);
  },

  delete: async (endpoint, data) => {
    const response = await resilientFetch(endpoint, {
      method: 'DELETE',
      headers: getAuthHeaders(),
      credentials: 'include',
      ...(data === undefined ? {} : { body: JSON.stringify(data) })
    });
    return handleResponse(response);
  }
};
