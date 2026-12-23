/**
 * The help-center chunks the answer endpoint retrieves from. One entry per section; the `text`
 * starts with its heading path, so BM25 and the embeddings see the section context.
 * Ids are stable: the retrieval eval labels questions with them.
 */
export interface HelpChunk {
  id: string;
  doc: string;
  text: string;
}

export const HELP_CHUNKS: readonly HelpChunk[] = [
  {
    id: 'b1',
    doc: 'billing/plans',
    text: 'Billing > Plans. Plans: Free, Team at $12 per user per month billed monthly, and Business at $24 per user per month. Annual billing gives two months free.',
  },
  {
    id: 'b2',
    doc: 'billing/refunds',
    text: 'Billing > Refunds. Refunds: annual plans can be refunded within 14 days of purchase. Monthly charges are not refunded after the billing date.',
  },
  {
    id: 'b3',
    doc: 'billing/changing-plans',
    text: 'Billing > Changing plans. Changing plans: upgrades take effect immediately and are prorated for the rest of the billing period. Downgrades take effect at the next renewal.',
  },
  {
    id: 'b4',
    doc: 'billing/failed-payments',
    text: 'Billing > Failed payments. Failed payments: if a card is declined, we retry three times over seven days, then the workspace becomes read-only. Update the card under Settings > Billing.',
  },
  {
    id: 'b5',
    doc: 'billing/invoices',
    text: 'Billing > Invoices. Invoices and VAT: an invoice is emailed on every charge. VAT is added for EU businesses that do not provide a valid VAT number.',
  },
  {
    id: 'a1',
    doc: 'account/password',
    text: 'Account > Password. Password reset: choose Forgot password on the sign-in page. The reset link expires after 30 minutes.',
  },
  {
    id: 'a2',
    doc: 'account/two-factor',
    text: 'Account > Two factor. Two-factor authentication: turn it on under Security. Backup codes are shown once, so store them somewhere safe.',
  },
  {
    id: 'a3',
    doc: 'account/two-factor',
    text: 'Account > Two factor. Lost access to your 2FA device: sign in with one of your backup codes. Without a backup code, contact support; we verify your identity before we can reset two-factor authentication.',
  },
  {
    id: 'a4',
    doc: 'account/delete',
    text: 'Account > Delete. Deleting an account: go to Settings > Account > Delete account. Deleted accounts stay in trash for 30 days, then they are removed permanently.',
  },
  {
    id: 'a5',
    doc: 'account/sso',
    text: 'Account > Sso. Single sign-on with SAML is available on the Business plan only.',
  },
  {
    id: 'd1',
    doc: 'data/export',
    text: 'Data > Export. Exporting your notes: choose File > Export and pick Markdown or PDF. An export contains every note you can access in the workspace.',
  },
  {
    id: 'd2',
    doc: 'data/trash',
    text: 'Data > Trash. Deleted notes stay in Trash for 30 days. Restore them from Trash; after 30 days they are gone and cannot be recovered.',
  },
  {
    id: 'd3',
    doc: 'data/cancellation',
    text: 'Data > Cancellation. After a workspace is cancelled, its data is kept for 90 days and then permanently erased.',
  },
  {
    id: 'd4',
    doc: 'data/backups',
    text: 'Data > Backups. We take daily backups and keep them for 14 days. Backups are used internally for disaster recovery and are not available to customers to restore themselves.',
  },
  {
    id: 's1',
    doc: 'sharing/roles',
    text: 'Sharing > Roles. Roles: a Viewer can read pages, an Editor can also change them, and an Admin can additionally manage members and billing.',
  },
  {
    id: 's2',
    doc: 'sharing/public-links',
    text: 'Sharing > Public links. Public links let anyone with the link view a page. To turn a link off, open Share and choose Stop sharing.',
  },
  {
    id: 's3',
    doc: 'sharing/guests',
    text: 'Sharing > Guests. Guests are free of charge. A guest can be invited to individual pages but not to a whole workspace.',
  },
  {
    id: 's4',
    doc: 'sharing/members',
    text: 'Sharing > Members. When a member is removed, their access ends immediately. Changes they made to documents stay in place.',
  },
  {
    id: 'i1',
    doc: 'api/rate-limits',
    text: 'Api > Rate limits. The API allows 600 requests per minute per workspace. Requests over the limit get a 429 response; wait for the number of seconds in the Retry-After header before retrying.',
  },
  {
    id: 'i2',
    doc: 'integrations/slack',
    text: 'Integrations > Slack. Slack integration: connect it under Integrations. It posts new comments to a channel you choose.',
  },
  {
    id: 'i3',
    doc: 'api/keys',
    text: 'Api > Keys. To create an API key, go to Settings > Developers. The key is shown once, and you can revoke it at any time.',
  },
  {
    id: 'i4',
    doc: 'api/webhooks',
    text: 'Api > Webhooks. Webhook deliveries that fail are retried up to five times with exponential backoff. Events are not lost while the endpoint is unavailable within that window.',
  },
  {
    id: 't1',
    doc: 'troubleshooting/sync',
    text: 'Troubleshooting > Sync. If the sync indicator shows Waiting, check your network connection, then sign out and back in. Offline edits are kept and sync when you reconnect.',
  },
  {
    id: 't2',
    doc: 'troubleshooting/mobile',
    text: "Troubleshooting > Mobile. If the mobile app closes on startup, install the latest version. If it still happens, clear the app cache in your phone's system settings.",
  },
  {
    id: 't3',
    doc: 'troubleshooting/storage',
    text: 'Troubleshooting > Storage. Images can show as broken when the workspace is over its storage quota (1 GB on Free). Images over quota are hidden, not deleted, and return when you free up space.',
  },
  {
    id: 't4',
    doc: 'troubleshooting/search',
    text: 'Troubleshooting > Search. After a bulk import, the search index is rebuilt in the background, which can take up to an hour on large workspaces. Search results are incomplete until it finishes.',
  },
  {
    id: 'x1',
    doc: 'security/data-location',
    text: 'Security > Data location. EU workspaces store data in Frankfurt and US workspaces in Virginia. The location is chosen when the workspace is created and cannot be changed later.',
  },
  {
    id: 'x2',
    doc: 'security/encryption',
    text: 'Security > Encryption. Data is encrypted at rest with AES-256 and in transit with TLS 1.2 or newer.',
  },
  {
    id: 'x3',
    doc: 'security/audit-log',
    text: 'Security > Audit log. The audit log is available on the Business plan. It records sign-ins, role changes and exports for the last 12 months.',
  },
  {
    id: 'p1',
    doc: 'support-copilot/overview',
    text: 'Support Copilot > Overview. Support Copilot helps support agents work through customer tickets. Paste a ticket and it proposes a summary, a category, a priority and suggested next steps. An agent reviews the result, and nothing is saved until the agent approves it.',
  },
  {
    id: 'p2',
    doc: 'support-copilot/analyzing',
    text: 'Support Copilot > Analyzing a ticket. Paste the ticket text (at least 10 characters) and click Analyze. The analysis streams in as it is written. It includes a summary, a category (billing, bug, account, feature request or other), a priority (low, medium, high or urgent) with the reason for it, the customer sentiment, and suggested actions for the agent. Click Cancel to stop; the model call is stopped too.',
  },
  {
    id: 'p3',
    doc: 'support-copilot/priority',
    text: 'Support Copilot > Priority levels. Urgent: an outage, data loss caused by the platform, a security issue, or payments blocked for many customers. High: a core feature broken for one customer, payments blocked for that customer, data the customer deleted by mistake, or an angry customer at risk of leaving. Medium: a problem with a workaround, a wrong or duplicate charge, or a billing question with a deadline. Low: questions, feature requests and cosmetic issues. Tone alone never raises the priority, and a working workaround caps it at medium.',
  },
  {
    id: 'p4',
    doc: 'support-copilot/saving',
    text: 'Support Copilot > Saving a ticket. After an analysis, the model proposes saving the ticket and shows what it will store. Nothing is saved until the agent clicks Approve and save. Reject discards the proposal. Saved tickets appear in the Saved tickets list.',
  },
  {
    id: 'p5',
    doc: 'support-copilot/help-chat',
    text: 'Support Copilot > Help chat. The help chat answers questions from the help center only. Each answer cites the sections it used, and clicking a citation shows that section. If no section covers a question, the chat says so and suggests contacting support.',
  },
  {
    id: 'p6',
    doc: 'support-copilot/data-and-privacy',
    text: 'Support Copilot > Data and privacy. Saved tickets are stored in Postgres. Proposals waiting for approval are kept in the server memory, so they are lost if the server restarts. Ticket text and help-chat questions are sent to the Anthropic API to be analyzed. There are no user accounts or sign-in yet, so anyone who can reach the app can analyze tickets and see saved tickets.',
  },
  {
    id: 'p7',
    doc: 'support-copilot/usage-and-cost',
    text: 'Support Copilot > Usage and cost. Each analysis reports the model used, the input and output tokens, the latency, and the estimated cost. The server logs the same numbers, and sends them to Langfuse when tracing is configured.',
  },
  {
    id: 'p8',
    doc: 'support-copilot/running-locally',
    text: 'Support Copilot > Running locally. Start Postgres with docker compose up -d, then set ANTHROPIC_API_KEY in api/.env (or sign in with the ant CLI). Start the API on port 3000 and the web app on port 4200. Triage quality is checked with npm run eval against 28 labelled tickets; the retrieval and answer evals run with npm run eval:retrieval and npm run eval:answers.',
  },
];
