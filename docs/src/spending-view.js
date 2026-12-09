import { dayKey, periodBounds, productKey, receiptKey, saveReceipt, setStock, spendingSummary, stockGroup,
  SPENDING_CATEGORIES, STOCK_UNITS, STOCK_GROUPS, initializeChecklists, saveChecklist, saveChecklistItem } from './domain.js';
import { decodeReceipt, MAX_RECEIPT_BYTES, validateReceipt } from './schema.js';
import { icon } from './activity-icons.js';

const money = new Intl.NumberFormat('en-MX', { style: 'currency', currency: 'MXN', currencyDisplay: 'narrowSymbol' });
const amount = cents => money.format(cents / 100);
const options = values => values.map(value => [value, value]);
const stockLabel = product => `${product.quantity} ${product.unit}${product.quantity !== 1 && ['unit', 'pack', 'carton', 'bottle', 'bag'].includes(product.unit) ? 's' : ''}`;
const daysLabel = days => `${days} ${days === 1 ? 'day' : 'days'}`;
const groupFor = product => product.group ?? stockGroup(product.name);
const inventoryArt = { Fridge: 'meal', Pantry: 'basket', Produce: 'cook', Household: 'basket' };
const resembles = (a, b) => a.date === b.date && a.totalCents === b.totalCents &&
  a.merchant.trim().toLowerCase().replace(/\s+/g, ' ') === b.merchant.trim().toLowerCase().replace(/\s+/g, ' ');

