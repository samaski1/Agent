const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const handleResponse = async (response) => {
  if (!response.ok) {
    let errorMsg = 'An unexpected error occurred.';
    try {
      const data = await response.json();
      errorMsg = data.error || errorMsg;
    } catch (e) {}

    // Auto-redirect to login on unauthorized (except session check endpoints)
    if (response.status === 401 && !window.location.pathname.endsWith('/login')) {
      if (!response.url.includes('/auth/me') && !response.url.includes('/users/login-profiles')) {
        window.location.href = '/login';
      }
    }

    throw new Error(errorMsg);
  }

  try {
    return await response.json();
  } catch (e) {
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

export const api = {
  get: async (endpoint) => {
    const response = await fetch(`${API_BASE}${endpoint}`, {
      method: 'GET',
      headers: getAuthHeaders(),
      credentials: 'include' // Required for HttpOnly cookies
    });
    return handleResponse(response);
  },

  post: async (endpoint, data) => {
    const response = await fetch(`${API_BASE}${endpoint}`, {
      method: 'POST',
      headers: getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify(data)
    });
    return handleResponse(response);
  },

  put: async (endpoint, data) => {
    const response = await fetch(`${API_BASE}${endpoint}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify(data)
    });
    return handleResponse(response);
  },

  delete: async (endpoint) => {
    const response = await fetch(`${API_BASE}${endpoint}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
      credentials: 'include'
    });
    return handleResponse(response);
  }
};
