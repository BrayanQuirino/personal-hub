# Spending and Inventory

Open **Spending → Overview** to see recorded MXN expenses. **Spending over time** starts with the current local week, Monday through Sunday. Pinch on the chart or select **Daily**, **Weekly**, **Monthly** or **Yearly** to change scale. Swipe horizontally on the chart or use the period arrows. Select a bar to see its exact MXN amount and date. Daily also shows the day's receipts after selecting the bar because receipts record the date only. Weekly and monthly show daily bars. Yearly shows monthly bars.

In **Settings → Spending**, **Add expense** records a total without updating stock and **Count product** sets the amount currently on hand. Reuse the same product name and unit in subsequent imports, or change them in the receipt review to match the existing product.

## Monthly forecast

The next calendar month is estimated independently of the selected chart period. The model needs recorded purchases in at least three complete months covering at least eight weeks, with a purchase in the last 45 days. It uses up to 12 complete months and gives more weight to recent daily category spending. It adjusts variable spending modestly using the last four complete weeks and the four before them, caps atypical observations, and adds stable monthly payments detected by merchant, category, cadence and amount. A range based on the spread of adjusted historical months is available with at least six observed months. It is an indication of past variability. The historical comparison uses actual monthly totals, including exceptional purchases. Forecast values stay out of the ledger and actual spending totals.

## 14-day forecast

The indicator beside **Spent this month** covers tomorrow through the fourteenth local day. Select it to see expected replacements, recurring charges, and the estimate for other spending. It combines three sources:

- For each inventory product, estimate one replenishment when it is out of stock or projected to run out in the window. Use the median quantity and unit price from up to five recent priced purchases. Estimate time remaining from recorded depletion cycles, falling back to the median interval between purchase dates. This assumes recent usage and package sizes still apply. Items needing a count or without a recent price are disclosed separately when applicable.
- Detect monthly or twice-monthly charges with a consistent merchant, category, purchase date, and amount over three complete months. Use the typical expense after subtracting matched product lines and skip a matching charge already recorded for its expected month. An activity such as **Give Gasto** supplies a reminder date. Its amount must be in the receipt history for the model to estimate it.
- Estimate remaining spending from up to eight complete weeks, after removing matched inventory lines and recognized monthly charges. Limit atypical weeks and scale the weekly mean to two weeks. This component needs four weeks with recorded purchases and at least one purchase in the last 21 days.

The same purchase is assigned to one component. Sparse histories show a partial estimate when specific purchases are supported, or **More history needed**. The figure covers recorded behavior, does not include unrecorded expenses, and is separate from actual spending.

## Receipt import

Ask for a Personal Hub receipt JSON after sharing a photo in the chat. Save the file to Files, then choose **Settings → Spending → Import receipt**. Check the total, open any flagged items and confirm which items belong in inventory. Save once. Product names should be consistent across tickets. Each line amount is the full line cost in cents after discounts. The receipt category covers any amount left over. An optional line note flags details to check before saving.

```json
{
  "format": "personal-hub-receipt",
  "version": 1,
  "currency": "MXN",
  "receipt": {
    "merchant": "Example shop",
    "date": "2026-12-08",
    "totalCents": 9400,
    "category": "Groceries",
    "lines": [
      { "name": "Eggs", "quantity": 12, "unit": "unit", "cents": 5400, "category": "Groceries", "stock": true },
      { "name": "Tomatoes", "quantity": 1, "unit": "kg", "cents": 4000, "category": "Groceries", "stock": true }
    ]
  }
}
```

Categories are Groceries, Household, Eating out, Transport, Health and Other. Units are unit, pack, carton, bottle, bag, kg, g, L and mL. Keep receipt images and imported files out of the repository.

## Stock and another iPhone

Use the **Category** filter to narrow the inventory table. Search displays matching products in separate **In stock** and **Out of stock** groups. Tap the checkmark in the **Status** column to switch between them. Returning an item restores its saved count and reverses the depletion entry, even after a reload. An older item without a saved count moves to **In stock** with **Count needed**. To supply the count, use **Count product** with the same name and unit. A measured cycle runs from the purchase that started the stock until the stock reaches zero. Adding more before running out extends that cycle. A manual adjustment clears the start date when the quantity changes.

Use **−** and **+** to remove or add one unit, pack, carton, bottle or bag. **−** moves the product to **Out of stock** when its count reaches zero. **+** on an out-of-stock product starts a fresh count at one. The checkmark still restores the previous count when available.

Tap a product to edit its name, count, measurement, or packaging. To convert two cartons of eggs, enter **2** with **carton** as the measurement, select **carton** for the packaging, and enter **12** individual units per package. The app saves **24 units** on the same product. The receipt retains its original price and quantity. The editor shows the latest linked purchase total and calculated price per unit. Old names and compatible units still match future imports. The app rejects ambiguous conversions, conversions that would lose precision, and identities that already belong to another product.

The same GitHub Pages app works as an installable PWA on both phones. Use **Settings → Export JSON backup** on the old phone and move the file with AirDrop or Files. On the new phone, add Personal Hub from Safari to the Home Screen, open it from its icon, and use **Settings → Restore selected backup**. Restoring replaces local data. Each phone subsequently keeps its own local records.

## Shared receipt feed

Chat-managed purchases are appended to `docs/data/receipts.json` (public, no sensitive data). The app fetches the feed on launch, foreground, reconnect and once per minute while visible. Each validated receipt is imported through the existing domain logic, with exact receipt-key deduplication. Existing local stock and expenses are preserved. Treat the feed as append-only: editing a published receipt changes its identity; deleting a local receipt does not delete the remote record and it may be imported again. Local edits are not uploaded. To correct a published purchase, coordinate a migration rather than changing a receipt already imported. The feed is not included in the offline shell cache.

## Shared activities

`docs/data/activities.json` accepts one-time activities with a stable `chat-` ID, title, category, local date and duration in minutes. Imported activities are not overwritten on subsequent syncs, preserving local completion and edits. Keep public activity titles generic; do not publish medical or other sensitive details. The feed is append-only; deleting an imported activity locally can cause it to return.

The two existing **Give Gasto** reminders recur on the 15th and 30th. The second appears on the last day of a shorter month and returns to the 30th the following month. Activities and Calendar use the same records, and sync recognizes an equivalent monthly reminder already on the device.

## Shared calendar

`docs/data/calendar.json` holds annual birthdays (month/day) and one-time calendar events (local date, stable ID, title). The header shows the next Calendar entry and prefers a dated event when it shares a date with a birthday. Entries with dates only remain eligible through that local day. The five-day birthday reminder list remains available in Settings. A successful sync updates or removes shared dated events by their reserved `chat-` IDs. Birthdays continue to merge by birthday key with entries imported on the device.

## Shared lists

`docs/data/lists.json` contains public checklist titles and items with stable chat IDs. Sync merges by list ID (or matching title) and item ID, preserving local checkmarks and edits. Deleted shared items may reappear. Do not put sensitive notes in this public feed.
