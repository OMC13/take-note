## TakeNote 1.2.1 — library sync fixes 🔄

### Fixed
- **The library now stays in sync with the notes folder.** Notes you add, delete, copy or rename in File Explorer (or with a sync app) show up right away, no restart needed.
- **New notes no longer disappear from *All notes*** when the view is set to *Folders* only. If there are no folders, notes are shown; if there are, a hint tells you how many notes are hidden, with a button to show them.
- **Copied `.tnote` files get their own identity.** A note file duplicated in the folder used to share the original's ID, which could make deleting or opening the wrong one. The copy now gets a new ID automatically, and the original keeps its own.
