import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { loadMarble } from '../content/catalog';
import { MarbleData } from '../content/model';
import { I18n } from '../core/i18n/i18n.service';
import { TranslatePipe } from '../core/i18n/translate.pipe';
import { Nav } from '../core/nav.service';
import { Seo } from '../core/seo.service';
import { SITE_NAME } from '../core/site';
import { detectOperators, findOperator, UsedOperator } from '../mcp/detect';
import { codeFragment, codeFromFragment } from '../mcp/share';
import { Playground } from '../playground/playground';
import { Icon } from '../shared/icon';
import { MarbleDiagram } from '../shared/marble-diagram';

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

/** Marble diagrams shown at most (one per operator used, in order of appearance). */
const MAX_MARBLES = 6;

@Component({
  selector: 'app-playground-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, MarbleDiagram, Playground, TranslatePipe],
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
  private readonly usedKey = computed(() =>
    this.used()
      .map((o) => o.id)
      .join(','),
  );
  protected readonly marbles = signal<{ op: UsedOperator; data: MarbleData }[]>([]);
  protected readonly copied = signal(false);

  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));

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

    // Diagrams of the operators used, reloaded only when that list changes (not on every key)
    effect(() => {
      this.usedKey();
      const used = untracked(this.used).slice(0, MAX_MARBLES);
      void Promise.all(
        used.map(async (op) => ({ op, data: await loadMarble(op.category, op.id) })),
      ).then((list) => {
        if (this.destroyed || this.usedKey() !== used.map((o) => o.id).join(',')) return;
        this.marbles.set(list.filter((m): m is { op: UsedOperator; data: MarbleData } => !!m.data));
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
    });
  }

  protected onEdit(code: string): void {
    this.edited.set(code);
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
