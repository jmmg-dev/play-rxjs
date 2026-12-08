import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Lang } from '../content/model';
import { I18n } from '../core/i18n/i18n.service';
import { TranslatePipe } from '../core/i18n/translate.pipe';
import { Nav } from '../core/nav.service';
import { Seo } from '../core/seo.service';
import { SITE_NAME, SITE_URL } from '../core/site';
import { Icon } from '../shared/icon';

export const MCP_URL = `${SITE_URL}/mcp`;

/** How to add the server to each client (the snippets are the same in every language). */
export const MCP_CLIENTS = [
  { id: 'claudeCode', code: `claude mcp add --transport http play-rxjs ${MCP_URL}` },
  { id: 'claude', code: MCP_URL },
  {
    id: 'cursor',
    code: JSON.stringify({ mcpServers: { 'play-rxjs': { url: MCP_URL } } }, null, 2),
  },
  {
    id: 'vscode',
    code: JSON.stringify({ servers: { 'play-rxjs': { type: 'http', url: MCP_URL } } }, null, 2),
  },
] as const;

/** The MCP server as a schema.org SoftwareApplication (on its page and on the home page). */
export function mcpServerSchema(lang: Lang, description: string): Record<string, unknown> {
  return {
    '@type': 'SoftwareApplication',
    '@id': `${SITE_URL}/mcp#app`,
    name: 'Play RxJS MCP server',
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'Any',
    url: `${SITE_URL}/${lang}/mcp`,
    description,
    inLanguage: lang,
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
    author: { '@id': `${SITE_URL}/#author` },
  };
}

export const MCP_TOOLS = ['find_operators', 'analyze_code', 'playground_link', 'get_operator'];

@Component({
  selector: 'app-mcp-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, TranslatePipe],
  templateUrl: './mcp-page.html',
  styleUrl: './mcp-page.scss',
})
export class McpPage {
  protected readonly i18n = inject(I18n);
  protected readonly nav = inject(Nav);
  private readonly seo = inject(Seo);

  protected readonly url = MCP_URL;
  protected readonly clients = MCP_CLIENTS;
  protected readonly tools = MCP_TOOLS;
  protected readonly features = [
    { key: 'find', icon: 'search' },
    { key: 'review', icon: 'shield' },
    { key: 'playground', icon: 'bolt' },
  ];
  protected readonly examples = [0, 1, 2];
  /** Id of the snippet that was just copied (for the button label). */
  protected readonly copied = signal<string | null>(null);

  constructor() {
    effect(() => {
      const lang = this.i18n.lang();
      this.seo.update({
        title: `${this.i18n.t('mcpPage.seoTitle')} | ${SITE_NAME}`,
        description: this.i18n.t('mcpPage.seoDescription'),
        path: '/mcp',
        schema: [mcpServerSchema(lang, this.i18n.t('mcpPage.seoDescription'))],
      });
    });
  }

  async copy(id: string, text: string): Promise<void> {
    await navigator.clipboard?.writeText(text);
    this.copied.set(id);
    setTimeout(() => {
      if (this.copied() === id) this.copied.set(null);
    }, 2500);
  }
}