export function createSpendingView({ $, store, commit, element, button, openDialog, closeDialog,
  modal, modalBody, field, choice, check, formError, formatDate, notice }) {
  let month = '';
  let undo = null;
  let stockStatus = 'in';
  let selectedGroup = '';
  let stockPage = 0;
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

  function receiptDetails(receipt) {
    openDialog(receipt.merchant);
    modalBody.append(line(formatDate(receipt.date), receipt.category, `${amount(receipt.totalCents)} MXN`));
    for (const item of receipt.lines) modalBody.append(line(item.name, `${stockLabel(item)} · ${item.category}`, amount(item.cents)));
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
    summary.append(element('h2', 'By category'));
    current.categories.forEach(([category, cents]) => {
      const row = button('', () => {
        openDialog(category);
        current.entries.forEach(receipt => {
          const matching = receipt.lines.filter(item => item.category === category);
          const remainder = receipt.category === category ? receipt.totalCents - receipt.lines.reduce((sum, item) => sum + item.cents, 0) : 0;
          const subtotal = matching.reduce((sum, item) => sum + item.cents, remainder);
          if (subtotal) modalBody.append(line(receipt.merchant, formatDate(receipt.date), amount(subtotal)));
        });
      }, 'spending-row-button');
      row.append(line(category, '', amount(cents)));
      row.dataset.category = category;
      summary.append(row);
    });
    summary.append(element('h2', 'Recent entries'));
    current.entries.forEach(receipt => {
      const row = button('', () => receiptDetails(receipt), 'spending-row-button');
      row.append(line(receipt.merchant, formatDate(receipt.date), amount(receipt.totalCents)));
      summary.append(row);
    });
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

  function changeProduct(product, fields, kind) {
    return commit(next => {
      if (product && JSON.stringify(next.spending?.products.find(item => item.id === product.id)) !== JSON.stringify(product)) {
        throw new Error('Stock changed. Reopen the product and try again.');
      }
      if (!product && (next.spending?.products ?? []).some(item => productKey(item.name, item.unit) === productKey(fields.name, fields.unit))) {
        throw new Error('This product already exists. Open it from Inventory to update the count.');
      }
      setStock(next, fields, dayKey(), kind);
    }, kind === 'consume' ? 'Consumption recorded.' : 'Count saved.');
  }

  function productDialog(product, kind = 'count') {
    openDialog(kind === 'consume' ? `Use ${product.name}` : product?.name ?? 'Count product');
    const form = element('form');
    if (product) {
      form.append(line('On hand', `Updated ${formatDate(product.updated)}`, stockLabel(product)));
      const cycles = product.cycles.map(cycle => cycle.days).sort((a, b) => a - b);
      if (cycles.length) {
        const middle = Math.floor(cycles.length / 2);
        const typical = cycles.length % 2 ? cycles[middle] : (cycles[middle - 1] + cycles[middle]) / 2;
        form.append(line('Last stock cycle', '', daysLabel(product.cycles.at(-1).days)));
        if (cycles.length >= 3) form.append(line('Typical stock cycle', `${cycles.length} recorded cycles`, daysLabel(typical)));
      }
    }
    const name = product ? null : field(form, 'Product name', 'text');
    if (name) { name.required = true; name.maxLength = 100; }
    const unit = product ? null : choice(form, 'Unit', options(STOCK_UNITS), 'unit');
    const group = kind === 'count'
      ? choice(form, 'Inventory category', [['', 'Automatic'], ...options(STOCK_GROUPS)], product ? groupFor(product) : selectedGroup)
      : null;
    const quantity = field(form, kind === 'consume' ? 'Amount used' : 'Quantity on hand', 'number', kind === 'count' ? product?.quantity : '');
    quantity.required = true; quantity.min = kind === 'consume' ? '0.001' : '0';
    quantity.max = kind === 'consume' ? String(product.quantity) : '1000000'; quantity.step = '0.001';
    const error = formError(form);
    const save = element('button', kind === 'consume' ? 'Save consumption' : 'Save count', 'primary wide');
    save.type = 'submit'; form.append(save);
    if (product && kind === 'count') {
      if (product.quantity) {
        const finish = button('', () => {
          if (!changeProduct(product, { ...product, quantity: 0 }, 'consume')) return;
          undo = { previous: product, saved: products().find(item => item.id === product.id) };
          closeDialog(); renderInventory(); search.focus();
        }, 'stock-finish');
        finish.setAttribute('aria-label', `Used up: ${product.name}`);
        finish.append(element('span', 'Used up'), icon('check'));
        form.append(finish, button('Use some', () => productDialog(product, 'consume'), 'secondary wide'));
      }
      form.append(button('Add to shopping list', () => {
        if (commit(next => {
          initializeChecklists(next);
          const listId = next.lists.find(item => /^(groceries|shopping list|lista de compras)$/i.test(item.title))?.id ??
            saveChecklist(next, 'Groceries');
          const list = next.lists.find(item => item.id === listId);
          if (!list.items.some(item => !item.checked && item.text.toLowerCase() === product.name.toLowerCase())) {
            saveChecklistItem(next, listId, { text: product.name });
          }
        }, 'Product added to your shopping list.')) closeDialog();
      }, 'secondary wide'));
    }
    form.addEventListener('submit', event => {
      event.preventDefault();
      const value = Number(quantity.value);
      const fields = { name: product?.name ?? name.value.trim(), unit: product?.unit ?? unit.value,
        group: group?.value || undefined,
        quantity: kind === 'consume' ? Math.round((product.quantity - value) * 1000) / 1000 : value };
      if (changeProduct(product, fields, kind)) closeDialog();
      else error.textContent = $('notice').textContent;
    });
    modalBody.append(form);
  }

  function stockTile(group, name, detail, onClick, product = false) {
    const tile = button('', onClick, 'stock-tile');
    tile.dataset.group = group;
    const image = element('img', undefined, 'stock-art');
    image.src = `./assets/activity-${inventoryArt[group]}.webp`;
    image.alt = ''; image.decoding = 'async'; image.loading = 'lazy';
    tile.append(image, element('strong', name), element('span', detail, product ? 'stock-quantity' : 'stock-count'));
    return tile;
  }

  function renderInventory() {
    const list = $('stock-products');
    list.replaceChildren();
    if (undo) list.append(button('Undo last Used up', () => {
      const { previous, saved } = undo;
      const restored = commit(next => {
        const index = next.spending?.products.findIndex(item => item.id === previous.id) ?? -1;
        if (index < 0 || JSON.stringify(next.spending.products[index]) !== JSON.stringify(saved)) {
          throw new Error('Stock has changed since that action.');
        }
        next.spending.products[index] = previous;
      }, 'Previous stock restored.');
      undo = null;
      renderInventory();
      if (restored) search.focus();
    }, 'text-button'));
    const query = search.value.trim().toLowerCase(), all = products();
    const inCount = all.filter(item => item.quantity > 0).length;
    $('stock-in').textContent = `In stock · ${inCount}`;
    $('stock-out').textContent = `Out of stock · ${all.length - inCount}`;
    $('stock-in').setAttribute('aria-pressed', String(stockStatus === 'in' && !query));
    $('stock-out').setAttribute('aria-pressed', String(stockStatus === 'out' && !query));
    $('stock-back').hidden = !selectedGroup && !query;
    const groupsVisible = !query && !selectedGroup && stockStatus === 'in';
    $('stock-heading').textContent = query ? 'Search results' : selectedGroup || (groupsVisible ? 'Categories' : 'Out of stock');
    const grid = element('div', undefined, 'stock-grid');
    if (groupsVisible) {
      STOCK_GROUPS.forEach(group => {
        const count = all.filter(item => item.quantity > 0 && groupFor(item) === group).length;
        grid.append(stockTile(group, group, `${count} ${count === 1 ? 'product' : 'products'}`, () => {
          selectedGroup = group; stockPage = 0; renderInventory(); $('stock-back').focus();
        }));
      });
      list.append(grid);
      return;
    }
    const visible = all.filter(item => query ? item.name.toLowerCase().includes(query) :
      (stockStatus === 'in' ? item.quantity > 0 : item.quantity === 0) && (!selectedGroup || groupFor(item) === selectedGroup))
      .sort((a, b) => Number(b.quantity > 0) - Number(a.quantity > 0) || a.name.localeCompare(b.name));
    if (!visible.length) {
      list.append(element('p', query ? 'No matching products.' : 'No products here yet.', 'muted'));
      return;
    }
    const pageSize = 4, pages = Math.ceil(visible.length / pageSize);
    stockPage = Math.min(stockPage, pages - 1);
    for (const product of visible.slice(stockPage * pageSize, (stockPage + 1) * pageSize)) {
      grid.append(stockTile(groupFor(product), product.name, product.quantity ? stockLabel(product) : 'Out of stock',
        () => productDialog(product), true));
    }
    list.append(grid);
    if (pages > 1) {
      const navigation = element('div', undefined, 'stock-pagination');
      const turnPage = offset => {
        stockPage += offset;
        renderInventory();
        list.querySelector('.stock-tile')?.focus();
      };
      const previous = button('Previous', () => turnPage(-1), 'text-button');
      previous.disabled = stockPage === 0;
      const next = button('Next', () => turnPage(1), 'text-button');
      next.disabled = stockPage === pages - 1;
      navigation.append(previous, element('span', `${stockPage + 1} / ${pages}`, 'muted'), next);
      list.append(navigation);
    }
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
  $('stock-add').addEventListener('click', () => productDialog());
  $('expense-add').addEventListener('click', () => reviewReceipt({ merchant: '', date: dayKey(), totalCents: 0, category: 'Other', lines: [] }, 'Add expense'));
  $('receipt-import').addEventListener('click', importReceipt);
  function selectStock(status) {
    stockStatus = status; selectedGroup = ''; stockPage = 0; search.value = '';
    renderInventory();
  }
  $('stock-in').addEventListener('click', () => selectStock('in'));
  $('stock-out').addEventListener('click', () => selectStock('out'));
  $('stock-back').addEventListener('click', () => { selectStock('in'); search.focus(); });
  search.addEventListener('input', () => { stockPage = 0; renderInventory(); });
  return render;
}
