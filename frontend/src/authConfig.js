export const msalConfig = {
  auth: {
    // Client ID from your Azure Portal
    clientId: import.meta.env.VITE_AZURE_CLIENT_ID || "e7e14d52-abac-43f3-b09e-f492c5224ea7",
    
    // Replace with your full Tenant ID if multi-tenant login fails. 
    // Using 'organizations' allows any organization user to login if it's set to Multi-Tenant, 
    // but since yours is Single-Tenant, you NEED the exact Tenant ID here.
    // The image had it truncated: 136c9e6d-8a24-495a-b036-74ec2e14d5...
    authority: `https://login.microsoftonline.com/${import.meta.env.VITE_AZURE_TENANT_ID || 'organizations'}`, 
    
    redirectUri: window.location.origin + '/redirect.html',
    postLogoutRedirectUri: window.location.origin,
  },
  cache: {
    cacheLocation: "sessionStorage", // This configures where your cache will be stored
    storeAuthStateInCookie: false, // Set this to "true" if you are having issues on IE11 or Edge
  }
};

// Add here scopes for id token to be used at MS Identity Platform endpoints.
export const loginRequest = {
  scopes: ["User.Read"]
};
