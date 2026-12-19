# 02-01-01-14 — SMTP Email Setup Checklist

## Digital Construction Operating System (DCOS)

## Module: 02-01-01 User Management & Account Lifecycle (USR)

Doc Status: **Draft — owner checklist**
Version: 0.1
Date: 2026-12-09
Related: `02-01-01-13-Account-Access-Pipeline-Plan.md` (decision D4, Phase 4), `02-01-01-10-Deployment-Notes.md`

---

# 1. Purpose

DCOS sends invite, password-reset and "password changed" emails. In production these need a real mail server, reached over SMTP. This checklist walks the owner through getting one ready. It blocks **Phase 4 only** of the pipeline plan; Phases 1–3 and 5 run on the local test inbox.

# 2. What SMTP details are

DCOS does not deliver email itself. It hands each message to a mail server, which delivers it. Five details are needed:

| Detail | Example |
|---|---|
| Host | `smtp.yourcompany.com` |
| Port | `587` (or `465`) |
| Username | `noreply@yourcompany.com` |
| Password | secret; stored in environment settings, never in the repo |
| Sender address and name | `noreply@yourcompany.com` / "DCOS" |

# 3. Checklist

## Step 1 — Learn the basics (about 1 hour)

- [ ] **SMTP:** the standard way an app sends email through a mail server.
- [ ] **Sending domain:** the domain emails come from, e.g. `yourcompany.com`.
- [ ] **SPF, DKIM, DMARC:** DNS records that prove emails are genuine and keep them out of spam.
- [ ] Read one provider's setup guide (Resend's is clear) — search "transactional email SMTP explained".

## Step 2 — Find out what you already have (about 15 minutes)

- [ ] Does the company own a domain? Which one: ______________________
- [ ] Who can edit its DNS records (domain registrar such as GoDaddy, Namecheap, Cloudflare, or an IT person)? ______________________
- [ ] Does the company use Google Workspace or Microsoft 365 for staff email? ______
- [ ] Expected volume: invites and resets are likely under a few hundred emails a month.

## Step 3 — Pick a provider

| Choice | Best when | Cost |
|---|---|---|
| Resend or Brevo (recommended) | You control the domain's DNS, or can ask someone who does | Free tier is enough |
| Company mailbox (Google or Microsoft) | IT prefers everything in-house | Existing licence |
| Supabase built-in sender | Local testing only; heavily rate-limited, often lands in spam | Free |

- [ ] Provider chosen: ______________________

DCOS only needs the five SMTP details, so switching provider later is easy.

## Step 4 — Set it up (about 30 minutes, plus DNS waiting time)

- [ ] Create the provider account.
- [ ] Add the sending domain.
- [ ] Copy the 2–3 DNS records the provider shows into the domain's DNS settings.
- [ ] Wait until the provider shows the domain as **Verified** (minutes to a few hours).
- [ ] Create an SMTP login or API key.
- [ ] Write down host, port, username, password and sender address.
- [ ] Store the password in a password manager. Do **not** paste it into the repo, docs or chat.

## Step 5 — Hand over for Phase 4

- [ ] Share the details with the developer through a safe route (not the repo).
- [ ] Phase 4 then adds placeholder settings to local config, and the owner puts the real secret values into the production environment.
- [ ] Invite, reset and password-changed templates are built and a test email is sent.
- [ ] Confirm the test email arrives in the inbox, not spam.

# 4. Rough timeline

| Step | Owner effort | Waiting |
|---|---|---|
| 1. Learn | about 1 hour | none |
| 2. Check what you have | 15 minutes | possible reply from IT |
| 3. Pick | 10 minutes | none |
| 4. Set up | 30 minutes | DNS, up to a few hours |
| 5. Hand over | 5 minutes | none |

# 5. Security notes

- Never commit SMTP passwords or API keys. Production values live in the hosting environment's secret settings.
- Use a dedicated sending address (e.g. `noreply@`), not a personal mailbox.
- If a password is ever exposed, rotate it at the provider and update the environment value.
