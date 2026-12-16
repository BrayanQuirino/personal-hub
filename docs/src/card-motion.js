export function captureCardPositions(grid) {
  if (!grid || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  return new Map([...grid.children].filter(card => card.dataset.cardKey)
    .map(card => [card.dataset.cardKey, card.getBoundingClientRect()]));
}

export function settleCards(grid, previous) {
  if (!grid || !previous) return;
  for (const card of grid.children) {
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

export function animateCardDeparture(card, rect, viewport) {
  if (!rect) return;
  const overlay = document.createElement('div');
  overlay.className = 'card-exit-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  const bounds = viewport.getBoundingClientRect();
  Object.assign(overlay.style, {
    top: `${bounds.top}px`, left: `${bounds.left}px`, width: `${bounds.width}px`, height: `${bounds.height}px`
  });
  const copy = card.cloneNode(true);
  copy.removeAttribute('data-card-key');
  copy.classList.remove('card-settling');
  copy.classList.add('card-completing');
  copy.querySelectorAll('button').forEach(control => {
    control.removeAttribute('id');
    control.tabIndex = -1;
  });
  const image = copy.querySelector('img');
  if (image) image.loading = 'eager';
  Object.assign(copy.style, {
    position: 'absolute', top: `${rect.top - bounds.top}px`, left: `${rect.left - bounds.left}px`,
    width: `${rect.width}px`, height: `${rect.height}px`
  });
  overlay.append(copy);
  const timeout = setTimeout(remove, 500);
  function remove() {
    clearTimeout(timeout);
    viewport.removeEventListener('scroll', remove);
    window.removeEventListener('resize', remove);
    overlay.remove();
  }
  copy.addEventListener('animationend', remove, { once: true });
  viewport.addEventListener('scroll', remove, { once: true });
  window.addEventListener('resize', remove, { once: true });
  document.body.append(overlay);
}
