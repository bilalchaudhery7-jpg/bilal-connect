# Performance and Anti-Hang Engineering Plan

## Main causes to guard against
- Unbounded Firestore reads and large chat histories.
- Realtime listeners left active after leaving a screen.
- Repeated event handlers, duplicate SDK initialization, and duplicated scripts.
- Large uncompressed media and synchronous heavy work on the main thread.
- Excessive DOM updates and rendering every message in a long conversation.
- Infinite retry loops, request storms, and poor offline/reconnect handling.
- Memory leaks from timers, subscriptions, media tracks, and object URLs.

## Required implementation patterns
- One centralized Firebase initialization module and one OneSignal initialization path per platform.
- A lifecycle/subscription registry: every onSnapshot listener returns a disposer; dispose on route change, chat switch, sign-out, and app teardown.
- Paginated message loading (cursor-based); fetch a bounded recent page, load older messages on demand.
- Query limits and explicit indexes; never issue an unbounded collection read for user-facing lists.
- Debounced search and cancellation/ignore of stale async results.
- Lazy route/module loading and lazy media rendering.
- Resize/compress image uploads; validate media type and size before upload; generate thumbnails where supported.
- Bounded retries with exponential backoff and jitter; no rapid retry loops.
- Keep only visible/near-visible messages mounted for very long conversations; virtualize when needed.
- Clean up timers, event listeners, MediaStream tracks, object URLs, and WebRTC peer connections.
- Use optimistic UI carefully with rollback on failed writes and clear pending/failed indicators.
- Avoid storing full chat histories or large blobs in localStorage.
- Use cache/offline persistence deliberately and handle stale data safely.

## Performance test gates
- No duplicate active chat listeners after repeated chat switching.
- No active message listeners after sign-out.
- Chat history loads in bounded pages and older history loads only on request.
- No unbounded Firestore collection queries in normal user flows.
- No unhandled promise rejections or console errors during core flows.
- No repeated request loop when offline or when permission is denied.
- Media upload rejects oversized/unsupported files and reports progress/failure.
- Test low-memory Android and throttled/unstable network conditions.
- Record cold-start, route transition, message-send, and scroll performance.
- Inspect memory after repeated navigation, chat switching, call start/end, and sign-in/out.

## Release observability
- Capture structured client errors without secrets or message contents.
- Track crash/error rates, request failures, push registration failures, and WebRTC connection outcomes.
- Add an admin health view backed by authorized aggregate diagnostics; do not expose private message content.
