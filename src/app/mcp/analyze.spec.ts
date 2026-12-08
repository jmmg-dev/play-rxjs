import { analyzeCode } from './analyze';

const rules = (code: string) => analyzeCode(code, 'en').map((f) => f.rule);

describe('analyzeCode', () => {
  describe('deprecated APIs', () => {
    it('flags deprecated operators imported from rxjs with their replacement and links', () => {
      const [finding] = analyzeCode(
        `import { pluck } from 'rxjs/operators';\nsource$.pipe(pluck('name'));`,
        'es',
      );
      expect(finding).toMatchObject({
        rule: 'deprecated-operator',
        kind: 'deprecated',
        severity: 'warning',
        line: 2,
        snippet: `source$.pipe(pluck('name'));`,
        suggestion: 'Usa map en su lugar.',
      });
      expect(finding.message).toContain('obsoleto');
      expect(finding.docs[0].url).toBe(
        'https://playrxjs.com/es/operators/transformation/map?ref=mcp',
      );
    });

    it('trusts snippets without imports but not names imported from elsewhere', () => {
      expect(rules(`source$.pipe(pluck('name'));`)).toEqual(['deprecated-operator']);
      expect(
        rules(`import { of } from 'rxjs';\nimport { pluck } from 'lodash';\npluck(x, 'a');`),
      ).toEqual([]);
      expect(rules(`obj.pluck('a');`)).toEqual([]);
    });

    it('flags toPromise()', () => {
      expect(rules(`const value = await source$.toPromise();`)).toEqual(['to-promise']);
    });

    it('flags subscribe with several callbacks, not with an observer', () => {
      expect(rules(`of(1).subscribe((v) => v, (e) => e);`)).toEqual(['subscribe-callbacks']);
      expect(rules(`of(1).subscribe({ next: (v) => v, error: (e) => e });`)).toEqual([]);
    });

    it('flags throwError with a value, not with a factory', () => {
      expect(rules(`throwError(new Error('x'));`)).toEqual(['throw-error-value']);
      expect(rules(`throwError(() => new Error('x'));`)).toEqual([]);
      expect(rules(`throwError(function () { return 1; });`)).toEqual([]);
    });

    it('flags combineLatest and forkJoin with separate arguments', () => {
      expect(rules(`combineLatest(a$, b$);`)).toEqual(['rest-arguments']);
      expect(rules(`forkJoin(a$, b$);`)).toEqual(['rest-arguments']);
      expect(rules(`combineLatest([a$, b$]);`)).toEqual([]);
      expect(rules(`forkJoin({ a: a$, b: b$ });`)).toEqual([]);
    });
  });

  describe('problems', () => {
    it('flags nested subscribe once, on the inner call', () => {
      const findings = analyzeCode(
        `route.params.subscribe((p) => {\n  http.get(p.id).subscribe((d) => console.log(d));\n});`,
        'en',
      );
      expect(findings.map((f) => [f.rule, f.line])).toEqual([['nested-subscribe', 2]]);
      expect(findings[0].severity).toBe('error');
    });

    it('flags subscribe inside loops and forEach', () => {
      expect(rules(`for (const id of ids) { load(id).subscribe(); }`)).toEqual([
        'subscribe-in-loop',
      ]);
      expect(rules(`ids.forEach((id) => load(id).subscribe());`)).toEqual(['subscribe-in-loop']);
      expect(rules(`while (more) { load().subscribe(); }`)).toEqual(['subscribe-in-loop']);
    });

    it('flags subscriptions in classes that are never cancelled', () => {
      const code = `class Cmp {
  ngOnInit() {
    interval(1000).subscribe((n) => (this.n = n));
  }
}`;
      expect(rules(code)).toEqual(['missing-unsubscribe']);
    });

    it('accepts subscriptions that are limited, kept, added or http calls', () => {
      const code = `class Cmp {
  sub = new Subscription();
  ngOnInit() {
    interval(1000).pipe(takeUntilDestroyed(this.ref)).subscribe();
    interval(1000).pipe(take(3)).subscribe();
    this.timer = interval(1000).subscribe();
    const s = interval(1000).subscribe();
    this.sub.add(interval(1000).subscribe());
    this.http.get('/api').subscribe();
  }
}`;
      expect(rules(code)).toEqual([]);
      expect(rules(`interval(1000).subscribe();`)).toEqual([]);
    });

    it('flags shareReplay without refCount: true', () => {
      expect(rules(`source$.pipe(shareReplay(1));`)).toEqual(['share-replay-refcount']);
      expect(rules(`source$.pipe(shareReplay({ bufferSize: 1, refCount: false }));`)).toEqual([
        'share-replay-refcount',
      ]);
      expect(rules(`source$.pipe(shareReplay({ bufferSize: 1, refCount: true }));`)).toEqual([]);
    });

    it('flags mergeMap after debounceTime in a search', () => {
      const findings = analyzeCode(
        `term$.pipe(\n  debounceTime(300),\n  mergeMap((t) => search(t)),\n);`,
        'en',
      );
      expect(findings.map((f) => [f.rule, f.line])).toEqual([['search-merge-map', 3]]);
      expect(rules(`term$.pipe(debounceTime(300), switchMap((t) => search(t)));`)).toEqual([]);
      expect(rules(`ids$.pipe(mergeMap((t) => load(t)), debounceTime(300));`)).toEqual([]);
    });

    it('flags operators that wait for an endless source to complete', () => {
      const [finding] = analyzeCode(`interval(100).pipe(toArray()).subscribe();`, 'en');
      expect(finding.rule).toBe('never-completes');
      expect(finding.message).toContain('toArray only emits when the source completes');
      expect(finding.message).toContain('interval never completes');
      expect(rules(`timer(0, 100).pipe(reduce((a, b) => a + b)).subscribe();`)).toEqual([
        'never-completes',
      ]);
      expect(rules(`interval(100).pipe(take(5), toArray()).subscribe();`)).toEqual([]);
      expect(rules(`timer(100).pipe(toArray()).subscribe();`)).toEqual([]);
      expect(rules(`of(1, 2).pipe(toArray()).subscribe();`)).toEqual([]);
    });
  });

  it('sorts findings by line and finds nothing in clean code', () => {
    const lines = analyzeCode(
      `combineLatest(a$, b$);\nthrowError('x');\nsource$.toPromise();`,
      'en',
    ).map((f) => f.line);
    expect(lines).toEqual([1, 2, 3]);
    expect(
      rules(
        `import { of, map } from 'rxjs';\nof(1).pipe(map((n) => n * 2)).subscribe(console.log);`,
      ),
    ).toEqual([]);
  });
});
