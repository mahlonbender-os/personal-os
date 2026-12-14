import { AuthOptions } from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import { createClient } from '@supabase/supabase-js';
import { isAllowedEmail } from '@/lib/allowedEmails';

function profileEmail(profile: unknown): string | undefined {
  if (!profile || typeof profile !== 'object' || !('email' in profile)) return undefined;
  const email = (profile as { email?: unknown }).email;
  return typeof email === 'string' ? email : undefined;
}

function emailVerified(profile: unknown): boolean {
  if (!profile || typeof profile !== 'object' || !('email_verified' in profile)) return true;
  return (profile as { email_verified?: unknown }).email_verified !== false;
}

function tokenStore() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

async function persistRefreshToken(refreshToken: string | undefined) {
  if (!refreshToken) return;
  try {
    const supabase = tokenStore();
    if (!supabase) return;
    await supabase
      .from('google_oauth_tokens')
      .upsert(
        { user_id: 'b0572935-26c9-44b5-8645-229bf5b78743', refresh_token: refreshToken, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' }
      );
  } catch (e) {
    const message = e instanceof Error ? e.message : 'persist failed';
    console.error('[auth] persist_refresh_token_failed', message);
  }
}

async function refreshAccessToken(refreshToken: string) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
  });

  const data = await res.json();

  if (!res.ok) {
    const err = new Error(
      `Token refresh failed: ${typeof data?.error === 'string' ? data.error : 'unknown'}`
    ) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  return {
    accessToken: data.access_token as string,
    expiresAt: Math.floor(Date.now() / 1000) + (data.expires_in as number),
    refreshToken: (data.refresh_token as string) ?? refreshToken,
  };
}

export const authOptions: AuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      authorization: {
        params: {
          scope: [
            'openid',
            'email',
            'profile',
            'https://www.googleapis.com/auth/calendar.readonly',
            'https://www.googleapis.com/auth/calendar.events',
            'https://www.googleapis.com/auth/tasks',
            'https://www.googleapis.com/auth/spreadsheets',
          ].join(' '),
          access_type: 'offline',
          prompt: 'consent',
        },
      },
    }),
  ],
  pages: {
    error: '/auth/denied',
  },
  callbacks: {
    async signIn({ user, profile }) {
      const email = user.email ?? profileEmail(profile);
      if (isAllowedEmail(email) && emailVerified(profile)) return true;
      return '/auth/denied';
    },
    async jwt({ token, account, user, profile }) {
      const email = user?.email || profileEmail(profile) || (typeof token.email === 'string' ? token.email : undefined);
      if (email) token.email = email;
      if (!isAllowedEmail(typeof token.email === 'string' ? token.email : null)) {
        return token;
      }

      // First sign in — store tokens from Google. A denied sign-in never reaches this.
      if (account) {
        token.accessToken = account.access_token;
        token.refreshToken = account.refresh_token;
        token.expiresAt = account.expires_at;
        await persistRefreshToken(account.refresh_token ?? undefined);
        return token;
      }

      // Token still valid — return as is
      if (Date.now() < (token.expiresAt as number) * 1000 - 60000) {
        return token;
      }

      // Token expired — refresh it
      try {
        const refreshed = await refreshAccessToken(token.refreshToken as string);
        return {
          ...token,
          accessToken: refreshed.accessToken,
          expiresAt: refreshed.expiresAt,
          refreshToken: refreshed.refreshToken,
          error: undefined,
        };
      } catch (e) {
        const err = e as { message?: string; status?: number };
        console.error(
          'Token refresh error:',
          err?.message ?? 'unknown',
          typeof err?.status === 'number' ? `status=${err.status}` : ''
        );
        return {
          ...token,
          error: 'RefreshTokenError',
        };
      }
    },

    async session({ session, token }) {
      if (session.user && typeof token.email === 'string') session.user.email = token.email;
      if (!isAllowedEmail(session.user?.email)) {
        return { ...session, accessToken: undefined, refreshToken: undefined, expiresAt: undefined };
      }
      session.accessToken = token.accessToken as string;
      session.refreshToken = token.refreshToken as string;
      session.expiresAt = token.expiresAt as number;
      session.error = token.error as string | undefined;
      if (session.user) {
        session.user.id = 'b0572935-26c9-44b5-8645-229bf5b78743';
      }
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
};