import { dayKey, expenseChart, parseDay, periodBounds, shiftSpendingPeriod } from './domain.js';

const scales = [['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly'], ['year', 'Yearly']];
const shortDay = new Intl.DateTimeFormat('en', { weekday: 'short' });
const shortMonth = new Intl.DateTimeFormat('en', { month: 'short' });
const fullDate = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' });
const monthAndYear = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' });

function dateRange(start, end) {
  if (start === end) return fullDate.format(parseDay(start));
  const first = start.slice(0, 4) === end.slice(0, 4) ?
    new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(parseDay(start)) :
    fullDate.format(parseDay(start));
  return `${first} – ${fullDate.format(parseDay(end))}`;
}

function axisLabel(period, date, last) {
  if (period === 'week') return shortDay.format(parseDay(date));
  if (period === 'year') return shortMonth.format(parseDay(date));
  const day = Number(date.slice(-2));
  // Sparse labels keep all the daily bars visible on small screens.
  return day === 1 || (day % 5 === 0 && day < last - 1) || day === last ? String(day) : '';
}

function useChartGestures(plot, navigate, zoom) {
  let gesture;
  const distance = touches => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
  plot.addEventListener('touchstart', event => {
    if (event.touches.length === 2) {
      gesture = { mode: 'pinch', start: distance(event.touches), change: 0 };
      if (event.cancelable) event.preventDefault();
    } else if (event.touches.length === 1) {
      const touch = event.touches[0];
      gesture = { startX: touch.clientX, startY: touch.clientY, change: 0 };
    } else gesture = null;
  }, { passive: false });
  plot.addEventListener('touchmove', event => {
    if (!gesture) return;
    if (gesture.mode === 'pinch' && event.touches.length === 2) {
      if (event.cancelable) event.preventDefault();
      gesture.change = gesture.start ? distance(event.touches) / gesture.start - 1 : 0;
    } else if (event.touches.length === 1 && gesture.mode !== 'pinch') {
      const touch = event.touches[0];
      const dx = touch.clientX - gesture.startX, dy = touch.clientY - gesture.startY;
      if (!gesture.mode && Math.max(Math.abs(dx), Math.abs(dy)) > 12) {
        gesture.mode = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'swipe' : 'scroll';
      }
      if (gesture.mode === 'swipe') {
        if (event.cancelable) event.preventDefault();
        gesture.change = dx;
      }
    }
  }, { passive: false });
  plot.addEventListener('touchend', event => {
    if (event.touches.length > 0) return;
    const finished = gesture;
    gesture = null;
    if (finished?.mode === 'pinch' && Math.abs(finished.change) >= 0.18) zoom(finished.change > 0 ? -1 : 1);
    if (finished?.mode === 'swipe' && Math.abs(finished.change) >= 36) navigate(finished.change < 0 ? 1 : -1);
  });
  plot.addEventListener('touchcancel', () => { gesture = null; });
}

export function createExpenseChart({ element, button, amount }) {
  let period = 'week', anchor = '', receipts = [], today = dayKey();
  let detailRows = [];
  const figure = element('figure', undefined, 'chart-card spending-chart');
  const caption = element('figcaption');
  const total = element('strong', '', 'spending-amount');
  caption.append(element('h2', 'Spending over time'), total);
  const toolbar = element('div', undefined, 'segmented spending-scales');
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', 'Spending time scale');
  const scaleButtons = new Map(scales.map(([key, label]) => [key, button(label, () => choose(key), 'chart-scale')]));
  toolbar.append(...scaleButtons.values());
  const navigation = element('div', undefined, 'calendar-month spending-period');
  const back = button('‹', () => navigate(-1), 'icon-button');
  back.setAttribute('aria-label', 'Previous spending period');
  const next = button('›', () => navigate(1), 'icon-button');
  next.setAttribute('aria-label', 'Next spending period');
  const dates = element('span', '', 'spending-period-date');
  dates.setAttribute('aria-live', 'polite');
  dates.setAttribute('aria-atomic', 'true');
  navigation.append(back, dates, next);
  const surface = element('div', undefined, 'spending-chart-surface');
  surface.setAttribute('aria-hidden', 'true');
  const details = element('details', undefined, 'spending-chart-details');
  const detailsTitle = element('summary');
  const detailList = element('ul', undefined, 'spending-figures');
  details.addEventListener('toggle', drawDetails);
  details.append(detailsTitle, detailList);
  figure.append(caption, toolbar, navigation, surface, details);

  function choose(scale) {
    if (scale === period) return;
    period = scale;
    draw();
  }

  function drawDetails() {
    if (!details.open) {
      detailList.replaceChildren();
      return;
    }
    detailList.replaceChildren(...(detailRows.length ? detailRows.map(([label, value]) => {
      const item = element('li');
      item.append(element('span', label), element('strong', amount(value)));
      return item;
    }) : [element('li', 'No expenses recorded.', 'muted')]));
  }

  function navigate(direction) {
    if ((direction > 0 ? next : back).disabled) return;
    const target = shiftSpendingPeriod(period, anchor || today, direction);
    const date = target < '2000-01-01' ? '2000-01-01' : target > today ? today : target;
    anchor = periodBounds(period, date, today).start === periodBounds(period, today, today).start ? '' : date;
    const focus = document.activeElement;
    draw();
    if (focus === next && next.disabled) back.focus({ preventScroll: true });
    if (focus === back && back.disabled) next.focus({ preventScroll: true });
  }

  function draw() {
    const selected = anchor && anchor < today ? anchor : today;
    const { start, end, buckets, total: cents, entries } = expenseChart(receipts, period, selected, today);
    for (const [key, control] of scaleButtons) control.setAttribute('aria-pressed', String(key === period));
    back.disabled = start <= '2000-01-01';
    next.disabled = start === periodBounds(period, today, today).start;
    total.textContent = `${amount(cents)} MXN`;
    const range = dateRange(start, end);
    dates.textContent = range;
    dates.setAttribute('aria-label', `${range}, ${amount(cents)} MXN`);
    const plot = element('div', undefined, 'chart');
    const labels = element('div', undefined, 'chart-legend');
    const max = Math.max(1, ...buckets.values());
    const last = buckets.size;
    const rows = [];
    for (const [date, value] of buckets) {
      const name = period === 'year' ? monthAndYear.format(parseDay(date)) : fullDate.format(parseDay(date));
      const bar = element('div', undefined, 'chart-bar');
      const fill = element('span');
      fill.style.height = `${value / max * 100}%`;
      bar.title = `${name} · ${amount(value)} MXN`;
      bar.append(fill);
      plot.append(bar);
      labels.append(element('span', period === 'day' ? 'Daily total' : axisLabel(period, date, last)));
      if (period !== 'day' && date <= end) rows.push([name, value]);
    }
    if (period === 'day') rows.push(...entries.map(receipt => [receipt.merchant, receipt.totalCents]));
    detailsTitle.textContent = period === 'day' ? 'Expenses for this day' : 'Amounts by ' + (period === 'year' ? 'month' : 'day');
    detailRows = rows;
    drawDetails();
    surface.dataset.period = period;
    surface.replaceChildren(plot, labels);
  }

  useChartGestures(surface, navigate, direction => {
    const index = scales.findIndex(([key]) => key === period) + direction;
    if (scales[index]) choose(scales[index][0]);
  });
  return (records, date) => {
    receipts = records;
    today = date;
    draw();
    return figure;
  };
}
