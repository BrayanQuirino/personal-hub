import { adjustStockUnit, dayKey, editStockProduct, findStockProduct, isInStock, monthlySpendingForecast, parseDay, periodBounds, receiptKey,
  saveReceipt, setStock, shortSpendingForecast, spendingSummary, stockConversionFactor, stockGroup, stockPurchaseHistory, toggleStockAvailability,
  COUNTABLE_STOCK_UNITS, MAX_PACKAGE_UNITS, MAX_STOCK_QUANTITY, SPENDING_CATEGORIES, STOCK_PACKAGING_TYPES, STOCK_UNITS, STOCK_GROUPS } from './domain.js';
import { decodeReceipt, MAX_RECEIPT_BYTES, validateReceipt } from './schema.js';
import { icon } from './activity-icons.js';
import { inventoryImage } from './inventory-art.js';
import { animateRowDeparture, captureCardPositions, settleCards } from './card-motion.js';
import { createExpenseChart } from './spending-chart.js';

const money = new Intl.NumberFormat('en-MX', { style: 'currency', currency: 'MXN', currencyDisplay: 'narrowSymbol' });
const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 });
const signedPercent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const monthLabel = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' });
const spendingColors = { Groceries: '#be9cff', Household: '#ffbc79', 'Eating out': '#76ddbd',
  Transport: '#84baff', Health: '#ff93ad', Other: '#aab7cc' };
const amount = cents => money.format(cents / 100);
const options = values => values.map(value => [value, value]);
const stockLabel = product => `${product.quantity} ${product.unit}${product.quantity !== 1 && COUNTABLE_STOCK_UNITS.includes(product.unit) ? 's' : ''}`;
const groupFor = product => product.group ?? stockGroup(product.name);
const resembles = (a, b) => a.date === b.date && a.totalCents === b.totalCents &&
  a.merchant.trim().toLowerCase().replace(/\s+/g, ' ') === b.merchant.trim().toLowerCase().replace(/\s+/g, ' ');

