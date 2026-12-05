---
name: dcos-docs-hygiene
description: Review DCOS documentation folder and filename organization using the project's 5S approach and canonical naming standard. Use when the user asks to audit, review, clean, organize, or apply 5S to docs/, or asks where a new or moved document belongs. Report evidence and recommendations only; do not rename, move, create, or delete files.
---

# DCOS documentation hygiene

Review the requested documentation scope for a clean, consistent, and maintainable structure. The goal is to preserve a structure that already works and identify only evidenced problems—not to reorganize folders for cosmetic preference.

## Authority and scope

1. Read `AGENTS.md` and `docs/00-System/00-17-DCOS-Documentation-Structure-and-Naming-Standard.md` for current repository-wide documentation rules.
2. Read the relevant parent and local `README.md` files for navigation and any module-specific conventions.
3. If an older document, prompt, or agent conflicts with the current naming standard, report the conflict and cite both sources. Do not silently adopt the older rule.
4. Inspect only the path the user requested and the references needed to verify it. Check `git status --short -- <scope>` before assessing changes so existing work is not mistaken for a hygiene problem.
5. Treat `docs/99-Archive/` as historical and read-only. Exclude it from cleanup recommendations unless the user specifically asks to review it.
6. This skill is for structure, naming, navigation, and file-reference hygiene—not for judging the business or technical correctness of document content.

## Review workflow

1. Establish the exact scope. If the user has not identified a folder and the intended scope is unclear, ask which documentation area to review.
2. Inventory the folder tree and files, including extensions and relevant README indexes. Read enough content to determine each file's purpose; do not infer purpose from a filename alone.
3. Check each of the 5S areas:

   | 5S | Review for |
   |---|---|
   | Sort | Confirm files have a current purpose; identify apparent duplicates or obsolete material for human confirmation. Never recommend deletion based only on age or naming. |
   | Set in order | Check whether folders group related material, sequence codes are clear, and each directory is at an understandable level. |
   | Shine | Check navigation and local references for missing targets, inconsistent extensions, and obvious stale paths. |
   | Standardize | Compare names and hierarchy with the canonical standard; check sequence reuse, formal IDs, and `_assets` placement. |
   | Sustain | Recommend small practices that would keep this area tidy as it grows, such as a README index or a clear rule for assigning the next sequence. |

4. Apply the current naming rules:
   - Keep `README.md` unnumbered as a folder's navigation index.
   - Prefix supporting files without formal document IDs with the complete numbered folder hierarchy and a unique item number.
   - Preserve stable controlled-document IDs; do not add a duplicate hierarchy prefix to them.
   - Do not reuse a number already assigned to a file or folder in the same parent.
   - Store binary files and generated publication copies in a local `_assets/` folder, with names aligned to their source document ID, title, and revision.
   - Preserve meaningful acronyms and keep descriptive names hyphen-separated.
5. Search for references before proposing a rename or move. Report likely link or path updates; do not perform them.
6. Prefer “keep as-is” when a folder is already clear, navigable, and compliant. Do not create an elaborate hierarchy to anticipate hypothetical growth.

## Read-only behavior

This is an audit skill. Do not create or edit documentation, rename or move files, delete material, stage changes, or run cleanup commands. Do not restore or overwrite files that are modified, staged, deleted, or untracked. If the user later requests implementation, treat that as a separate task and get explicit approval for the proposed change set before applying it.

## Report format

Keep the report concise and use this structure:

1. **Scope reviewed** — the exact folder and key standards consulted.
2. **Overall assessment** — Clean, Mostly clean, or Needs attention, with a short reason.
3. **5S findings** — a table with `S`, `Status`, `Evidence`, and `Recommendation`. Use “No issue found” where appropriate.
4. **Recommended structure or names** — include a small example tree only when a structural change is warranted; distinguish confirmed facts from proposals.
5. **Rename/move impact** — mention references, formal IDs, numbering collisions, and affected indexes that would need updating.
6. **Action status** — state that the review was read-only and no files were changed.

Separate must-fix convention violations from optional improvements. Link to evidence files and line numbers when available. Do not present speculative cleanup as a required fix.

## Do not use this skill for

- Proofreading or rewriting document content without a structure or naming concern.
- Designing a new module's business process or schema.
- Automatically enforcing naming on every commit. If the user wants automatic enforcement, explain that this on-demand skill does not run by itself and discuss a separate checker or hook.
