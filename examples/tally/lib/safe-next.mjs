// Where sign-in sends the browser next: a path on this site, or the home page. A browser reads "/\host" and
// "/<tab>/host" as "//host", which is another site, so the value is resolved the way a browser resolves it and kept
// only if it stays on this origin.
const here = 'http://tally.invalid';

export function safeNext(next) {
  if (typeof next !== 'string' || !next.startsWith('/') || /[\\\u0000-\u001f\u007f]/.test(next)) return '/';
  const url = URL.parse(next, here);
  return url?.origin === here ? url.pathname + url.search + url.hash : '/';
}
