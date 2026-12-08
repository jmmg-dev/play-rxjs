import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { I18n } from '../core/i18n/i18n.service';
import { MCP_CLIENTS, MCP_TOOLS, MCP_URL, McpPage } from './mcp-page';

describe('McpPage', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const render = async (lang: 'en' | 'es') => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    await TestBed.inject(I18n).use(lang);
    const fixture = TestBed.createComponent(McpPage);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  };

  it('is indexable, with its canonical and a SoftwareApplication schema', async () => {
    await render('es');
    const doc = TestBed.inject(DOCUMENT);
    expect(doc.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://playrxjs.com/es/mcp',
    );
    expect(
      doc.head.querySelector('meta[name="robots"]')?.getAttribute('content') ?? '',
    ).not.toContain('noindex');
    const graph = JSON.parse(doc.head.querySelector('script#ld-json')!.textContent!)['@graph'];
    expect(graph.some((n: { '@type': string }) => n['@type'] === 'SoftwareApplication')).toBe(true);
  });

  it('explains how to install it in every client with the endpoint', async () => {
    const { el } = await render('en');
    expect(MCP_URL).toBe('https://playrxjs.com/mcp');
    expect(el.querySelectorAll('h1')).toHaveLength(1);
    expect(el.querySelector('.mcp__endpoint code')?.textContent).toBe(MCP_URL);
    const snippets = [...el.querySelectorAll('.mcp__code code')].map((c) => c.textContent);
    expect(snippets).toEqual(MCP_CLIENTS.map((c) => c.code));
    expect(snippets[0]).toBe('claude mcp add --transport http play-rxjs https://playrxjs.com/mcp');
    expect(JSON.parse(snippets[3]!).servers['play-rxjs']).toEqual({ type: 'http', url: MCP_URL });
  });

  it('lists the tools, without client-specific commands', async () => {
    const { el } = await render('en');
    for (const tool of MCP_TOOLS) expect(el.textContent).toContain(tool);
    expect(el.textContent).not.toContain('/mcp__');
    expect(el.querySelector('a[href="/en/playground"]')).not.toBeNull();
  });

  it('copies a snippet and announces it for a moment', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const { el, fixture } = await render('es');
    vi.useFakeTimers();
    el.querySelector<HTMLButtonElement>('.mcp__copy')!.click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith(MCP_CLIENTS[0].code));
    fixture.detectChanges();
    expect(el.querySelector('[aria-live]')?.textContent?.trim()).not.toBe('');
    vi.advanceTimersByTime(2500);
    fixture.detectChanges();
    expect(el.querySelector('[aria-live]')?.textContent?.trim()).toBe('');
  });
});
