# Api

<!-- id: i1, doc: api/rate-limits -->

## Rate limits

The API allows 600 requests per minute per workspace. Requests over the limit get a 429 response; wait for the number of seconds in the Retry-After header before retrying.

<!-- id: i3, doc: api/keys -->

## Keys

To create an API key, go to Settings > Developers. The key is shown once, and you can revoke it at any time.

<!-- id: i4, doc: api/webhooks -->

## Webhooks

Webhook deliveries that fail are retried up to five times with exponential backoff. Events are not lost while the endpoint is unavailable within that window.
