import { dayKey, periodBounds, productKey, receiptKey, returnToStock, saveReceipt, setStock, spendingSummary, stockGroup,
  SPENDING_CATEGORIES, STOCK_UNITS, STOCK_GROUPS } from './domain.js';
import { decodeReceipt, MAX_RECEIPT_BYTES, validateReceipt } from './schema.js';
import { icon } from './activity-icons.js';
import { inventoryImage } from './inventory-art.js';

const money = new Intl.NumberFormat('en-MX', { style: 'currency', currency: 'MXN', currencyDisplay: 'narrowSymbol' });
const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 });
const spendingColors = { Groceries: '#be9cff', Household: '#ffbc79', 'Eating out': '#76ddbd',
  Transport: '#84baff', Health: '#ff93ad', Other: '#aab7cc' };
const amount = cents => money.format(cents / 100);
const options = values => values.map(value => [value, value]);
const stockLabel = product => `${product.quantity} ${product.unit}${product.quantity !== 1 && ['unit', 'pack', 'carton', 'bottle', 'bag'].includes(product.unit) ? 's' : ''}`;
const groupFor = product => product.group ?? stockGroup(product.name);
const resembles = (a, b) => a.date === b.date && a.totalCents === b.totalCents &&
  a.merchant.trim().toLowerCase().replace(/\s+/g, ' ') === b.merchant.trim().toLowerCase().replace(/\s+/g, ' ');

