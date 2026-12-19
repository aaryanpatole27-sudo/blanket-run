
import {
  UserManager,
  WebStorageStateStore
} from 'oidc-client-ts';

const env = import.meta.env;

const region = env.VITE_COGNITO_REGION;
const userPoolId = env.VITE_COGNITO_USER_POOL_ID;
const clientId = env.VITE_COGNITO_CLIENT_ID;
const cognitoDomain = env.VITE_COGNITO_DOMAIN;

const authority =
  env.VITE_COGNITO_AUTHORITY ||
  (region && userPoolId
    ? `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`
    : '');

const redirectUri =
  env.VITE_COGNITO_REDIRECT_URI ||
  `${window.location.origin}/`;

const logoutUri =
  env.VITE_COGNITO_LOGOUT_URI ||
  `${window.location.origin}/`;

export const authConfigured = Boolean(
  authority &&
  clientId &&
  cognitoDomain &&
  region
);

const userManager = authConfigured
  ? new UserManager({
      authority,
      client_id: clientId,
      redirect_uri: redirectUri,
      post_logout_redirect_uri: logoutUri,

      response_type: 'code',
      scope: 'openid email profile blanket-run-api/access',

      // Cognito-specific settings.
      // Use refresh tokens manually rather than iframe-based renewal.
      automaticSilentRenew: false,
      monitorSession: false,
      loadUserInfo: false,

      revokeTokensOnSignout: true,
      revokeTokenTypes: ['refresh_token'],

      // Keep browser authentication state in this tab's session.
      userStore: new WebStorageStateStore({
        store: window.sessionStorage
      }),

      stateStore: new WebStorageStateStore({
        store: window.sessionStorage
      })
    })
  : null;

// Decode JWT claims only for frontend display.
// API Gateway remains responsible for verifying the JWT.
function decodeAccessToken(token) {
  try {
    const payload = token.split('.')[1];

    if (!payload) return null;

    const normalized = payload
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(payload.length / 4) * 4, '=');

    const bytes = Uint8Array.from(
      atob(normalized),
      character => character.charCodeAt(0)
    );

    return JSON.parse(
      new TextDecoder().decode(bytes)
    );
  } catch {
    return null;
  }
}

export async function completeAuthCallback() {
  if (!userManager) return false;

  const url = new URL(window.location.href);

  if (url.searchParams.has('error')) {
    const message =
      url.searchParams.get('error_description') ||
      url.searchParams.get('error');

    window.history.replaceState(
      {},
      document.title,
      url.pathname + url.hash
    );

    throw new Error(message);
  }

  if (
    !url.searchParams.has('code') ||
    !url.searchParams.has('state')
  ) {
    return false;
  }

  await userManager.signinRedirectCallback();

  window.history.replaceState(
    {},
    document.title,
    url.pathname + url.hash
  );

  return true;
}

export async function signIn() {
  if (!userManager) {
    throw new Error(
      'Cognito is not configured yet.'
    );
  }

  // Cognito Hosted UI provides the sign-in and sign-up options.
  await userManager.signinRedirect();
}

export async function signOut() {
  if (!userManager) return;

  const user = await userManager.getUser();

  if (user?.refresh_token) {
    try {
      await userManager.revokeTokens(['refresh_token']);
    } catch (error) {
      console.warn('Refresh-token revocation failed:', error);
    }
  }

  await userManager.removeUser();

  // End the Cognito Hosted UI session too.
  const logoutUrl = new URL('/logout', cognitoDomain);

  logoutUrl.searchParams.set('client_id', clientId);
  logoutUrl.searchParams.set('logout_uri', logoutUri);

  window.location.assign(logoutUrl.toString());
}

export async function getAuthState() {
  const emptyState = {
    configured: authConfigured,
    isAuthenticated: false,
    roles: [],
    userId: null,
    email: null
  };

  if (!userManager) return emptyState;

  let user = await userManager.getUser();

  // Try a refresh-token grant when the access token expires.
  if (user?.expired && user.refresh_token) {
    try {
      user = await userManager.signinSilent();
    } catch (error) {
      console.warn('Session renewal failed:', error);
      await userManager.removeUser();
      user = null;
    }
  } else if (user?.expired) {
    await userManager.removeUser();
    user = null;
  }

  if (!user || user.expired) return emptyState;

  const claims = decodeAccessToken(user.access_token);

  if (!claims) {
    await userManager.removeUser();
    return emptyState;
  }

  const rawGroups = claims['cognito:groups'];

  const roles = Array.isArray(rawGroups)
    ? rawGroups.filter(role => typeof role === 'string')
    : typeof rawGroups === 'string'
      ? rawGroups.split(',').map(role => role.trim()).filter(Boolean)
      : [];

  return {
    configured: true,
    isAuthenticated: true,
    roles,
    userId: claims.sub || null,
    email: user.profile?.email || null
  };
}

export async function getAccessToken() {
  if (!userManager) return null;

  const state = await getAuthState();

  if (!state.isAuthenticated) return null;

  const user = await userManager.getUser();

  return user?.access_token || null;
}
