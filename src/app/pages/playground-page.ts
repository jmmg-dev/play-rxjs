import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../core/i18n/i18n.service';
import { TranslatePipe } from '../core/i18n/translate.pipe';
import { Nav } from '../core/nav.service';
import { Seo } from '../core/seo.service';
import { SITE_NAME } from '../core/site';
import { detectOperators, findOperator, UsedOperator } from '../mcp/detect';
import { codeFragment, codeFromFragment } from '../mcp/share';
import { LiveMarbles } from '../playground/live-marbles';
import { Playground } from '../playground/playground';
import { applyTrace, mainChain, TraceChain, TraceItem, traceViews } from '../playground/trace';
import { Icon } from '../shared/icon';

/** Shown when the page is opened without code in the link. */
export const STARTER_CODE = `import { filter, interval, map, take } from 'rxjs';

// Write or paste your RxJS code and press Run (Ctrl + Enter)
interval(500)
  .pipe(
    filter((n: number) => n % 2 === 0),
    map((n: number) => n * 10),
    take(5),
  )
  .subscribe((value: number) => console.log(value));`;

@Component({
  selector: 'app-playground-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, LiveMarbles, Playground, TranslatePipe],
  templateUrl: './playground-page.html',
  styleUrl: './playground-page.scss',
})
export class PlaygroundPage {
  protected readonly i18n = inject(I18n);
  protected readonly nav = inject(Nav);
  private readonly seo = inject(Seo);

  protected readonly code = signal(STARTER_CODE);
  /** Where the code comes from: the default example, a valid link or a broken link. */
  protected readonly source = signal<'starter' | 'link' | 'invalid'>('starter');
  private readonly edited = signal<string | null>(null);
  protected readonly used = computed(() => detectOperators(this.edited() ?? this.code()));
  protected readonly copied = signal(false);

  /** Pipes traced in the last run: the longest one goes above the code. */
  protected readonly chains = signal<TraceChain[]>([]);
  protected readonly ran = signal(false);
  /** Diagrams to draw: combinations joined with their inputs, inner pipes grouped. */
  private readonly views = computed(() => traceViews(this.chains()));
  protected readonly main = computed(() => mainChain(this.views()));
  protected readonly others = computed(() => this.views().filter((c) => c !== this.main()));
  private readonly playground = viewChild(Playground);

  constructor() {
    effect(() => {
      this.i18n.lang();
      this.seo.update({
        title: `${this.i18n.t('playgroundPage.title')} | ${SITE_NAME}`,
        description: this.i18n.t('playgroundPage.description'),
        path: '/playground',
        // The code comes from whoever shared the link: never index it
        noindex: true,
      });
    });

    // The fragment only exists in the browser (it is never sent to the server)
    afterNextRender(async () => {
      const hash = location.hash;
      const fromLink = await codeFromFragment(hash);
      if (fromLink) {
        this.edited.set(null);
        this.code.set(fromLink);
        this.source.set('link');
      } else if (/[#&]code=/.test(hash)) {
        this.source.set('invalid');
      }
      // Our own example runs by itself so its marbles show at once; code from a link waits
      // for the user to read it and press Run
      if (this.source() !== 'link') this.runCode();
    });
  }

  protected onEdit(code: string): void {
    this.edited.set(code);
  }

  protected runCode(): void {
    void this.playground()?.run();
  }

  protected onTraceReset(): void {
    this.chains.set([]);
    this.ran.set(true);
  }

  protected onTrace(items: TraceItem[]): void {
    this.chains.update((chains) => applyTrace(chains, items));
  }

  /** Replacement page of a deprecated operator. */
  protected replacement(op: UsedOperator): string | undefined {
    const doc = op.deprecated ? findOperator(op.deprecated) : undefined;
    return doc ? this.nav.link(doc.path) : undefined;
  }

  /** Puts the current code in the address bar and copies the link. */
  async copyLink(): Promise<void> {
    const url = `${location.origin}${location.pathname}#${await codeFragment(this.edited() ?? this.code())}`;
    history.replaceState(history.state, '', url);
    await navigator.clipboard?.writeText(url);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 2500);
  }
}
