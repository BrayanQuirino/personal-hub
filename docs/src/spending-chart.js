import { dayKey, expenseAxis, expenseChart, parseDay, periodBounds, shiftSpendingPeriod } from './domain.js';

const scales = [['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly'], ['year', 'Yearly']];
const shortDay = new Intl.DateTimeFormat('en', { weekday: 'short' });
const shortMonth = new Intl.DateTimeFormat('en', { month: 'short' });
const fullDate = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' });
const monthAndYear = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' });
const compactMoney = new Intl.NumberFormat('en-MX', { style: 'currency', currency: 'MXN', currencyDisplay: 'narrowSymbol',
  notation: 'compact', maximumFractionDigits: 1 });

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
  let picked = '';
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
  const selection = element('div', undefined, 'spending-bar-selection');
  selection.hidden = true;
  const readout = element('p', '', 'spending-bar-readout');
  readout.setAttribute('role', 'status');
  const detailList = element('ul', undefined, 'spending-figures');
  const previousBar = button('‹', () => shiftBar(-1), 'text-button');
  const nextBar = button('›', () => shiftBar(1), 'text-button');
  previousBar.setAttribute('aria-label', 'Previous bar');
  nextBar.setAttribute('aria-label', 'Next bar');
  const readoutBar = element('div', undefined, 'spending-readout-bar');
  readoutBar.append(previousBar, readout, nextBar);
  selection.append(readoutBar, detailList);
  figure.append(caption, toolbar, navigation, surface, selection);
  let bars = [], shownEntries = [];

  function choose(scale) {
    if (scale === period) return;
    period = scale;
    picked = '';
    draw();
  }

  function selectBar(index, focus = false) {
    const current = bars[index];
    if (!current) return;
    picked = current.date;
    bars.forEach(({ control }, step) => {
      control.setAttribute('aria-pressed', String(index === step));
      control.tabIndex = index === step ? 0 : -1;
    });
    readout.textContent = current.label;
    selection.hidden = false;
    previousBar.hidden = nextBar.hidden = bars.length === 1;
    previousBar.disabled = index === 0;
    nextBar.disabled = index === bars.length - 1;
    detailList.replaceChildren(...(period === 'day' ? shownEntries.map(receipt => {
      const item = element('li');
      item.append(element('span', receipt.merchant), element('strong', amount(receipt.totalCents)));
      return item;
    }) : []));
    if (focus) current.control.focus({ preventScroll: true });
  }

  function shiftBar(direction) {
    const index = bars.findIndex(bar => bar.date === picked) + direction;
    selectBar(index);
    const control = direction < 0 ? previousBar : nextBar;
    if (document.activeElement === control && control.disabled) bars[index]?.control.focus({ preventScroll: true });
  }

  function navigate(direction) {
    if ((direction > 0 ? next : back).disabled) return;
    const target = shiftSpendingPeriod(period, anchor || today, direction);
    const date = target < '2000-01-01' ? '2000-01-01' : target > today ? today : target;
    anchor = periodBounds(period, date, today).start === periodBounds(period, today, today).start ? '' : date;
    picked = '';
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
    const axis = element('div', undefined, 'spending-axis');
    axis.setAttribute('aria-hidden', 'true');
    labels.setAttribute('aria-hidden', 'true');
    const ticks = expenseAxis(Math.max(...buckets.values(), 0));
    const ceiling = ticks.at(-1);
    for (const value of [...ticks].reverse()) {
      axis.append(element('span', value >= 1000000 ? compactMoney.format(value / 100) : amount(value)));
    }
    const last = buckets.size;
    shownEntries = entries;
    bars = [];
    for (const [index, [date, value]] of [...buckets].entries()) {
      const name = period === 'year' ? monthAndYear.format(parseDay(date)) : fullDate.format(parseDay(date));
      const label = `${name} · ${amount(value)} MXN`;
      const bar = button('', () => selectBar(index), 'chart-bar');
      bar.setAttribute('aria-label', label);
      bar.setAttribute('aria-pressed', 'false');
      bar.tabIndex = index === 0 ? 0 : -1;
      bar.addEventListener('keydown', event => {
        const destinations = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: last - 1 };
        if (destinations[event.key] === undefined) return;
        event.preventDefault();
        selectBar(destinations[event.key], true);
      });
      const fill = element('span');
      fill.style.height = `${value / ceiling * 100}%`;
      bar.title = label;
      bar.append(fill);
      plot.append(bar);
      bars.push({ date, label, control: bar });
      labels.append(element('span', period === 'day' ? 'Daily total' : axisLabel(period, date, last)));
    }
    const active = bars.findIndex(bar => bar.date === picked);
    selection.hidden = active < 0;
    if (active >= 0) selectBar(active);
    surface.dataset.period = period;
    surface.replaceChildren(element('span', 'MXN', 'spending-axis-unit'), axis, plot, labels);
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
