import { DOCUMENT } from '@angular/common';
import { afterNextRender, ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TOTAL_ITEMS } from '../content/catalog';
import { I18n } from '../core/i18n/i18n.service';
import { TranslatePipe } from '../core/i18n/translate.pipe';
import { Seo } from '../core/seo.service';
import { SITE_NAME } from '../core/site';

/** The questions, by section. Their texts are in `faqPage.items.<id>` (q, a). */
export const FAQ_SECTIONS = [
  { id: 'site', items: ['what', 'official', 'version', 'deprecated', 'ownCode'] },
  {
    id: 'marbles',
    items: [
      'read',
      'generated',
      'several',
      'runs',
      'more',
      'sameInstant',
      'scroll',
      'limits',
      'details',
    ],
  },
  { id: 'security', items: ['where', 'links', 'warning', 'cookies'] },
  { id: 'mcp', items: ['mcpWhat', 'mcpClients', 'mcpFree', 'mcpCode', 'mcpFiles'] },
  { id: 'project', items: ['who', 'support'] },
] as const;

/** Answers are HTML: the plain text, for the structured data. */
const plain = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

@Component({
  selector: 'app-faq-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe],
  templateUrl: './faq-page.html',
  styleUrl: './faq-page.scss',
})
export class FaqPage {
  protected readonly i18n = inject(I18n);
  private readonly seo = inject(Seo);
  private readonly doc = inject(DOCUMENT);

  protected readonly sections = FAQ_SECTIONS;
  protected readonly params = { examples: TOTAL_ITEMS };

  constructor() {
    effect(() => {
      this.i18n.lang();
      this.seo.update({
        title: `${this.i18n.t('faqPage.seoTitle')} | ${SITE_NAME}`,
        description: this.i18n.t('faqPage.seoDescription'),
        path: '/faq',
        schema: [
          {
            '@type': 'FAQPage',
            mainEntity: FAQ_SECTIONS.flatMap((s) => s.items).map((id) => ({
              '@type': 'Question',
              name: this.i18n.t(`faqPage.items.${id}.q`),
              acceptedAnswer: {
                '@type': 'Answer',
                text: plain(this.i18n.t(`faqPage.items.${id}.a`, this.params)),
              },
            })),
          },
        ],
      });
    });
    // A link to one question (/faq#scroll) opens it
    afterNextRender(() => {
      const id = decodeURIComponent(this.doc.defaultView?.location.hash.slice(1) ?? '');
      const target = id ? this.doc.getElementById(id) : null;
      if (target instanceof HTMLDetailsElement) {
        target.open = true;
        target.scrollIntoView({ block: 'start' });
      }
    });
  }
}
