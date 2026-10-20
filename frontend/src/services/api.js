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

const getAuthHeaders = () => {
  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json'
  };
  return headers;
};

const resilientFetch = async (endpoint, options, retries = 2, delayMs = 600) => {
  const apiBase = import.meta.env.VITE_API_URL || '/api';
  const retryLimit = options.method === 'GET' ? retries : 0;
  for (let attempt = 0; attempt <= retryLimit; attempt++) {
    try {
      const res = await fetch(`${apiBase}${endpoint}`, options);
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
