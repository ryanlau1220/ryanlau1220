# Guestbook setup

The Guestbook is intentionally disabled until its Cloudflare resources and secrets are configured. The UI stays present, but it cannot accept comments without every required protection in place.

## 1. Create and bind D1

From `apps/portfolio`:

```sh
pnpm exec wrangler d1 create portfolio-visitor-log
```

Copy the returned `database_id` into `wrangler.jsonc`:

```jsonc
{
  "d1_databases": [
    {
      "binding": "VISITOR_LOG_DB",
      "database_name": "portfolio-visitor-log",
      "database_id": "paste-the-returned-id-here"
    }
  ]
}
```

Apply the schema locally first if desired, then to production:

```sh
pnpm exec wrangler d1 execute portfolio-visitor-log --local --file migrations/0001_visitor_log.sql
pnpm exec wrangler d1 execute portfolio-visitor-log --remote --file migrations/0001_visitor_log.sql
```

## 2. Configure Turnstile

In the Cloudflare dashboard, add both `ryanlau1220.dev` and `portfolio.ryanlau1220.workers.dev` to the existing Turnstile widget’s hostname list. Keep its existing site key and secret. Configure the public site key and comma-separated allowed production hostnames under `vars` in `wrangler.jsonc`:

```jsonc
{
  "vars": {
    "TURNSTILE_SITE_KEY": "your-public-site-key",
    "VISITOR_LOG_HOSTNAME": "ryanlau1220.dev,portfolio.ryanlau1220.workers.dev"
  }
}
```

Set the private Turnstile key and a new random rate-limit salt as Worker secrets. You can generate the secret using `openssl rand -hex 32` in the terminal:

```sh
pnpm exec wrangler secret put TURNSTILE_SECRET_KEY
pnpm exec wrangler secret put VISITOR_LOG_RATE_LIMIT_SALT
```

The Worker validates the token server-side, checks the Turnstile action and requires its hostname to match both the current request and the configured allowlist, stores only a salted visitor fingerprint, and never stores the raw IP address.

## 3. Guestbook live updates

The first Portfolio deploy creates the SQLite-backed `GuestbookRoom` Durable Object. The browser opens a same-origin WebSocket while the guestbook is open. The Worker broadcasts only after D1 accepts the comment, and reconnecting browsers refresh the recent entries from D1. WebSocket Hibernation keeps idle connections open. No separate realtime credentials are required.

## Safeguards included

- Turnstile server-side validation with a single-use token.
- Same-origin write requests.
- Hidden honeypot field for unsophisticated bots.
- Plain-text comments only: links and markup are rejected.
- 100-word comment limit, a 1,000-character safety cap, and a 40-character name limit.
- Maximum two posts per ten minutes and six posts per visitor per day.
- Duplicate-comment prevention for one day.

Direct publishing still needs occasional owner attention. If a comment must be removed before an owner-only moderation view is added, delete it directly from `visitor_log_entries` with the Cloudflare D1 dashboard or Wrangler.

## Site URLs

`SITE_URL`, `DIARY_URL`, `AGENT_URL`, `DOCS_URL` and `CF_ANALYTICS_TOKEN` are public values under
`vars` in `wrangler.jsonc`. Copy the URL values from `.env.example` into `.env` so canonical links,
the sitemap, robots.txt and the footer use `localhost` during `pnpm dev`. Set `DIARY_URL`,
`AGENT_URL` or `DOCS_URL` to an empty string to hide its corresponding footer link. The analytics
beacon only loads outside development.

## Contact form and email routing

The contact form posts to the Portfolio Worker. It uses the same Turnstile widget as the guestbook with its own `portfolio-contact` action, and sends plain-text email through the `CONTACT_EMAIL` binding. The recipient is the verified inbox in Wrangler configuration. The visitor's validated email address is used only for replies.

- Enable Email Sending on `notifications.ryanlau1220.dev` and verify the destination inbox in Cloudflare Email Service.
- Enable Email Routing for `ryanlau1220.dev` and create a literal rule forwarding `contact@ryanlau1220.dev` to the same verified inbox. Confirm the required MX records are present in Cloudflare DNS.
- Add a second literal forwarding rule for `contact@notifications.ryanlau1220.dev` to the same inbox so replies sent directly to the sender address reach you.
- Local Workers simulate email delivery. Use a dedicated Turnstile widget limited to your local hostnames, or use [Cloudflare's test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) with a loopback URL.
- After building Portfolio, run `pnpm --filter portfolio-app test:services` from `apps/` to exercise local email submission and the guestbook WebSocket with simulated Turnstile.
- After deployment, submit a contact message and confirm it arrives with the expected reply address. Send a separate message to the public alias to verify inbound forwarding. Retire the old service credentials after both checks pass.

[Cloudflare Email Sending](https://developers.cloudflare.com/email-service/get-started/send-emails/) · [Cloudflare Email Routing rules](https://developers.cloudflare.com/email-service/configuration/email-routing-addresses/)
