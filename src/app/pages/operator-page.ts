import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { FLAT_ITEMS, getCategory } from '../content/catalog';
import { CategoryKey, ExampleDef, OperatorParam } from '../content/model';
import { firstParagraph, stripHtml, truncate } from '../core/html';
import { I18n } from '../core/i18n/i18n.service';
import { TranslatePipe } from '../core/i18n/translate.pipe';
import { Nav } from '../core/nav.service';
import { Crumb, Seo } from '../core/seo.service';
import { SITE_NAME } from '../core/site';
import { LiveMarbles } from '../playground/live-marbles';
import { LiveTrace } from '../playground/live-trace';
import { Playground } from '../playground/playground';
import { Breadcrumbs } from '../shared/breadcrumbs';
import { Icon } from '../shared/icon';

@Component({
  selector: 'app-operator-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, Breadcrumbs, LiveMarbles, Playground, TranslatePipe],
  templateUrl: './operator-page.html',
  styleUrl: './operator-page.scss',
})
export class OperatorPage {
  readonly category = input.required<CategoryKey>();
  readonly id = input.required<string>();
  readonly example = input<ExampleDef>();

  /**
   * Marbles of the example's last run. A new state for every operator: the page is reused when
   * moving to another one, and an example that waits for its buttons never resets it
   */
  protected readonly trace = computed(() => {
    this.key();
    return new LiveTrace();
  });
  /** The example runs as the page loads, unless it needs its buttons. */
  protected readonly autoRuns = computed(() => !!this.example() && !this.example()?.ui?.length);

  protected readonly i18n = inject(I18n);
  protected readonly nav = inject(Nav);
  private readonly seo = inject(Seo);

  protected readonly cat = computed(() => getCategory(this.category())!);
  protected readonly item = computed(() => this.cat().items.find((i) => i.id === this.id())!);
  protected readonly key = computed(() => `${this.category()}.${this.id()}`);
  protected readonly isCode = computed(() => ['operators', 'subjects'].includes(this.cat().group));
  /** What can be passed to it, with its default value and what it does (when it takes any). */
  protected readonly params = computed(() => {
    this.i18n.lang();
    return this.i18n.value<OperatorParam[]>(`${this.key()}.params`) ?? [];
  });

  private readonly position = computed(() =>
    FLAT_ITEMS.findIndex((e) => e.category.key === this.category() && e.item.id === this.id()),
  );
  protected readonly prev = computed(() => FLAT_ITEMS[this.position() - 1]);
  protected readonly next = computed(() => FLAT_ITEMS[this.position() + 1]);
  protected readonly siblings = computed(() => this.cat().items.filter((i) => i.id !== this.id()));

  protected readonly crumbs = computed<Crumb[]>(() => {
    this.i18n.lang();
    const cat = this.cat();
    return [
      { name: this.i18n.t('ui.home'), path: '' },
      { name: this.i18n.t(`${cat.key}.title`), path: `/${cat.path}` },
      { name: this.i18n.t(`${this.key()}.title`), path: `/${cat.path}/${this.id()}` },
    ];
  });

  /** The parameters table: the same element is reused from one operator to the next. */
  private readonly paramsBox = viewChild<ElementRef<HTMLDetailsElement>>('paramsBox');

  constructor() {
    // Every operator starts with its parameters collapsed, even if the previous one had them open
    effect(() => {
      this.key();
      const box = untracked(this.paramsBox)?.nativeElement;
      if (box) box.open = false;
    });
    effect(() => {
      const cat = this.cat();
      const lang = this.i18n.lang();
      const name = this.i18n.t(`${this.key()}.title`);
      const categoryTitle = this.i18n.t(`${cat.key}.title`);
      const description = truncate(
        stripHtml(firstParagraph(this.i18n.t(`${this.key()}.description`))),
      );
      const code = this.example()?.code;
      this.seo.update({
        title: `${name} · ${categoryTitle} | ${SITE_NAME}`,
        description,
        path: `/${cat.path}/${this.id()}`,
        type: 'article',
        breadcrumbs: this.crumbs(),
        schema: code
          ? [
              {
                '@type': 'SoftwareSourceCode',
                name: `${name} — RxJS example`,
                programmingLanguage: 'TypeScript',
                codeSampleType: 'code snippet',
                runtimePlatform: 'RxJS 7',
                inLanguage: lang,
                text: code,
              },
            ]
          : [],
      });
    });
  }
}
