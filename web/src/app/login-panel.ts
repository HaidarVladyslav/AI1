import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthApi, type SignedInUser } from './auth-api';

/** Sign-in form, or who is signed in and a sign-out button. */
@Component({
  selector: 'app-login-panel',
  imports: [FormsModule],
  templateUrl: './login-panel.html',
  styleUrl: './login-panel.scss',
})
export class LoginPanel {
  private readonly api = inject(AuthApi);

  protected readonly user = signal<SignedInUser | null>(null);
  protected readonly checked = signal(false);
  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);

  constructor() {
    this.api.me().then(
      (user) => {
        this.user.set(user);
        this.checked.set(true);
      },
      () => this.checked.set(true),
    );
  }

  protected async signIn() {
    this.busy.set(true);
    this.error.set(null);
    try {
      this.user.set(await this.api.login(this.email(), this.password()));
      this.password.set('');
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async signOut() {
    await this.api.logout();
    this.user.set(null);
  }
}
