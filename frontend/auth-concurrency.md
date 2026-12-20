# Authentication concurrency

Login, refresh and logout hold the origin-wide Web Lock until the response body
is consumed, including error responses. An unavailable or rejected Web Lock is
never retried outside that lock. When Web Locks is absent, a shared in-process
queue serializes cookie mutations across API clients in the same tab.

A random localStorage version identifies successful login/logout mutations; it
contains no credentials. Requests check the current version before sending and
before accepting responses. Refresh checks it again after acquiring the lock.
This invalidates old account requests and pending restores even before the
browser delivers a storage event. Delayed events cannot expire a newer login.
Clearing localStorage also invalidates the account.

Storage read/write failures do not turn a completed login/logout into an error.
If storage cannot be read, refreshing an existing account fails closed and
requires login instead of adopting another tab's shared refresh cookie.

Cross-tab cookie serialization requires Web Locks (a secure context in supported
browsers). The queue fallback only coordinates one tab; simultaneous account
changes in multiple tabs without Web Locks are unsupported. Disabled storage
also prevents immediate cross-tab logout notifications. Server authorization
and user ownership checks remain required for every request.

Run `npm exec vitest run src/api/client.test.ts src/api/crossTabAuth.test.ts`
for response ordering, lock rejection, delayed notifications, denied storage and
account invalidation regressions.
