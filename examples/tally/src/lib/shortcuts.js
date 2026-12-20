function isEditable(element) {
  return element instanceof HTMLElement && (element.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName));
}

function searchInput() {
  return document.querySelector('#view input[type="search"]');
}

export function installShortcuts(router) {
  document.addEventListener('keydown', async (event) => {
    if (event.key === 'Escape' && event.target instanceof HTMLInputElement && event.target.type === 'search') {
      event.target.blur();
      return;
    }

    if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
    if (isEditable(event.target) || document.querySelector('dialog[open]')) return;

    event.preventDefault();
    if (!searchInput()) await router.navigate('/invoices');
    const input = searchInput();
    input?.focus();
    input?.select();
  });
}