export function createSpendingView({ $, store, commit, element, button, openDialog, closeDialog,
  modal, modalBody, field, choice, check, formError, formatDate, notice }) {
  let month = '';
  let undo = null;
  let stockStatus = 'in';
  let selectedGroup = '';
  const receipts = () => store.state.spending?.receipts ?? [];
  const products = () => store.state.spending?.products ?? [];
  const summary = $('spending-summary'), stock = $('spending-stock'), search = $('product-search');

  function line(label, detail, value) {
    const row = element('div', undefined, 'spending-line');
    const copy = element('div');
    copy.append(element('strong', label));
    if (detail) copy.append(element('p', detail, 'muted'));
    row.append(copy);
    if (value !== undefined) row.append(element('strong', value, 'spending-value'));
    return row;
  }

  function renderSummary() {
    const today = dayKey();
    const monthKey = month || today.slice(0, 7);
    const { start, end } = periodBounds('month', monthKey, today);
    const current = spendingSummary(receipts(), start, end);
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
      const comparable = spendingSummary(receipts(), previousStart, comparableEnd);
      if (comparable.entries.length) {
        const change = current.total - comparable.total;
        heading.append(element('p', `${change > 0 ? '+' : change < 0 ? '−' : ''}${amount(Math.abs(change))} vs. same period last month`, 'hint'));
      }
    }
    summary.append(heading);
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
      const existing = products().find(product => productKey(product.name, product.unit) === productKey(item.name, item.unit));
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
          undo = null;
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

  function changeProduct(product, fields, kind, message) {
    return commit(next => {
      if (product) currentProduct(next, product);
      setStock(next, fields, dayKey(), kind);
    }, message ?? (kind === 'consume' ? 'Consumption recorded.' : 'Count saved.'));
  }

  function restoreProduct(product) {
    if (undo?.id === product.id) undo = null;
    commit(next => returnToStock(currentProduct(next, product)), 'Product returned to In Stock.');
    (search.value ? search : $(stockStatus === 'in' ? 'stock-in' : 'stock-out')).focus({ preventScroll: true });
  }

  function enterReturnQuantity(product) {
    openDialog('Return to In Stock');
    const form = element('form');
    form.append(element('p', product.name));
    const quantity = field(form, `Quantity on hand (${product.unit})`, 'number');
    quantity.required = true; quantity.min = '0.001'; quantity.max = '1000000'; quantity.step = '0.001';
    const error = formError(form);
    const save = element('button', 'Return to In Stock', 'primary wide');
    save.type = 'submit';
    form.append(save);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const fields = { ...product, quantity: Number(quantity.value) };
      if (!changeProduct(product, fields, 'count', 'Product returned to In Stock.')) {
        error.textContent = $('notice').textContent;
        return;
      }
      closeDialog();
      (search.value ? search : $('stock-out')).focus({ preventScroll: true });
    });
    modalBody.append(form);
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
    quantity.required = true; quantity.min = '0'; quantity.max = '1000000'; quantity.step = '0.001';
    const error = formError(form);
    const save = element('button', 'Save count', 'primary wide');
    save.type = 'submit'; form.append(save);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const key = productKey(name.value, unit.value);
      const product = products().find(item => productKey(item.name, item.unit) === key);
      const fields = { name: name.value.trim(), unit: unit.value, group: group.value || undefined,
        quantity: Number(quantity.value) };
      if (changeProduct(product, fields, 'count')) closeDialog();
      else error.textContent = $('notice').textContent;
    });
    modalBody.append(form);
  }

  function stockTile(group, name, detail, onClick, product = false) {
    const tile = onClick ? button('', onClick, 'stock-tile') : element('article', undefined, 'stock-tile');
    tile.dataset.group = group;
    const image = element('img', undefined, 'stock-art');
    image.src = inventoryImage(group, product ? name : '');
    image.alt = ''; image.decoding = 'async'; image.loading = 'lazy';
    const body = element('div', undefined, 'stock-tile-body');
    body.append(image, element('strong', name), element('span', detail, product ? 'stock-quantity' : 'stock-count'));
    tile.append(body);
    return tile;
  }

  function renderInventory() {
    const list = $('stock-products');
    list.replaceChildren();
    if (undo) list.append(button('Undo last Used up', () => restoreProduct(undo), 'text-button stock-undo'));
    const query = search.value.trim().toLowerCase(), all = products();
    const inCount = all.filter(item => item.quantity > 0).length;
    $('stock-in').textContent = `In stock · ${inCount}`;
    $('stock-out').textContent = `Out of stock · ${all.length - inCount}`;
    $('stock-in').setAttribute('aria-pressed', String(stockStatus === 'in' && !query));
    $('stock-out').setAttribute('aria-pressed', String(stockStatus === 'out' && !query));
    $('stock-back').hidden = !selectedGroup && !query;
    const groupsVisible = !query && !selectedGroup && stockStatus === 'in';
    $('stock-heading').textContent = query ? 'Search results' : selectedGroup || (groupsVisible ? 'Categories' : 'Out of stock');
    if (groupsVisible) {
      const categories = element('div', undefined, 'stock-grid');
      STOCK_GROUPS.forEach(group => {
        const count = all.filter(item => item.quantity > 0 && groupFor(item) === group).length;
        categories.append(stockTile(group, group, `${count} ${count === 1 ? 'product' : 'products'}`, () => {
          selectedGroup = group; renderInventory(); $('stock-back').focus();
        }));
      });
      list.append(categories);
      if (inCount) list.append(element('h3', 'All in stock', 'section-label'));
    }
    const visible = all.filter(item => query ? item.name.toLowerCase().includes(query) :
      (stockStatus === 'in' ? item.quantity > 0 : item.quantity === 0) && (!selectedGroup || groupFor(item) === selectedGroup))
      .sort((a, b) => Number(b.quantity > 0) - Number(a.quantity > 0) || a.name.localeCompare(b.name));
    if (!visible.length) {
      list.append(element('p', query ? 'No matching products.' : 'No products here yet.', 'muted'));
      return;
    }
    const grid = element('div', undefined, 'stock-grid');
    for (const product of visible) {
      const tile = stockTile(groupFor(product), product.name, product.quantity ? stockLabel(product) : 'Out of stock', null, true);
      if (product.cycles.length) {
        const days = product.cycles.at(-1).days;
        tile.firstElementChild.append(element('small', `Last cycle: ${days} ${days === 1 ? 'day' : 'days'}`, 'stock-cycle'));
      }
      if (product.quantity > 0) {
        const finish = button('', () => {
          if (!changeProduct(product, { ...product, quantity: 0 }, 'consume')) return;
          undo = products().find(item => item.id === product.id);
          renderInventory();
          list.querySelector('.stock-undo')?.focus({ preventScroll: true });
        }, 'stock-finish');
        finish.setAttribute('aria-label', `Used up: ${product.name}`);
        finish.title = 'Used up';
        finish.append(icon('check'));
        tile.classList.add('has-stock-action');
        tile.append(finish);
      } else {
        const restore = button('Return to In Stock', () => {
          if (product.beforeDepletion) restoreProduct(product);
          else enterReturnQuantity(product);
        }, 'stock-return');
        restore.setAttribute('aria-label', `Return to In Stock: ${product.name}`);
        tile.classList.add('stock-tile-empty');
        tile.append(restore);
      }
      grid.append(tile);
    }
    list.append(grid);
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
    stockStatus = status; selectedGroup = ''; search.value = '';
    renderInventory();
  }
  $('stock-in').addEventListener('click', () => selectStock('in'));
  $('stock-out').addEventListener('click', () => selectStock('out'));
  $('stock-back').addEventListener('click', () => { selectStock('in'); search.focus(); });
  search.addEventListener('input', renderInventory);
  return {
    renderSpending: render,
    countProduct,
    importReceipt,
    addExpense: () => reviewReceipt({ merchant: '', date: dayKey(), totalCents: 0, category: 'Other', lines: [] }, 'Add expense')
  };
}