export function createSpendingView({ $, store, commit, element, button, openDialog, closeDialog,
  modal, modalBody, field, choice, check, formError, formatDate, notice }) {
  let month = '';
  let stockStatus = 'in';
  const receipts = () => store.state.spending?.receipts ?? [];
  const products = () => store.state.spending?.products ?? [];
  const summary = $('spending-summary'), stock = $('spending-stock'), search = $('product-search');
  const categoryFilter = $('stock-category');
  categoryFilter.append(...STOCK_GROUPS.map(group => {
    const option = element('option', group);
    option.value = group;
    return option;
  }));
  const expenseChart = createExpenseChart({ element, button, amount });
  let forecastDetails;

  function line(label, detail, value) {
    const row = element('div', undefined, 'spending-line');
    const copy = element('div');
    copy.append(element('strong', label));
    if (detail) copy.append(element('p', detail, 'muted'));
    row.append(copy);
    if (value !== undefined) row.append(element('strong', value, 'spending-value'));
    return row;
  }

  function renderForecast(records, today) {
    const forecast = monthlySpendingForecast(records, today);
    const section = element('section', undefined, 'chart-card spending-forecast');
    const header = element('header', undefined, 'forecast-heading');
    header.append(element('h2', 'Monthly spending forecast'), element('p', monthLabel.format(parseDay(forecast.nextMonth)), 'muted'));
    section.append(header);
    if (forecast.total === undefined) {
      section.append(element('p', 'Not enough recent spending history for a forecast. At least three complete months with spending across eight weeks are needed.', 'hint'));
      return section;
    }
    section.append(element('strong', `${amount(forecast.total)} MXN`, 'spending-amount'),
      element('p', `${signedPercent.format(forecast.total / forecast.historicalAverage - 1)} vs. historical monthly average of ${amount(forecast.historicalAverage)}`, 'hint'));
    const range = forecast.range;
    if (range && range[0] < range[1]) {
      section.append(element('p', `Expected range · ${amount(range[0])} – ${amount(range[1])} MXN`, 'muted'));
    }
    const list = element('ul', undefined, 'spending-figures');
    for (const [category, cents] of forecast.categories) {
      const item = element('li');
      const name = element('span', category, 'forecast-category');
      name.style.setProperty('--slice-color', spendingColors[category]);
      item.append(name, element('strong', amount(cents)));
      list.append(item);
    }
    section.append(list);
    return section;
  }

  function renderShortForecastDetails(container, forecast) {
    const dates = `${formatDate(forecast.start)} – ${formatDate(forecast.end)}`;
    container.replaceChildren(element('p', dates, 'muted'));
    if (forecast.total === undefined) {
      container.append(element('p', 'There is not enough recent purchase history for a reliable estimate.', 'hint'));
    } else {
      container.append(element('strong', `${amount(forecast.total)} MXN`, 'spending-amount'));
      if (!forecast.historyReady) container.append(element('p', 'Partial estimate from identified purchases. More recorded weeks are needed to estimate other spending.', 'hint'));
    }
    for (const item of forecast.items) {
      const reason = item.date ? `${formatDate(item.date)} · ${item.reason}` : item.reason;
      container.append(line(item.label, reason, amount(item.cents)));
    }
    if (!forecast.items.length && forecast.historyReady) container.append(element('p', 'No expenses projected from available records.', 'hint'));
    if (forecast.unpriced.length) container.append(element('p', `Out of stock without a recent price: ${forecast.unpriced.join(', ')}.`, 'hint'));
    if (forecast.countNeeded.length) container.append(element('p', `Count needed: ${forecast.countNeeded.join(', ')}.`, 'hint'));
    container.append(element('p', 'Estimates use purchase history and stock on hand. Changes in prices or usage can change the forecast.', 'hint'));
  }

  function shortForecastIndicator(forecast) {
    const indicator = button('', () => {
      openDialog('14-Day Spending Forecast');
      forecastDetails = element('div', undefined, 'short-forecast-details');
      renderShortForecastDetails(forecastDetails, forecast);
      modalBody.append(forecastDetails);
    }, 'spending-total short-forecast');
    indicator.append(element('span', '14-Day Spending Forecast'),
      element('strong', forecast.total === undefined ? 'More history needed' : amount(forecast.total), 'spending-amount'),
      element('span', forecast.total === undefined ? 'View details' : forecast.historyReady ? 'Estimated MXN · Details' : 'Partial estimate · MXN', 'hint'));
    return indicator;
  }

  function renderSummary() {
    const today = dayKey();
    const monthKey = month || today.slice(0, 7);
    const { start, end } = periodBounds('month', monthKey, today);
    const records = receipts();
    const current = spendingSummary(records, start, end);
    const forecast = shortSpendingForecast(records, products(), today);
    if (modal.open && forecastDetails?.isConnected) renderShortForecastDetails(forecastDetails, forecast);
    summary.replaceChildren();
    const heading = element('div', undefined, 'spending-total');
    heading.append(element('span', month ? 'Spent in selected month' : 'Spent this month'),
      element('strong', amount(current.total), 'spending-amount'),
      element('p', `MXN · ${current.entries.length} ${current.entries.length === 1 ? 'entry' : 'entries'}`, 'muted'));
    if (!month) {
      const previous = new Date(`${start}T12:00:00`);
      previous.setDate(0);
      const previousEnd = dayKey(previous);
      const previousStart = `${previousEnd.slice(0, 7)}-01`;
      const comparableEnd = `${previousEnd.slice(0, 8)}${String(Math.min(Number(today.slice(-2)), previous.getDate())).padStart(2, '0')}`;
      const comparable = spendingSummary(records, previousStart, comparableEnd);
      if (comparable.entries.length) {
        const change = current.total - comparable.total;
        heading.append(element('p', `${change > 0 ? '+' : change < 0 ? '−' : ''}${amount(Math.abs(change))} vs. same period last month`, 'hint'));
      }
    }
    const headlines = element('div', undefined, 'spending-headlines');
    headlines.append(heading, shortForecastIndicator(forecast));
    summary.append(headlines, expenseChart(records, today), renderForecast(records, today));
    const selector = field(summary, 'Month', 'month', monthKey);
    selector.min = '2000-01'; selector.max = today.slice(0, 7);
    selector.addEventListener('change', () => {
      if (selector.value && (!selector.validity.valid || !/^\d{4}-\d{2}$/.test(selector.value))) return;
      month = selector.value === dayKey().slice(0, 7) ? '' : selector.value;
      renderSummary();
      summary.querySelector('input').focus();
    });
    if (!current.entries.length) {
      summary.append(element('p', 'No expenses recorded this month.', 'muted'));
      return;
    }
    const section = element('section', undefined, 'spending-breakdown');
    section.append(element('h2', 'Spending by category'));
    const pie = element('div', undefined, 'spending-pie');
    pie.setAttribute('aria-hidden', 'true');
    const legend = element('div', undefined, 'spending-pie-legend');
    let offset = 0;
    const slices = [];
    current.categories.forEach(([category, cents]) => {
      const next = offset + cents;
      const color = spendingColors[category];
      slices.push(`${color} ${offset / current.total * 100}% ${next / current.total * 100}%`);
      offset = next;
      const row = button('', () => {
        openDialog(category);
        current.entries.forEach(receipt => {
          const matching = receipt.lines.filter(item => item.category === category);
          const remainder = receipt.category === category ? receipt.totalCents - receipt.lines.reduce((sum, item) => sum + item.cents, 0) : 0;
          const subtotal = matching.reduce((sum, item) => sum + item.cents, remainder);
          if (subtotal) modalBody.append(line(receipt.merchant, formatDate(receipt.date), amount(subtotal)));
        });
      }, 'spending-row-button');
      row.classList.add('spending-slice');
      row.style.setProperty('--slice-color', color);
      row.append(line(category, percent.format(cents / current.total), amount(cents)));
      legend.append(row);
    });
    pie.style.backgroundImage = `conic-gradient(${slices.join(', ')})`;
    section.append(pie, legend);
    summary.append(section);
  }

  function reviewReceipt(receipt, title, original = receipt) {
    openDialog(title);
    const form = element('form');
    const merchant = field(form, 'Store or payee', 'text', receipt.merchant);
    merchant.required = true; merchant.maxLength = 120;
    const date = field(form, 'Date', 'date', receipt.date);
    date.required = true; date.min = '2000-01-01'; date.max = dayKey();
    const category = choice(form, 'Category for any unitemized amount', options(SPENDING_CATEGORIES), receipt.category);
    const total = field(form, 'Total paid (MXN)', 'number', receipt.totalCents ? receipt.totalCents / 100 : '');
    total.required = true; total.min = '0.01'; total.step = '0.01'; total.max = '1000000';
    if (receipts().some(saved => resembles(saved, original))) {
      form.append(element('p', 'Possible duplicate: this store, date and total already appear in Spending.', 'form-error'));
    }
    const readLines = receipt.lines.map(item => {
      const details = element('details');
      const existing = findStockProduct(products(), item.name, item.unit)?.product;
      const predatesStock = Boolean(existing && receipt.date < existing.updated && item.stock);
      details.open = Boolean(item.note || predatesStock);
      const caption = element('summary', `${item.name} · ${amount(item.cents)}`);
      details.append(caption);
      if (item.note) details.append(element('p', item.note, 'form-error'));
      if (predatesStock) details.append(element('p', 'This purchase predates your latest stock update. Add it only if that count excluded this purchase.', 'hint'));
      const name = field(details, 'Product name', 'text', item.name);
      name.required = true; name.maxLength = 100;
      const count = field(details, 'Quantity', 'number', item.quantity);
      count.required = true; count.min = '0.001'; count.step = '0.001';
      const unit = choice(details, 'Unit', options(STOCK_UNITS), item.unit);
      const type = choice(details, 'Category', options(SPENDING_CATEGORIES), item.category);
      const cost = field(details, 'Line amount after discounts (MXN)', 'number', item.cents / 100);
      cost.required = true; cost.min = '0'; cost.step = '0.01';
      const include = check(details, 'Add to inventory', item.stock && !predatesStock);
      function updateCaption() {
        caption.textContent = `${name.value || 'Item'} · ${amount(Math.round(Number(cost.value) * 100))} · ${include.checked ? 'Add to stock' : 'Expense only'}`;
      }
      details.addEventListener('input', updateCaption);
      updateCaption();
      details.addEventListener('invalid', () => { details.open = true; }, true);
      form.append(details);
      return () => ({ name: name.value, quantity: Number(count.value), unit: unit.value, category: type.value,
        cents: Math.round(Number(cost.value) * 100), stock: include.checked });
    });
    const error = formError(form);
    const save = element('button', title === 'Add expense' ? 'Save expense' : 'Save receipt', 'primary wide');
    save.type = 'submit'; form.append(save);
    form.addEventListener('submit', event => {
      event.preventDefault();
      try {
        if (receipts().some(saved => receiptKey(saved) === receiptKey(original))) throw new Error('This receipt is already recorded.');
        const nextReceipt = validateReceipt({ merchant: merchant.value, date: date.value, category: category.value,
          totalCents: Math.round(Number(total.value) * 100), lines: readLines.map(read => read()) });
        if (receipts().some(saved => resembles(saved, nextReceipt)) &&
          !window.confirm('This store, date and total already appear in Spending. Save this separate receipt?')) return;
        if (commit(next => saveReceipt(next, nextReceipt), 'Saved on this device.')) {
          closeDialog();
        } else error.textContent = $('notice').textContent;
      } catch (failure) { error.textContent = failure.message; }
    });
    modalBody.append(form);
  }

  function importReceipt() {
    openDialog('Import receipt');
    modalBody.append(element('p', 'Choose the Personal Hub receipt JSON from Files, then review its items and total.', 'hint'));
    const input = field(modalBody, 'Receipt file', 'file');
    input.accept = '.json,application/json';
    const error = formError(modalBody);
    input.addEventListener('change', async () => {
      const file = input.files[0];
      if (!file) return;
      try {
        if (file.size > MAX_RECEIPT_BYTES) throw new Error('The receipt file is too large.');
        const receipt = decodeReceipt(await file.text());
        if (modal.open && modalBody.contains(input)) reviewReceipt(receipt, 'Review receipt');
      } catch (failure) { error.textContent = failure.message; }
    });
  }

  function currentProduct(state, product) {
    const current = state.spending?.products.find(item => item.id === product.id);
    if (!current || JSON.stringify(current) !== JSON.stringify(product)) {
      throw new Error('Stock changed. Review the inventory and try again.');
    }
    return current;
  }

  function countProduct() {
    openDialog('Count product');
    const form = element('form');
    form.append(element('p', 'Use the existing name and unit to update a product.', 'hint'));
    const name = field(form, 'Product name', 'text');
    name.required = true; name.maxLength = 100;
    const unit = choice(form, 'Unit', options(STOCK_UNITS), 'unit');
    const group = choice(form, 'Inventory category', [['', 'Keep or assign automatically'], ...options(STOCK_GROUPS)], '');
    const quantity = field(form, 'Quantity on hand', 'number');
    quantity.required = true; quantity.min = '0'; quantity.max = String(MAX_STOCK_QUANTITY); quantity.step = '0.001';
    const error = formError(form);
    const save = element('button', 'Save count', 'primary wide');
    save.type = 'submit'; form.append(save);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const product = findStockProduct(products(), name.value, unit.value)?.product;
      const fields = { name: name.value.trim(), unit: unit.value, group: group.value || undefined,
        quantity: Number(quantity.value) };
      if (commit(next => {
        if (product) currentProduct(next, product);
        setStock(next, fields, dayKey());
      }, 'Count saved.')) closeDialog();
      else error.textContent = $('notice').textContent;
    });
    modalBody.append(form);
  }

  function editProduct(product, trigger) {
    openDialog('Edit product');
    const form = element('form');
    const name = field(form, 'Product name', 'text', product.name);
    name.required = true; name.maxLength = 100;
    const quantity = field(form, 'Quantity', 'number', product.availableWithoutCount ? '' : product.quantity);
    quantity.required = true; quantity.min = '0'; quantity.max = String(MAX_STOCK_QUANTITY); quantity.step = '0.001';
    const unit = choice(form, 'Unit of measurement', options(STOCK_UNITS), product.unit);
    const type = choice(form, 'Packaging type', [['', 'No package conversion'], ...options(STOCK_PACKAGING_TYPES)], product.packaging?.type ?? '');
    const size = field(form, 'Individual units per package', 'number', product.packaging?.unitsPerPackage ?? '');
    size.required = true; size.min = '1'; size.max = String(MAX_PACKAGE_UNITS); size.step = '1';
    const preview = element('p', '', 'hint stock-edit-preview');
    form.append(preview);
    const purchase = stockPurchaseHistory(receipts(), [product]).get(product.id)?.at(-1);
    const packaging = () => type.value ? { type: type.value, unitsPerPackage: size.valueAsNumber } : undefined;
    let inputUnit = product.unit;
    function updatePreview() {
      size.disabled = !type.value;
      size.closest('label').hidden = size.disabled;
      const pack = packaging();
      const nextUnit = pack ? 'unit' : unit.value;
      const scale = stockConversionFactor(unit.value, nextUnit, pack);
      const previousScale = stockConversionFactor(product.unit, nextUnit, pack ?? product.packaging);
      const count = quantity.valueAsNumber * scale;
      const messages = [];
      if (pack) {
        messages.push(Number.isFinite(count) ? `Saved as ${Number(count.toFixed(3))} individual units.` :
          'Enter the package size, and select either its packaging type or unit for the quantity above.');
      }
      if (purchase && Number.isFinite(previousScale) && previousScale > 0) {
        messages.push(`Last purchase: ${amount(purchase.cents)} MXN total · ${amount(purchase.cents / (purchase.quantity * previousScale))} MXN per ${nextUnit}.`);
      }
      preview.textContent = messages.join(' ');
    }
    unit.addEventListener('change', () => {
      const scale = stockConversionFactor(inputUnit, unit.value, packaging() ?? product.packaging);
      if (scale && Number.isFinite(quantity.valueAsNumber)) {
        const converted = quantity.valueAsNumber * scale;
        const rounded = Math.round(converted * 1000) / 1000;
        quantity.value = Math.abs(converted - rounded) < 1e-7 ? String(rounded) : '';
      } else if (inputUnit !== unit.value) quantity.value = '';
      inputUnit = unit.value;
      updatePreview();
    });
    for (const input of [quantity, type, size]) input.addEventListener('input', updatePreview);
    updatePreview();
    const error = formError(form);
    const save = element('button', 'Save product', 'primary wide');
    save.type = 'submit';
    form.append(save);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const fields = { name: name.value, unit: unit.value, quantity: quantity.valueAsNumber, packaging: packaging() };
      if (changeStock(trigger, next => editStockProduct(next, currentProduct(next, product), fields, dayKey()), 'Product saved.')) {
        closeDialog();
        ($(trigger.id) ?? $(stockStatus === 'in' ? 'stock-in' : 'stock-out')).focus({ preventScroll: true });
      } else error.textContent = $('notice').textContent;
    });
    modalBody.append(form);
  }

  function changeStock(control, mutator, message) {
    const row = control.closest('tr');
    const list = $('stock-products');
    const selector = '.stock-row';
    const positions = captureCardPositions(list, selector);
    const controls = [...list.querySelectorAll('.stock-toggle')];
    const toggleId = row.querySelector('.stock-toggle').id;
    const index = controls.findIndex(item => item.id === toggleId);
    const fallback = controls[index + 1] ?? controls[index - 1];
    const hadFocus = row.contains(document.activeElement);
    const saved = commit(mutator, message);
    const replacement = $(control.id);
    if (saved && !$(toggleId)) animateRowDeparture(row, positions?.get(row.dataset.cardKey), $('content'));
    settleCards(list, positions, selector);
    if (hadFocus) {
      const target = replacement && !replacement.disabled ? replacement :
        $(toggleId) ?? (fallback && $(fallback.id)) ?? $(stockStatus === 'in' ? 'stock-in' : 'stock-out');
      target.focus({ preventScroll: true });
    }
    return saved;
  }

  function stockTable(visible, title) {
    const table = element('table', undefined, 'stock-table');
    table.setAttribute('aria-label', title);
    const columns = element('colgroup');
    const head = element('thead');
    const labels = element('tr');
    for (const name of ['Product', 'Quantity', 'Controls', 'Status']) {
      columns.append(element('col', undefined, `stock-col-${name.toLowerCase()}`));
      const label = element('th', name);
      label.scope = 'col';
      labels.append(label);
    }
    head.append(labels);
    const body = element('tbody');
    for (const product of visible) {
      const available = isInStock(product);
      const detail = product.availableWithoutCount ? 'Count needed' : stockLabel(product);
      const days = product.cycles.at(-1)?.days;
      const cycle = days === undefined ? '' : `Last cycle: ${days} ${days === 1 ? 'day' : 'days'}`;
      const action = available ? 'Mark out of stock' : 'Mark in stock';
      const toggle = button('', () => {
        changeStock(toggle, next => toggleStockAvailability(next, currentProduct(next, product), dayKey()),
          available ? 'Product moved to Out of stock.' : 'Product moved to In stock.');
      }, 'stock-toggle');
      toggle.id = `stock-toggle-${product.id}`;
      toggle.setAttribute('aria-label', `${action}: ${product.name}`);
      toggle.title = action;
      toggle.dataset.available = String(available);
      toggle.append(icon('check'));
      const controls = element('td', undefined, 'stock-controls-cell');
      if (COUNTABLE_STOCK_UNITS.includes(product.unit)) {
        const stepper = element('div', undefined, 'stock-stepper');
        for (const [delta, symbol, label, disabled] of [
          [-1, '−', 'Decrease', product.quantity === 0],
          [1, '+', 'Increase', product.quantity + 1 > MAX_STOCK_QUANTITY]
        ]) {
          const control = button(symbol, () => {
            changeStock(control, next => adjustStockUnit(next, currentProduct(next, product), delta, dayKey()), '');
          }, 'stock-step');
          control.id = `stock-${label.toLowerCase()}-${product.id}`;
          control.disabled = disabled;
          control.setAttribute('aria-label', `${label} ${product.name} by one ${product.unit}. ${detail}`);
          stepper.append(control);
        }
        controls.append(stepper);
      }
      const group = groupFor(product);
      const productCell = element('th');
      productCell.scope = 'row';
      const copy = button('', () => editProduct(product, copy), 'stock-product');
      copy.id = `stock-product-${product.id}`;
      copy.setAttribute('aria-label', `Edit product: ${product.name}`);
      const image = element('img', undefined, 'stock-art');
      image.src = inventoryImage(group, product.name);
      image.alt = '';
      image.loading = 'lazy';
      image.decoding = 'async';
      const name = element('span', product.name);
      name.append(element('small', group, 'stock-category-name'));
      copy.append(image, name);
      productCell.append(copy);
      const quantity = element('td', undefined, 'stock-quantity-cell');
      quantity.append(element('span', detail, 'stock-quantity'));
      if (product.packaging) {
        quantity.append(element('small', `${product.packaging.unitsPerPackage} per ${product.packaging.type}`, 'stock-cycle'));
      }
      if (cycle) quantity.append(element('small', cycle, 'stock-cycle'));
      const status = element('td', undefined, 'stock-status-cell');
      status.append(toggle);
      const row = element('tr', undefined, 'stock-row');
      row.dataset.cardKey = product.id;
      row.dataset.group = group;
      row.append(productCell, quantity, controls, status);
      row.addEventListener('click', event => { if (!event.target.closest('button')) editProduct(product, copy); });
      body.append(row);
    }
    table.append(columns, head, body);
    return table;
  }

  function renderInventory() {
    const list = $('stock-products');
    const query = search.value.trim().toLowerCase(), all = products();
    const inCount = all.filter(isInStock).length;
    $('stock-in').textContent = `In stock · ${inCount}`;
    $('stock-out').textContent = `Out of stock · ${all.length - inCount}`;
    $('stock-in').setAttribute('aria-pressed', String(stockStatus === 'in' && !query));
    $('stock-out').setAttribute('aria-pressed', String(stockStatus === 'out' && !query));
    categoryFilter.closest('label').hidden = Boolean(query);
    const selectedGroup = categoryFilter.value;
    const visible = all.filter(product => query ? product.name.toLowerCase().includes(query) :
      !selectedGroup || groupFor(product) === selectedGroup).sort((a, b) => a.name.localeCompare(b.name));
    $('stock-heading').hidden = !query;
    const sections = [];
    for (const status of query ? ['in', 'out'] : [stockStatus]) {
      const title = status === 'in' ? 'In stock' : 'Out of stock';
      const rows = visible.filter(product => isInStock(product) === (status === 'in'));
      if (query) sections.push(element('h3', title, 'section-label'));
      sections.push(rows.length ? stockTable(rows, title) :
        element('p', query ? 'No matching products.' : 'No products here yet.', 'muted'));
    }
    list.replaceChildren(...sections);
  }

  function render() {
    if (stock.hidden) renderSummary(); else renderInventory();
  }
  function pick(showStock) {
    summary.hidden = showStock; stock.hidden = !showStock;
    $('spending-overview').setAttribute('aria-pressed', String(!showStock));
    $('spending-inventory').setAttribute('aria-pressed', String(showStock));
    $('content').scrollTop = 0;
    render();
  }
  $('spending-overview').addEventListener('click', () => pick(false));
  $('spending-inventory').addEventListener('click', () => pick(true));
  function selectStock(status) {
    stockStatus = status; search.value = '';
    renderInventory();
  }
  $('stock-in').addEventListener('click', () => selectStock('in'));
  $('stock-out').addEventListener('click', () => selectStock('out'));
  categoryFilter.addEventListener('change', renderInventory);
  search.addEventListener('input', renderInventory);
  return {
    renderSpending: render,
    countProduct,
    importReceipt,
    addExpense: () => reviewReceipt({ merchant: '', date: dayKey(), totalCents: 0, category: 'Other', lines: [] }, 'Add expense')
  };
}
