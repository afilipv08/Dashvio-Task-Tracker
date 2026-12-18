# Dashivo TaskFlow — Change History

## 1.3.0 — 2026-12-18

- Kanban: horizontal / vertical layout toggle (the choice is remembered). Vertical stacks the columns with cards in a grid; moving cards works in both layouts.
- Kanban: touch drag-and-drop with Pointer Events (grip handle or long press), tap opens the card, reorder inside a column, and an "All columns" overview on phones.
- Card Library (next to Card Gallery): save a card with its children, descriptions and checklists, preview it, and add the whole structure to the board with new IDs, unchecked checklists and today's dates. Search, categories, edit, delete with confirmation. Stored in `DB.library`, included in backups, never shown in Tasks, Kanban, Calendar or Gantt until added.

## 1.2.0 — 2026-12-17

- Standard vizual Dashivo: logo fin în meniu, meniu îngust, iconițe mici, fără texte tăiate, favicon propriu și doar numele aplicației în tab (`standard.css`).
- Redo button next to Undo (Ctrl/⌘+Y or Ctrl/⌘+Shift+Z).
- The search bar was removed from the top bar (Ctrl/⌘+K still works).

## 1.1.0 — 2026-12-16

### Added

- Card Gallery as a separate reusable-workflow module.
- Save an active parent task together with all descendants and checklists.
- Create and edit templates directly in the gallery.
- Add, edit and delete child cards inside a template.
- Full workflow preview before deployment.
- Add to Board with start date, Kanban destination and optional assignee override.
- Search by title, description, tags, category or child-card name.
- Filter by category and sort by update date, name or usage.
- Duplicate and delete gallery templates.
- Usage counter for each template.
- Gallery data in JSON backup and per-account storage.

### Behaviour and data safety

- Gallery templates are stored in `DB.gallery`, separately from active `DB.tasks`.
- Templates do not appear in Dashboard, Tasks, Calendar, Kanban, Matrix or Gantt.
- Deployment generates new IDs for every card and checklist item.
- Parent/child relationships are rebuilt using the new IDs.
- Completion, progress and checklist state reset on every deployment.
- Editing a deployed task cannot modify its source template.
- Existing TaskFlow data is migrated automatically by adding an empty gallery.

### Updated

- Task editor now includes **Save to Gallery**.
- Navigation and Guide now include Card Gallery.
- Setup reset now explicitly includes Card Gallery.
- Application version updated from 1.0 to 1.1.

## 1.0.0 — Baseline

- Original attached Dashivo TaskFlow application, preserved unchanged as `Dashivo-TaskFlow-v1.0-original.html`.
