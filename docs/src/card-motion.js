const cardsIn = (grid, selector) => selector ? grid.querySelectorAll(selector) : grid.children;

export function captureCardPositions(grid, selector) {
  if (!grid || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  return new Map([...cardsIn(grid, selector)].filter(card => card.dataset.cardKey)
    .map(card => [card.dataset.cardKey, card.getBoundingClientRect()]));
}

export function settleCards(grid, previous, selector) {
  if (!grid || !previous) return;
  for (const card of cardsIn(grid, selector)) {
    const old = previous.get(card.dataset.cardKey);
    if (!old) continue;
    const current = card.getBoundingClientRect();
    const x = old.left - current.left, y = old.top - current.top;
    if (!x && !y) continue;
    card.style.setProperty('--card-shift-x', `${x}px`);
    card.style.setProperty('--card-shift-y', `${y}px`);
    card.classList.add('card-settling');
  }
}

export function animateRowDeparture(row, rect, viewport) {
  if (!rect) return;
  const table = row.closest('table');
  const overlay = document.createElement('div');
  overlay.className = 'stock-exit-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  const bounds = viewport.getBoundingClientRect();
  Object.assign(overlay.style, {
    top: `${bounds.top}px`, left: `${bounds.left}px`, width: `${bounds.width}px`, height: `${bounds.height}px`
  });
  const position = table.cloneNode(false);
  position.removeAttribute('aria-label');
  const copy = row.cloneNode(true);
  copy.removeAttribute('data-card-key');
  copy.classList.remove('card-settling');
  position.classList.add('stock-row-exiting');
  copy.querySelectorAll('button').forEach(control => {
    control.removeAttribute('id');
    control.tabIndex = -1;
  });
  const image = copy.querySelector('img');
  if (image) image.loading = 'eager';
  Object.assign(position.style, {
    position: 'absolute', top: `${rect.top - bounds.top}px`, left: `${rect.left - bounds.left}px`,
    width: `${rect.width}px`, height: `${rect.height}px`
  });
  const body = document.createElement('tbody');
  body.append(copy);
  position.append(table.querySelector('colgroup').cloneNode(true), body);
  overlay.append(position);
  const timeout = setTimeout(remove, 500);
  function remove() {
    clearTimeout(timeout);
    viewport.removeEventListener('scroll', remove);
    window.removeEventListener('resize', remove);
    overlay.remove();
  }
  position.addEventListener('animationend', remove, { once: true });
  viewport.addEventListener('scroll', remove, { once: true });
  window.addEventListener('resize', remove, { once: true });
  document.body.append(overlay);
}
