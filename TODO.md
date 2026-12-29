# TODO

Ideas and planned work. Nothing here is promised or scheduled.

## Federation (ActivityPub)

Goal: people can follow an event from Mastodon, Mobilizon or other fediverse software and see
announcements and programme changes without a new account.

Scope: publish only. Bookings and attendee data are never federated, and registration stays on `/book`.

References: [ActivityPub](https://www.w3.org/TR/activitypub/),
[Mobilizon federation](https://docs.mobilizon.org/5.%20Interoperability/1.activity_pub/)

- [ ] Phase 0: schema.org `Event` JSON-LD on the front page (useful on its own, no federation needed)
- [ ] Phase 1: discovery and read-only publishing
  - opt-in setting in Event setup, off by default, needs an HTTPS `PUBLIC_URL`, disabled in demo mode
  - WebFinger, one actor per event, outbox with the `Event` object
- [ ] Phase 2: followers
  - inbox that accepts only `Follow` and `Undo`, answers with `Accept`, ignores everything else
  - HTTP Signatures, signing key and follower list in the database
- [ ] Phase 3: deliveries
  - `Create`, `Update` and `Delete` when the event or programme changes, with a retry queue
- [ ] Security: block fetches to private and local addresses, limit request size and rate
- [ ] Privacy: follower addresses are personal data, so update `docs/GDPR.md`
- [ ] Test against Mastodon, Mobilizon and Gancio

Open questions:

- Which actor type works best across these servers?
- The actor ID is tied to the domain name. What happens to followers when an event moves to a new domain?
- Use a library (for example [Fedify](https://fedify.dev/)) or write the small subset ourselves?
