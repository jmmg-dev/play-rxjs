import { computed, effect, inject, Injectable, PLATFORM_ID, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { LANGS, Lang } from '../content/model';
import { I18n } from './i18n/i18n.service';

/**
 * Whether the sidebar is collapsed is kept in a cookie (not in localStorage) so that a script in
 * the <head> of index.html can read it before the first paint: it sets COLLAPSED_CLASS on <html>
 * and the page shows the menu as it was left, with no jump when the app starts. Keep the name
 * and the class in sync with that script.
 */
export const COLLAPSED_COOKIE = 'prx_sidebar';
export const COLLAPSED_CLASS = 'sidebar-collapsed';
/** Where it was kept before: moved to the cookie once. */
const OLD_KEY = 'playrxjs.sidebarCollapsed';

function readCollapsed(): boolean {
  if (new RegExp('(?:^|; )' + COLLAPSED_COOKIE + '=1').test(document.cookie)) return true;
  try {
    const old = localStorage.getItem(OLD_KEY);
    localStorage.removeItem(OLD_KEY);
    return old === '1';
  } catch {
    // localStorage can be missing or blocked (private modes)
    return false;
  }
}

function writeCollapsed(collapsed: boolean): void {
  document.documentElement.classList.toggle(COLLAPSED_CLASS, collapsed);
  // A year; only read by this site's pages (never needed by the server)
  document.cookie = `${COLLAPSED_COOKIE}=${collapsed ? 1 : 0}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

@Injectable({ providedIn: 'root' })
export class Nav {
  private readonly router = inject(Router);
  private readonly i18n = inject(I18n);

  readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /** Current path without language prefix, query or fragment ('' on home). */
  readonly restPath = computed(() => {
    const path = this.url().split(/[?#]/)[0];
    const [, first, ...rest] = path.split('/');
    const tail = (LANGS as readonly string[]).includes(first) ? rest : [first, ...rest];
    const joined = tail.filter(Boolean).join('/');
    return joined ? `/${joined}` : '';
  });

  readonly drawerOpen = signal(false);
  readonly searchOpen = signal(false);
  /** Desktop sidebar reduced to its icons; remembered in this browser (a cookie). */
  readonly sidebarCollapsed = signal(false);

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    this.sidebarCollapsed.set(readCollapsed());
    effect(() => writeCollapsed(this.sidebarCollapsed()));
  }

  link(path = '', lang: Lang = this.i18n.lang()): string {
    return `/${lang}${path ? (path.startsWith('/') ? path : `/${path}`) : ''}`;
  }
}
