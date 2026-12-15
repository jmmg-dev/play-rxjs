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

    it('accepts subscriptions that are limited, kept or added and cancelled, or http calls', () => {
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
  ngOnDestroy() {
    this.timer.unsubscribe();
    this.sub.unsubscribe();
  }
}`;
      expect(rules(code)).toEqual([]);
      // Outside a component (a plain script) nothing has to be cancelled
      expect(rules(`interval(1000).subscribe();`)).toEqual([]);
    });

    it('flags kept or added subscriptions that are never unsubscribed', () => {
      expect(rules(`class C { ngOnInit() { this.t = interval(1).subscribe(); } }`)).toEqual([
        'missing-unsubscribe',
      ]);
      expect(rules(`class C { ngOnInit() { this.sub.add(interval(1).subscribe()); } }`)).toEqual([
        'missing-unsubscribe',
      ]);
    });

    describe('subscriptions never cancelled, whatever is piped before subscribe()', () => {
      it.each([
        [
          'route.params + switchMap',
          'ngOnInit() { this.route.params.pipe(switchMap(p => this.api.get(p.id))).subscribe(d => this.d = d); }',
          'route.params',
        ],
        [
          'fromEvent + several operators',
          "ngOnInit() { fromEvent(this.input, 'input').pipe(map(e => e), debounceTime(300), switchMap(q => this.http.get(q))).subscribe(r => this.r = r); }",
          'fromEvent',
        ],
        ['interval', 'ngOnInit() { interval(1000).subscribe(n => this.n = n); }', 'interval'],
        [
          'router.events in the constructor',
          'constructor(private router: Router) { this.router.events.pipe(filter(Boolean)).subscribe(); }',
          'router.events',
        ],
        [
          'a declared Subject',
          'class C { s = new Subject<number>(); load() { this.s.asObservable().pipe(map((x) => x)).subscribe(); } }',
          's',
        ],
        [
          'store.select',
          'class C { ngOnInit() { this.store.select(sel).subscribe(); } }',
          'store.select',
        ],
        [
          'store.pipe(select())',
          'class C { ngOnInit() { this.store.pipe(select(sel)).subscribe(); } }',
          'store.select',
        ],
        [
          'valueChanges',
          'class C { ngOnInit() { this.form.get("q")!.valueChanges.pipe(debounceTime(1)).subscribe(); } }',
          'form.get("q").valueChanges',
        ],
        ['a property ending in $', 'class C { ngOnInit() { this.items$.subscribe(); } }', 'items$'],
        ['timer with a period', 'class C { ngOnInit() { timer(0, 1000).subscribe(); } }', 'timer'],
        ['new Subject()', 'class C { ngOnInit() { new Subject().subscribe(); } }', 'Subject'],
      ])('%s → warning', (_, code, source) => {
        const findings = analyzeCode(code, 'en');
        expect(findings.map((f) => f.rule)).toEqual(['missing-unsubscribe']);
        expect(findings[0].message).toContain(`its source (${source})`);
        expect(findings[0].line).toBe(1);
      });

      it.each([
        [
          'takeUntilDestroyed',
          'ngOnInit() { this.route.params.pipe(switchMap(p => this.api.get(p.id)), takeUntilDestroyed(this.destroyRef)).subscribe(d => this.d = d); }',
        ],
        ['HttpClient', 'ngOnInit() { this.http.get(url).subscribe(d => this.d = d); }'],
        ['take(n)', 'ngOnInit() { interval(1000).pipe(take(5)).subscribe(n => this.n = n); }'],
        [
          'first()',
          'class C { ngOnInit() { this.items$.pipe(map(x => x), first()).subscribe(); } }',
        ],
        [
          'a later pipe',
          'class C { ngOnInit() { this.a$.pipe(map(x => x)).pipe(takeWhile(Boolean)).subscribe(); } }',
        ],
        ['timer without a period', 'class C { ngOnInit() { timer(1000).subscribe(); } }'],
        [
          'route.snapshot',
          'class C { ngOnInit() { of(this.route.snapshot.params).subscribe(); } }',
        ],
        ['an unknown service', 'class C { ngOnInit() { this.api.load().subscribe(); } }'],
      ])('%s → no warning', (_, code) => {
        expect(rules(code)).toEqual([]);
      });

      it('reports the outer subscription of a search with nested subscribe', () => {
        const code = `import { Component } from '@angular/core';
import { fromEvent } from 'rxjs';
import { pluck, debounceTime, mergeMap } from 'rxjs/operators';

@Component({ selector: 'app-search', template: '' })
export class SearchComponent {
  ngOnInit() {
    fromEvent(this.input.nativeElement, 'keyup')
      .pipe(
        pluck('target', 'value'),
        debounceTime(300),
        mergeMap((q) => this.http.get('/api?q=' + q)),
      )
      .subscribe((results) => {
        this.results = results;
        this.http.post('/api/log', results).subscribe();
      });
  }
}`;
        expect(analyzeCode(code, 'en').map((f) => [f.rule, f.line])).toEqual([
          ['missing-unsubscribe', 8],
          ['deprecated-operator', 10],
          ['search-merge-map', 12],
          ['nested-subscribe', 16],
        ]);
      });

      it('keeps the lines of a method pasted without its class', () => {
        const findings = analyzeCode(
          `ngOnInit() {\n  const x = 1;\n  interval(1000).subscribe();\n}`,
          'es',
        );
        expect(findings.map((f) => [f.rule, f.line, f.snippet])).toEqual([
          ['missing-unsubscribe', 3, 'interval(1000).subscribe();'],
        ]);
        expect(findings[0].message).toContain('nunca se cancela');
        // Statements that look like a call followed by a block are not methods
        expect(rules(`if (ok) { interval(1).subscribe(); }`)).toEqual([]);
      });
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
