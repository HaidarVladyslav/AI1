import { Injectable } from '@angular/core';

// Mirrors api/src/auth/session.ts (Role) and auth.service.ts (SignedInUser).
export type Role = 'customer' | 'staff' | 'admin';

export interface SignedInUser {
  userId: string;
  email: string;
  name: string;
  role: Role;
}

/** Email and password sign-in. The session is an HttpOnly cookie set by the server. */
@Injectable({ providedIn: 'root' })
export class AuthApi {
  /** The signed-in user, or null when nobody is signed in. */
  async me(): Promise<SignedInUser | null> {
    const res = await fetch('/api/auth/me');
    if (res.status === 401) return null;
    if (!res.ok) throw new Error(`Session check failed (${res.status})`);
    return ((await res.json()) as { user: SignedInUser }).user;
  }

  /** Throws with the server's message when the credentials are wrong. */
  async login(email: string, password: string): Promise<SignedInUser> {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new Error(body?.message ?? `Sign-in failed (${res.status})`);
    }
    return ((await res.json()) as { user: SignedInUser }).user;
  }

  async logout(): Promise<void> {
    await fetch('/api/auth/logout', { method: 'POST' });
  }
}
