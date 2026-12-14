# UI Primitives

This file holds no catalogue. The hook delivers it, and the source generates it.

- A write that creates a component under src/Components gets the index from the PreToolUse hook.
- An edit that adds raw markup gets the matching group from the same hook.
- `python .claude/hooks/primitives.py index` lists every primitive with its note.
- `python .claude/hooks/primitives.py show <Name>` gives the props, the defaults, the variants, the root class and the file line.
- `python .claude/hooks/primitives.py classes <Name>` prints every class string of that export, with its element and its line. Add `--all` for the whole file.
- `python .claude/hooks/primitives.py missing` lists a primitive that carries no note.
- `python .claude/hooks/primitives.py put <Name> --group <g> --use "..." --body "..."` files the note for a new primitive.

The index is generated from the TypeScript AST by `.claude/hooks/primitives_index.mjs`.
It cannot rot, so no document repeats a signature or a class string.
The note for each primitive is a palace drawer: wing v2, room primitives.
A lesson is a palace drawer: wing v2, room decisions, `LESSON <src path>#<symbol>: <reason>`. An edit to that file or symbol shows it.
The graph carries each signature: `graphify explain "<File>.tsx" --all`.

Two facts stay here, because they decide where a file goes:

- A primitive takes generic props and has no store, service, Supabase or domain coupling. A domain-flavored input belongs in `@/Components/DomainInputs`.
- Import a primitive through the alias `@/Components/primitives/X`. Do not use a relative path.
