import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ProposedSave, SavedTicket, TicketAnalysis, TicketApi, UsageReport } from './ticket-api';
import { parsePartialJson } from './partial-json';
import { HelpChat } from './help-chat';
import { LoginPanel } from './login-panel';

const SAMPLE =
  "Hi, since this morning none of our 40 users can log in - we get 'Error 503'. " +
  'We have a board meeting in 2 hours and need the dashboards. Please help ASAP!';

const CANCELLED_NOTICE =
  'Analysis cancelled. Nothing was saved, so there is nothing to approve. Run Analyze again to retry.';

type Status = 'idle' | 'streaming' | 'done' | 'error';

/** The save_ticket proposal waiting for the user's decision. */
interface PendingProposal extends ProposedSave {
  id: string;
}

/** What happened to the proposal after the user decided. */
interface Decision {
  tone: 'saved' | 'rejected';
  message: string;
  reply: string | null;
}

@Component({
  selector: 'app-root',
  imports: [FormsModule, HelpChat, LoginPanel],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly api = inject(TicketApi);
  private abort: AbortController | null = null;

  protected readonly ticketText = signal(SAMPLE);
  protected readonly status = signal<Status>('idle');
  /** Raw JSON as it streams in, token by token. */
  protected readonly rawJson = signal('');
  protected readonly analysis = signal<TicketAnalysis | null>(null);
  protected readonly usage = signal<UsageReport | null>(null);
  protected readonly error = signal<string | null>(null);
  /** Information for the user, such as a cancelled analysis. Not an error. */
  protected readonly notice = signal<string | null>(null);
  protected readonly saved = signal<SavedTicket[]>([]);

  /** The model's save proposal, waiting for Approve or Reject. */
  protected readonly proposal = signal<PendingProposal | null>(null);
  protected readonly proposing = signal(false);
  protected readonly decision = signal<Decision | null>(null);

  protected readonly PRIORITIES = ['low', 'medium', 'high', 'urgent'];
  protected readonly CATEGORIES = ['billing', 'bug', 'account', 'feature_request', 'other'];
  protected readonly SENTIMENTS = ['positive', 'neutral', 'negative', 'angry'];

  protected readonly canAnalyze = computed(
    () => this.status() !== 'streaming' && this.ticketText().trim().length >= 10,
  );

  protected readonly draft = computed(
    () => parsePartialJson(this.rawJson()) as Partial<TicketAnalysis>,
  );

  protected readonly card = computed(() => this.analysis() ?? this.draft());
  protected readonly hasCard = computed(() => Object.keys(this.card()).length > 0);

  constructor() {
    this.api.list().then(
      (t) => this.saved.set(t),
      () => {
        // The saved list is optional: if it fails to load, the analyzer still works.
      },
    );
  }

  protected async analyze() {
    this.abort = new AbortController();
    this.status.set('streaming');
    this.rawJson.set('');
    this.analysis.set(null);
    this.usage.set(null);
    this.error.set(null);
    this.notice.set(null);
    this.proposal.set(null);
    this.decision.set(null);

    try {
      for await (const event of this.api.analyze(this.ticketText(), this.abort.signal)) {
        switch (event.type) {
          case 'delta':
            this.rawJson.update((s) => s + event.text);
            // No parsing needed here: `draft` is computed from rawJson and updates by itself.
            break;
          case 'result':
            this.analysis.set(event.analysis);
            this.usage.set(event.usage);
            this.status.set('done');
            break;
          case 'error':
            this.error.set(event.message);
            this.status.set('error');
            break;
        }
      }
      if (this.abort.signal.aborted) {
        this.showCancelled();
      } else if (this.status() === 'streaming') {
        this.status.set('idle'); // stream ended without a result
      }
    } catch (err) {
      if (this.abort?.signal.aborted) {
        this.showCancelled();
      } else {
        this.error.set(err instanceof Error ? err.message : String(err));
        this.status.set('error');
      }
    } finally {
      this.abort = null;
    }

    // Only a finished analysis can be proposed for saving.
    if (this.status() === 'done') await this.propose();
  }

  protected cancel() {
    this.abort?.abort();
  }

  private showCancelled() {
    this.status.set('idle');
    this.notice.set(CANCELLED_NOTICE);
  }

  /** Asks the server for a save_ticket proposal. Nothing is saved until the user approves it. */
  private async propose() {
    const analysis = this.analysis();
    if (!analysis) return;
    this.proposing.set(true);
    try {
      const result = await this.api.propose(this.ticketText(), analysis);
      if (result.type === 'tool_proposal') {
        this.proposal.set({ id: result.id, ...result.input });
      } else if (result.type === 'no_tool') {
        this.notice.set(`The model did not propose a save: ${result.text || 'no reply'}`);
      } else {
        this.error.set(result.message);
      }
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.proposing.set(false);
    }
  }

  protected async approve() {
    const proposal = this.proposal();
    if (!proposal) return;
    this.proposing.set(true);
    try {
      const result = await this.api.approve(proposal.id);
      this.saved.update((list) => [result.ticket, ...list]);
      this.proposal.set(null);
      this.decision.set({ tone: 'saved', message: 'Saved ✓', reply: result.reply });
    } catch (err) {
      // The proposal is no longer pending on the server, so it can't be retried from here.
      this.proposal.set(null);
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.proposing.set(false);
    }
  }

  protected async reject() {
    const proposal = this.proposal();
    if (!proposal) return;
    this.proposing.set(true);
    try {
      const result = await this.api.reject(proposal.id);
      this.proposal.set(null);
      this.decision.set({
        tone: 'rejected',
        message: 'Cancelled. This ticket was not saved.',
        reply: result.reply,
      });
    } catch (err) {
      this.proposal.set(null);
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.proposing.set(false);
    }
  }
}
