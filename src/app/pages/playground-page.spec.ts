import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { I18n } from '../core/i18n/i18n.service';
import { codeFragment, codeFromFragment } from '../mcp/share';
import { PlaygroundPage, STARTER_CODE } from './playground-page';

class NoopObserver {
  observe() {
    // Diagrams never scroll into view in jsdom
  }
  disconnect() {
    // Nothing to release
  }
}

describe('PlaygroundPage', () => {
  beforeEach(() => vi.stubGlobal('IntersectionObserver', NoopObserver));
  afterEach(() => {
    vi.unstubAllGlobals();
    history.replaceState(null, '', '/');
  });

  const render = async (hash = '') => {
    history.replaceState(null, '', `/en/playground${hash}`);
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    await TestBed.inject(I18n).use('en');
    const fixture = TestBed.createComponent(PlaygroundPage);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  };
  const chips = (el: HTMLElement) =>
    [...el.querySelectorAll('.pgp__chips a.chip')].map((a) => a.textContent);
  const code = (el: HTMLElement) => el.querySelector('app-playground')?.textContent ?? '';

  it('is not indexed, because the code comes from whoever shared the link', async () => {
    await render();
    const doc = TestBed.inject(DOCUMENT);
    expect(doc.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain(
      'noindex',
    );
  });

  it('starts with the example and the operators it uses, with their diagrams', async () => {
    const { el, fixture } = await render();
    expect(el.querySelector('.callout')).toBeNull();
    expect(code(el)).toContain('interval(500)');
    expect(chips(el)).toEqual(['filter', 'interval', 'map', 'take']);
    expect(el.querySelector('a.chip')?.getAttribute('href')).toBe('/en/operators/filtering/filter');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelectorAll('app-marble-diagram').length).toBeGreaterThan(0);
    });
    expect(el.querySelector('.pgp__mcp a')?.getAttribute('href')).toBe('/en/mcp');
  });

  it('loads the code of the link and warns where it comes from', async () => {
    const shared = `import { pluck } from 'rxjs';\nsource$.pipe(pluck('name'));`;
    const { el, fixture } = await render(`#${await codeFragment(shared)}`);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('.callout')?.textContent).toMatch(/link/i);
    });
    expect(code(el)).toContain(`pluck('name')`);
    expect(chips(el)).toEqual(['pluck']);
    expect(el.querySelector('.badge--deprecated')).not.toBeNull();
    expect(el.querySelector('.pgp__deprecated a')?.getAttribute('href')).toBe(
      '/en/operators/transformation/map',
    );
  });

  it('warns when the link is broken and keeps the example', async () => {
    const { el, fixture } = await render('#code=broken');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('.callout')).not.toBeNull();
    });
    expect(code(el)).toContain('interval(500)');
  });

  it('follows the edits and copies a link with the current code', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const { el, fixture } = await render();
    const edited = `import { of, scan } from 'rxjs';\nof(1, 2).pipe(scan((a, b) => a + b)).subscribe();`;
    fixture.debugElement
      .query((d) => d.name === 'app-playground')
      .triggerEventHandler('codeChange', edited);
    fixture.detectChanges();
    expect(chips(el)).toEqual(['of', 'scan']);

    el.querySelector<HTMLButtonElement>('.pgp__playground-head button')!.click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalled());
    const url = writeText.mock.calls[0][0] as string;
    expect(url.startsWith(`${location.origin}/en/playground#code=`)).toBe(true);
    expect(location.hash).toBe(new URL(url).hash);
    expect(await codeFromFragment(location.hash)).toBe(edited);
    fixture.detectChanges();
    expect(el.querySelector('[aria-live]')?.textContent?.trim()).not.toBe('');
  });

  it('exports the starter code', () => {
    expect(STARTER_CODE).toContain("from 'rxjs'");
  });
});
