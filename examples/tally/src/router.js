import { escapeHtml } from './lib/html.js';

function compile(path) {
  const keys = [];
  const pattern = path.replace(/:([a-zA-Z]+)/g, (_, key) => {
    keys.push(key);
    return '([^/]+)';
  });
  return { keys, regex: new RegExp(`^${pattern}/?$`) };
}

export function createRouter(routes, { outlet, notFound, onChange }) {
  const table = routes.map((route) => ({ ...route, ...compile(route.path) }));
  let controller = null;

  function match(pathname) {
    for (const route of table) {
      const found = pathname.match(route.regex);
      if (found) {
        const params = Object.fromEntries(route.keys.map((key, index) => [key, decodeURIComponent(found[index + 1])]));
        return { route, params };
      }
    }
    return { route: { path: '*', title: 'Not found', view: notFound }, params: {} };
  }

  async function render() {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;

    const url = new URL(location.href);
    const { route, params } = match(url.pathname);
    document.title = `${route.title} · Tally`;
    onChange?.(url.pathname);

    try {
      await route.view(outlet, { params, query: url.searchParams, navigate, signal });
    } catch (error) {
      if (signal.aborted || error.name === 'AbortError') return;
      console.error(error);
      outlet.innerHTML = `
        <div class="empty-state">
          <h1>Something went wrong</h1>
          <p>We couldn’t load this page. Check your connection and try again.</p>
          <a class="btn btn-secondary" href="${escapeHtml(url.pathname)}">Retry</a>
        </div>`;
    }
  }

  function navigate(to, { replace = false } = {}) {
    const target = new URL(to, location.origin);
    const href = target.pathname + target.search + target.hash;
    if (replace) history.replaceState(null, '', href);
    else history.pushState(null, '', href);
    window.scrollTo(0, 0);
    return render();
  }

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href]');
    if (!link || link.target || link.hasAttribute('download')) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || link.getAttribute('href').startsWith('#')) return;
    event.preventDefault();
    navigate(url.pathname + url.search);
  });

  window.addEventListener('popstate', render);

  return { navigate, start: render };
}
