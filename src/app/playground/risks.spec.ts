import { findRisks } from './risks';

describe('findRisks', () => {
  it('finds nothing in an ordinary example, nor in requests to the sites the examples use', () => {
    const code = `import { ajax } from 'rxjs/ajax';
// Docs at https://evil.example.org (a URL in a comment is not a request)
ajax.getJSON('https://jsonplaceholder.typicode.com/posts/1');
ajax.getJSON("https://pokeapi.co/api/v2/pokemon/pikachu");
ajax('https://fake.url.test.retry');
webSocket('wss://echo.websocket.org');
fetch('http://localhost:3000/api');
fetch('https://sub.api.github.com/x');
let i = 0;
while (i < 3) i++;`;
    expect(findRisks(code)).toEqual([]);
  });

  it('lists the unknown sites a string requests, once each and in lower case', () => {
    const code = `fetch('https://Tracker.net/a?x=1'); ajax(\`http://tracker.net:8080/b\`);
new WebSocket("wss://ws.other.io#x");`;
    expect(findRisks(code)).toContainEqual({ kind: 'domains', detail: 'tracker.net, ws.other.io' });
  });

  it('flags code that runs text as code', () => {
    expect(findRisks(`eval ('1'); new Function('return 1'); setTimeout("alert(1)", 0);`)).toEqual([
      { kind: 'eval', detail: 'eval, new Function, setTimeout("…")' },
    ]);
    expect(findRisks(`setTimeout(() => 1, 0); setInterval(fn, 10);`)).toEqual([]);
  });

  it('flags raw connections, stored data, hidden text and endless loops', () => {
    const base64 = 'QUJD'.repeat(60);
    const code = `new WebSocket(url); new EventSource(url); navigator.sendBeacon(url, data);
document . cookie; localStorage.getItem('a'); sessionStorage.clear(); indexedDB.open('x');
atob(s); String.fromCharCode(72); const t = '\\x68\\x65\\x6c\\x6c\\x6f\\x21'; const b = '${base64}';
while (true) {} while(1) {} for (;;) {}`;
    expect(findRisks(code)).toEqual([
      { kind: 'socket', detail: 'WebSocket, EventSource, sendBeacon' },
      { kind: 'storage', detail: 'document.cookie, localStorage, sessionStorage, indexedDB' },
      { kind: 'hidden', detail: 'atob, String.fromCharCode, \\x… / \\u…, base64' },
      { kind: 'loop', detail: 'while (true), for (;;)' },
    ]);
  });
});
