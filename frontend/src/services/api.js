let activeApiBase = import.meta.env.VITE_API_URL || '/api';

const handleResponse = async (response) => {
  if (!response.ok) {
    let errorMsg = 'An unexpected error occurred.';
    try {
      const data = await response.json();
      errorMsg = data.error || errorMsg;
    } catch (e) {}

    throw new Error(errorMsg);
  }

  try {
    const text = await response.text();
    if (!text || text.trim() === '') return null;
    return JSON.parse(text);
  } catch (e) {
    console.error('[api.js] Failed to parse response JSON:', e);
    return null;
  }
};

const getAuthHeaders = () => {
  const headers = {
    'Content-Type': 'application/json'
  };
  try {
    const userRaw = sessionStorage.getItem('pmo_user_linear_v2') || localStorage.getItem('pmo_user_linear_v2');
    if (userRaw) {
      const user = JSON.parse(userRaw);
      if (user && user.id) {
        headers['X-User-Id'] = user.id;
        headers['X-User-Role'] = user.role;
      }
    }
  } catch (e) {}
  return headers;
};

const resilientFetch = async (endpoint, options, retries = 2, delayMs = 600) => {
  const apiBase = import.meta.env.VITE_API_URL || '/api';
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(`${apiBase}${endpoint}`, options);
      if (res.status === 503 && attempt < retries) {
        await new Promise(r => setTimeout(r, delayMs));
        continue;
      }
      return res;
    } catch (err) {
      if (attempt < retries) {
        await new Promise(r => setTimeout(r, delayMs));
        continue;
      }
      throw err;
    }
  }
};

export const api = {
  get: async (endpoint) => {
    const response = await resilientFetch(endpoint, {
      method: 'GET',
      headers: getAuthHeaders(),
      credentials: 'include' // Required for HttpOnly cookies
    });
    return handleResponse(response);
  },

  post: async (endpoint, data) => {
    const response = await resilientFetch(endpoint, {
      method: 'POST',
      headers: getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify(data)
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

  delete: async (endpoint) => {
    const response = await resilientFetch(endpoint, {
      method: 'DELETE',
      headers: getAuthHeaders(),
      credentials: 'include'
    });
    return handleResponse(response);
  }
};
