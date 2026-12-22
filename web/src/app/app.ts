import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SavedTicket, TicketAnalysis, TicketApi, UsageReport } from './ticket-api';

const SAMPLE =
  "Hi, since this morning none of our 40 users can log in - we get 'Error 503'. " +
  'We have a board meeting in 2 hours and need the dashboards. Please help ASAP!';

type Status = 'idle' | 'streaming' | 'done' | 'error';

@Component({
  selector: 'app-root',
  imports: [FormsModule],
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
  protected readonly saved = signal<SavedTicket[]>([]);
  protected readonly isSaved = signal(false);

  protected readonly canAnalyze = computed(
    () => this.status() !== 'streaming' && this.ticketText().trim().length >= 10,
  );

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
    this.isSaved.set(false);

    try {
      for await (const event of this.api.analyze(this.ticketText(), this.abort.signal)) {
        switch (event.type) {
          case 'delta':
            this.rawJson.update((s) => s + event.text);
            // WEEK 1 EXERCISE: parse the incomplete JSON here and fill the card progressively
            // (e.g. show `summary` before `priority` has arrived). Hint: write a tolerant
            // partial-JSON parser, or try the `partial-json` npm package, and compare.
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
      if (this.status() === 'streaming') this.status.set('idle'); // stream ended without a result
    } catch (err) {
      if (this.abort?.signal.aborted) {
        this.status.set('idle');
      } else {
        this.error.set(err instanceof Error ? err.message : String(err));
        this.status.set('error');
      }
    } finally {
      this.abort = null;
    }
  }

  protected cancel() {
    this.abort?.abort();
  }

  /** The human-in-the-loop step: nothing is stored until the user confirms. */
  protected async confirmSave() {
    const analysis = this.analysis();
    if (!analysis) return;
    try {
      const ticket = await this.api.save(this.ticketText(), analysis);
      this.saved.update((list) => [ticket, ...list]);
      this.isSaved.set(true);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }
}
