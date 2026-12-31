# Fix: menu clicks do nothing on Seating setup

## What's happening
On the Seating setup page, once there are unsaved changes, leaving the page asks "Leave without saving?" using the browser's built-in confirm popup. Inside the Lovable preview, that popup is often blocked silently and counts as "No", so every menu click is cancelled and nothing appears to happen. Tested: with unsaved changes and the popup declined, clicking Guests keeps you on Seating setup. With no unsaved changes, every menu item works.

Workaround until this is fixed: click **Save changes** at the top of Seating setup, then the menu works again.

## The change
Replace the browser popup with tabla's own dialog, shown inside the app, when you try to leave Seating setup with unsaved changes:

- Title: "Leave without saving?"
- Short text: "You have unsaved seating changes."
- Buttons: **Stay**, **Leave without saving**, **Save and leave**
- Armenian, English and Russian versions together.

Behaviour:
- **Stay** closes the dialog and keeps you on the page with your changes.
- **Leave without saving** discards the changes and opens the page you clicked.
- **Save and leave** saves, then opens the page you clicked; if saving fails, you stay on the page and see the error.
- Pressing Escape or clicking outside works like Stay.
- No unsaved changes: menu clicks go straight through, as now.

## Checks
- In a test browser: make a change on Seating setup, click a menu item, confirm the dialog appears; check each of the three buttons does what's listed above.
- Confirm all menu items still work with no changes, on desktop and phone width, in all three languages.

## Technical details
- `src/routes/_portal/floor-plan.tsx`: switch `useBlocker` to `{ shouldBlockFn: () => dirty, withResolver: true, enableBeforeUnload: () => dirty }` and render an `AlertDialog` (existing shadcn component) driven by `status === "blocked"`, calling `proceed()` / `reset()`. "Save and leave" runs the existing `save.mutateAsync` then `draft.markSaved()`, `setSeatingDirty(false)` and `proceed()`.
- No other page uses `window.confirm`, so this is the only place to change.
