export const msalConfig = {
  auth: {
    // Client ID from Azure Portal
    clientId: import.meta.env.VITE_AZURE_CLIENT_ID || "fade73ef-3892-478c-a3ba-7b0b6442375e",
    
    // 'common' allows both organizational AND personal Microsoft accounts (Outlook.com, etc.)
    authority: `https://login.microsoftonline.com/${import.meta.env.VITE_AZURE_TENANT_ID || 'common'}`, 
    
    redirectUri: window.location.origin + '/redirect.html',
    postLogoutRedirectUri: window.location.origin,
  },
  cache: {
    cacheLocation: "localStorage", // MUST be localStorage for MSAL popup window state sharing
    storeAuthStateInCookie: true, // Enables cookie storage fallback for IE/Edge/Safari
  }
};

// Add here scopes for id token to be used at MS Identity Platform endpoints.
export const loginRequest = {
  scopes: ["User.Read", "openid", "profile", "email"]
};

