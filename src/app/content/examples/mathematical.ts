import { ExampleMap } from '../model';

export default {
  count: {
    code: `import { count, of } from 'rxjs';

const obs$ = of(1, 2, 3, 4, 5);

obs$
  .pipe(count((n: number) => n > 3))
  .subscribe((data: number) => console.log(data));`,
  },
  max: {
    code: `import { max, of } from 'rxjs';

const obs$ = of(1, 2, 3, 4, 5);

obs$
  .pipe(max())
  .subscribe((data: number) => console.log(data));`,
  },
  min: {
    code: `import { min, of } from 'rxjs';

interface IProduct {
  name: string;
  price: number;
}

const products$ = of<IProduct[]>(
  { name: 'Keyboard', price: 49 },
  { name: 'Mouse', price: 19 },
  { name: 'Monitor', price: 189 },
  { name: 'USB cable', price: 7 },
);

// With a comparator, min works on objects: here, the cheapest product
products$
  .pipe(min((a: IProduct, b: IProduct) => a.price - b.price))
  .subscribe((p: IProduct) => console.log('Cheapest: ' + p.name + ' (' + p.price + ' €)'));`,
  },
  reduce: {
    code: `import { of, reduce } from 'rxjs';

const obs$ = of(1, 2, 3, 4, 5);

obs$
  .pipe(reduce((acc: number, value: number) => acc + value, 0))
  .subscribe((data: number) => console.log(data));`,
  },
} satisfies ExampleMap;
