import {
  Component,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AnswerApi, type AnswerResult, splitAnswer, splitSources } from './answer-api';

type TurnStatus = 'streaming' | 'done' | 'stopped' | 'error';

/** One question and its answer. Each question is sent on its own: the API is single-turn. */
interface Turn {
  question: string;
  status: TurnStatus;
  answer: string;
  result: AnswerResult | null;
  error: string | null;
  /** Whether this answer's sections list is open. */
  sectionsOpen: boolean;
  /** The section a citation marker last pointed at, highlighted in the list. */
  focusId: string | null;
}

const MIN_QUESTION = 3;

/** A round button in the corner that opens a chat with the help center. */
@Component({
  selector: 'app-help-chat',
  imports: [FormsModule],
  templateUrl: './help-chat.html',
  styleUrl: './help-chat.scss',
})
export class HelpChat {
  private readonly api = inject(AnswerApi);
  private abort: AbortController | null = null;
  private readonly log = viewChild<ElementRef<HTMLElement>>('log');
  private readonly input = viewChild<ElementRef<HTMLTextAreaElement>>('input');

  protected readonly splitSources = splitSources;
  protected readonly splitAnswer = splitAnswer;
  protected readonly open = signal(false);
  protected readonly turns = signal<Turn[]>([]);
  protected readonly draft = signal('');
  protected readonly busy = computed(() => this.turns().at(-1)?.status === 'streaming');
  protected readonly canSend = computed(
    () => !this.busy() && this.draft().trim().length >= MIN_QUESTION,
  );

  constructor() {
    // Keep the newest message in view, and focus the input when the chat opens.
    effect(() => {
      this.turns();
      queueMicrotask(() => {
        const el = this.log()?.nativeElement;
        if (el) el.scrollTop = el.scrollHeight;
      });
    });
    effect(() => {
      if (this.open()) queueMicrotask(() => this.input()?.nativeElement.focus());
    });
  }

  @HostListener('document:keydown.escape')
  protected close() {
    this.open.set(false);
  }

  protected toggle() {
    this.open.update((o) => !o);
  }

  /** Enter sends; Shift+Enter starts a new line. */
  protected onEnter(event: Event) {
    const e = event as KeyboardEvent;
    if (e.shiftKey) return;
    e.preventDefault();
    void this.ask();
  }

  protected async ask() {
    const question = this.draft().trim();
    if (!this.canSend() || question.length < MIN_QUESTION) return;

    const index = this.turns().length;
    this.turns.update((list) => [
      ...list,
      {
        question,
        status: 'streaming',
        answer: '',
        result: null,
        error: null,
        sectionsOpen: false,
        focusId: null,
      },
    ]);
    this.draft.set('');

    const controller = new AbortController();
    this.abort = controller;
    try {
      for await (const event of this.api.ask(question, controller.signal)) {
        switch (event.type) {
          case 'delta':
            this.patch(index, (t) => ({ answer: t.answer + event.text }));
            break;
          case 'result':
            this.patch(index, () => ({
              status: 'done',
              answer: event.answer,
              result: { answer: event.answer, citations: event.citations, sources: event.sources },
            }));
            break;
          case 'error':
            this.patch(index, () => ({ status: 'error', error: event.message }));
            break;
        }
      }
      if (controller.signal.aborted) {
        this.patch(index, () => ({ status: 'stopped' }));
      } else if (this.turns()[index].status === 'streaming') {
        this.patch(index, () => ({ status: 'error', error: 'The answer ended without a result.' }));
      }
    } catch (err) {
      if (controller.signal.aborted) {
        this.patch(index, () => ({ status: 'stopped' }));
      } else {
        this.patch(index, () => ({
          status: 'error',
          error: err instanceof Error ? err.message : String(err),
        }));
      }
    } finally {
      this.abort = null;
    }
  }

  protected stop() {
    this.abort?.abort();
  }

  /** The ids of the sections the model was shown, in rank order. */
  protected shownIds(result: AnswerResult): string[] {
    return result.sources.map((s) => s.id);
  }

  /** A citation marker was clicked: open the sections list and bring that section into view. */
  protected showSection(index: number, id: string) {
    this.patch(index, () => ({ sectionsOpen: true, focusId: id }));
    // Wait for the list to render, then scroll. Also runs after the effect that scrolls to the end.
    setTimeout(() => {
      this.log()
        ?.nativeElement.querySelector<HTMLElement>(`#src-${index}-${id}`)
        ?.scrollIntoView({ block: 'nearest' });
    });
  }

  /** Keeps the state in step when the reader opens or closes the list by hand. */
  protected setSectionsOpen(index: number, open: boolean) {
    this.patch(index, () => ({ sectionsOpen: open }));
  }

  private patch(index: number, change: (turn: Turn) => Partial<Turn>) {
    this.turns.update((list) =>
      list.map((turn, i) => (i === index ? { ...turn, ...change(turn) } : turn)),
    );
  }
}
