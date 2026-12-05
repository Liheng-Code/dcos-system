# CLAUDE.md

Claude-specific project wrapper.

Read `AGENTS.md` for the AI-neutral workspace entry point and
`docs/00-System/00-06-DCOS-Coding-Convention.md` for the canonical coding
and naming standard.

## Claude Tool Configuration

- Claude agents: `.claude/agents/*.md`
- Claude skills: `.claude/skills/`
- Claude hooks and settings: `.claude/settings.json`
- Database wipe protection: `.claude/hooks/block-db-wipe.ps1`

Keep Claude-specific behavior in this folder. Do not duplicate the full project
architecture or coding standard in this file.

## Active Project Rules

- Work against local Supabase only.
- Never run database wipe/reset commands.
- A lane may edit only its module paths plus migrations and docs.
- Core files require the main lane.
- Migrations must be additive while parallel lanes are active.
- Use the existing subagent pipeline for lane work.
- Run targeted verification before finalizing changes.

Next.js 16 is not the Next.js 15-era API set. For routing or framework changes,
read the relevant guide in `node_modules/next/dist/docs/`.
