# Spending and Inventory

Open **Spending → Overview** to see recorded MXN expenses by month and a chart for the current local week, Monday through Sunday. In **Settings → Spending**, **Add expense** records a total without updating stock and **Count product** sets the amount currently on hand. Reuse the same product name and unit in subsequent imports, or change them in the receipt review to match the existing product.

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

Tap the checkmark in the top-right corner of a product to switch between **In stock** and **Out of stock**. Returning an item restores its saved count and reverses the depletion entry, even after a reload. An older item without a saved count moves to **In stock** with **Count needed**. To supply the count, use **Count product** with the same name and unit. A measured cycle runs from the purchase that started the stock until the stock reaches zero. Adding more before running out extends that cycle. A manual adjustment clears the start date when the quantity changes.

Use **−** and **+** to remove or add one unit, pack, carton, bottle or bag. **−** moves the product to **Out of stock** when its count reaches zero. **+** on an out-of-stock product starts a fresh count at one. The checkmark still restores the previous count when available.

The same GitHub Pages app works as an installable PWA on both phones. Use **Settings → Export JSON backup** on the old phone and move the file with AirDrop or Files. On the new phone, add Personal Hub from Safari to the Home Screen, open it from its icon, and use **Settings → Restore selected backup**. Restoring replaces local data. Each phone subsequently keeps its own local records.

## Shared receipt feed

Chat-managed purchases are appended to `docs/data/receipts.json` (public, no sensitive data). The app fetches the feed on launch, foreground, reconnect and once per minute while visible. Each validated receipt is imported through the existing domain logic, with exact receipt-key deduplication. Existing local stock and expenses are preserved. Treat the feed as append-only: editing a published receipt changes its identity; deleting a local receipt does not delete the remote record and it may be imported again. Local edits are not uploaded. To correct a published purchase, coordinate a migration rather than changing a receipt already imported. The feed is not included in the offline shell cache.

## Shared activities

`docs/data/activities.json` accepts one-time activities with a stable `chat-` ID, title, category, local date and duration in minutes. Imported activities are not overwritten on subsequent syncs, preserving local completion and edits. Keep public activity titles generic; do not publish medical or other sensitive details. The feed is append-only; deleting an imported activity locally can cause it to return.

## Shared calendar

`docs/data/calendar.json` holds annual birthdays (month/day) and one-time calendar events (local date, stable ID, title). The header shows the next Calendar entry and prefers a dated event when it shares a date with a birthday. Entries with dates only remain eligible through that local day. The five-day birthday reminder list remains available in Settings. A successful sync updates or removes shared dated events by their reserved `chat-` IDs. Birthdays continue to merge by birthday key with entries imported on the device.

## Shared lists

`docs/data/lists.json` contains public checklist titles and items with stable chat IDs. Sync merges by list ID (or matching title) and item ID, preserving local checkmarks and edits. Deleted shared items may reappear. Do not put sensitive notes in this public feed.
