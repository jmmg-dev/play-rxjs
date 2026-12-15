import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CATEGORIES, getCategory, OPERATOR_CATEGORIES, TOTAL_ITEMS } from '../content/catalog';
import { LANGS } from '../content/model';
import { I18n } from '../core/i18n/i18n.service';
import { TranslatePipe } from '../core/i18n/translate.pipe';
import { Nav } from '../core/nav.service';
import { Seo } from '../core/seo.service';
import { AUTHOR, PAYMENT_METHODS } from '../core/site';
import { Icon } from '../shared/icon';
import { mcpServerSchema } from './mcp-page';

type FlowTone = 'pink' | 'cyan' | 'grad';

interface FlowScene {
  op: string;
  inputs: { y: number; label: string; tone: FlowTone }[];
  balls: { x: number; y: number; label: string; tone: FlowTone }[];
}

@Component({
  selector: 'app-home-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, NgOptimizedImage, Icon, TranslatePipe],
  templateUrl: './home-page.html',
  styleUrl: './home-page.scss',
})
export class HomePage {
  protected readonly i18n = inject(I18n);
  protected readonly nav = inject(Nav);
  private readonly seo = inject(Seo);

  protected readonly operatorCategories = OPERATOR_CATEGORIES;
  protected readonly basics = getCategory('basicConcepts')!;
  protected readonly subjects = getCategory('subjects')!;
  protected readonly realLife = getCategory('realLife')!;
  protected readonly author = AUTHOR;
  protected readonly paymentMethods = PAYMENT_METHODS;
  protected readonly stats = [
    // Every page of the catalog has a live example: operators, concepts, subjects and real cases
    { value: TOTAL_ITEMS, label: 'ui.stats.examples' },
    { value: CATEGORIES.length, label: 'ui.stats.sections' },
    { value: LANGS.length, label: 'ui.stats.languages' },
  ];
  protected readonly features = [
    { key: 'live', icon: 'code' },
    { key: 'visual', icon: 'bolt' },
    { key: 'real', icon: 'rocket' },
  ];
  /**
   * The hero's marble diagrams: three operators, 8s each. Every marble appears when the bar
   * reaches its `x` (time runs left to right, 60 -> 360), and an output marble appears with the
   * input that caused it. The output line (y 278) is shared by all of them.
   */
  protected readonly scenes: FlowScene[] = [
    {
      op: 'merge(a$, b$)',
      inputs: [
        { y: 52, label: 'a$', tone: 'pink' },
        { y: 118, label: 'b$', tone: 'cyan' },
      ],
      balls: [
        { x: 90, y: 52, label: '1', tone: 'pink' },
        { x: 210, y: 52, label: '2', tone: 'pink' },
        { x: 330, y: 52, label: '3', tone: 'pink' },
        { x: 150, y: 118, label: 'a', tone: 'cyan' },
        { x: 270, y: 118, label: 'b', tone: 'cyan' },
        { x: 90, y: 278, label: '1', tone: 'pink' },
        { x: 150, y: 278, label: 'a', tone: 'cyan' },
        { x: 210, y: 278, label: '2', tone: 'pink' },
        { x: 270, y: 278, label: 'b', tone: 'cyan' },
        { x: 330, y: 278, label: '3', tone: 'pink' },
      ],
    },
    {
      op: 'combineLatest([a$, b$])',
      inputs: [
        { y: 52, label: 'a$', tone: 'pink' },
        { y: 118, label: 'b$', tone: 'cyan' },
      ],
      balls: [
        { x: 90, y: 52, label: '1', tone: 'pink' },
        { x: 210, y: 52, label: '2', tone: 'pink' },
        { x: 330, y: 52, label: '3', tone: 'pink' },
        { x: 150, y: 118, label: 'a', tone: 'cyan' },
        { x: 270, y: 118, label: 'b', tone: 'cyan' },
        { x: 150, y: 278, label: '1a', tone: 'grad' },
        { x: 210, y: 278, label: '2a', tone: 'grad' },
        { x: 270, y: 278, label: '2b', tone: 'grad' },
        { x: 330, y: 278, label: '3b', tone: 'grad' },
      ],
    },
    {
      // 1s = 70 of x: B arrives (200) before A's 2 (220), so A's timer is cancelled
      op: 'switchMap(v => timer(0, 1000))',
      inputs: [{ y: 85, label: 'a$', tone: 'pink' }],
      balls: [
        { x: 80, y: 85, label: 'A', tone: 'pink' },
        { x: 200, y: 85, label: 'B', tone: 'cyan' },
        { x: 80, y: 278, label: '0', tone: 'pink' },
        { x: 150, y: 278, label: '1', tone: 'pink' },
        { x: 200, y: 278, label: '0', tone: 'cyan' },
        { x: 270, y: 278, label: '1', tone: 'cyan' },
        { x: 340, y: 278, label: '2', tone: 'cyan' },
      ],
    },
  ];

  constructor() {
    effect(() => {
      const lang = this.i18n.lang();
      this.seo.update({
        title: this.i18n.t('seo.homeTitle'),
        description: this.i18n.t('seo.homeDescription', { count: TOTAL_ITEMS }),
        path: '',
        // The MCP server is part of the site: search engines can show it with the home page
        schema: [mcpServerSchema(lang, this.i18n.t('mcpPage.seoDescription'))],
      });
    });
  }
}
