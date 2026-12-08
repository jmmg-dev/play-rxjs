import { detectOperators, findOperator } from './detect';

describe('detect', () => {
  const ids = (code: string) => detectOperators(code).map((o) => o.id);

  it('finds documented operators by exact name', () => {
    expect(findOperator('switchMap')).toEqual({
      id: 'switchMap',
      category: 'transformation',
      path: 'operators/transformation/switchMap',
      deprecated: undefined,
    });
    expect(findOperator('nope')).toBeUndefined();
  });

  it('marks deprecated operators with their replacement', () => {
    expect(findOperator('pluck')?.deprecated).toBe('map');
  });

  it('uses the names imported from rxjs, in order and without duplicates', () => {
    const code = `import { map, interval as tick } from 'rxjs';
import { take } from 'rxjs/operators';
import { Component } from '@angular/core';
tick(1).pipe(map((n) => n), take(2), map((n) => n));
mergeMap(() => x);`;
    expect(ids(code)).toEqual(['map', 'interval', 'take']);
  });

  it('falls back to function calls in snippets without imports, ignoring comments', () => {
    const code = `// switchMap( is only mentioned here
/* concatMap( too */
of(1).pipe(filter((n) => n > 0), unknownThing());`;
    expect(ids(code)).toEqual(['of', 'filter']);
  });
});
