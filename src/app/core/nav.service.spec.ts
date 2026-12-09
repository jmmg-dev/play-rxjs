import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { I18n } from './i18n/i18n.service';
import { Nav } from './nav.service';

@Component({ template: '' })
class Blank {}

describe('Nav', () => {
  let nav: Nav;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', component: Blank }])],
    });
    nav = TestBed.inject(Nav);
    router = TestBed.inject(Router);
  });

  it('builds links with the current language prefix', async () => {
    expect(nav.link()).toBe('/en');
    expect(nav.link('operators/filtering')).toBe('/en/operators/filtering');
    expect(nav.link('/subjects')).toBe('/en/subjects');
    await TestBed.inject(I18n).use('es');
    expect(nav.link('subjects')).toBe('/es/subjects');
    expect(nav.link('subjects', 'en')).toBe('/en/subjects');
  });

  it('exposes the path without the language, query or fragment', async () => {
    await router.navigateByUrl('/es/operators/filtering/filter?x=1#top');
    expect(nav.url()).toBe('/es/operators/filtering/filter?x=1#top');
    expect(nav.restPath()).toBe('/operators/filtering/filter');
  });

  it('returns an empty path on the home page', async () => {
    await router.navigateByUrl('/en');
    expect(nav.restPath()).toBe('');
  });

  it('keeps the first segment when it is not a language', async () => {
    await router.navigateByUrl('/unknown/page');
    expect(nav.restPath()).toBe('/unknown/page');
  });

  it('starts with the drawer and the search closed', () => {
    expect(nav.drawerOpen()).toBe(false);
    expect(nav.searchOpen()).toBe(false);
  });

  const clearCookie = () => (document.cookie = 'prx_sidebar=; Path=/; Max-Age=0');
  const restart = () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    return TestBed.inject(Nav);
  };
  afterEach(() => {
    clearCookie();
    document.documentElement.classList.remove('sidebar-collapsed');
  });

  it('remembers in a cookie whether the sidebar is collapsed, and marks <html> with it', () => {
    expect(nav.sidebarCollapsed()).toBe(false);
    nav.sidebarCollapsed.set(true);
    TestBed.tick();
    // The cookie is what the script in index.html reads before the first paint
    expect(document.cookie).toContain('prx_sidebar=1');
    expect(document.documentElement.classList).toContain('sidebar-collapsed');
    // A new visit starts as it was left
    expect(restart().sidebarCollapsed()).toBe(true);
    nav = TestBed.inject(Nav);
    nav.sidebarCollapsed.set(false);
    TestBed.tick();
    expect(document.cookie).toContain('prx_sidebar=0');
    expect(document.documentElement.classList).not.toContain('sidebar-collapsed');
  });

  it('moves what was kept in localStorage to the cookie', () => {
    localStorage.setItem('playrxjs.sidebarCollapsed', '1');
    const fresh = restart();
    expect(fresh.sidebarCollapsed()).toBe(true);
    expect(localStorage.getItem('playrxjs.sidebarCollapsed')).toBeNull();
    TestBed.tick();
    expect(document.cookie).toContain('prx_sidebar=1');
  });

  it('still works when the browser blocks the storage', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const fresh = restart();
    expect(fresh.sidebarCollapsed()).toBe(false);
    fresh.sidebarCollapsed.set(true);
    expect(() => TestBed.tick()).not.toThrow();
    get.mockRestore();
  });
});
