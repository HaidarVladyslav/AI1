import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDrizzle } from '@nestjs/drizzle';
import { eq } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { users } from '../db/schema.js';
import { verifyPassword } from './password.js';
import { readSession, type Role, type Session, signSession, sessionTokenFrom } from './session.js';

export interface SignedInUser {
  userId: string;
  email: string;
  name: string;
  role: Role;
}

/** Email and password sign-in, and the signed session that follows it. */
@Injectable()
export class AuthService {
  private readonly secret: string;

  constructor(
    config: ConfigService,
    @InjectDrizzle() private readonly db: Database,
  ) {
    this.secret = config.getOrThrow<string>('AUTH_SECRET');
  }

  /** The user for correct credentials, or null. The same answer for "no such user" and "wrong password". */
  async login(email: string, password: string): Promise<SignedInUser | null> {
    const [row] = await this.db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!row || !(await verifyPassword(password, row.passwordHash))) return null;
    return { userId: row.id, email: row.email, name: row.name, role: row.role as Role };
  }

  tokenFor(user: SignedInUser): string {
    return signSession(user, this.secret);
  }

  /** The signed-in session for a request's Cookie header, or null. */
  sessionFrom(cookieHeader: string | undefined): Session | null {
    return readSession(sessionTokenFrom(cookieHeader), this.secret);
  }
}
