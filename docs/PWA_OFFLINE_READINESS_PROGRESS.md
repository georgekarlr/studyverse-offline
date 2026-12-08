# Offline readiness progress — post-roadmap enhancement

**Status:** Implementation complete; exact CI/deployment and real-device verification pending. P01–P09 remain closed under the recorded owner decision.

## Goals and decisions
- Show actual required static asset counts during offline preparation in Settings; no simulated percentages, transfer-byte totals, filenames or time estimates.
- Preserve the existing cache verification gate, installation prompt/manual guide, account isolation and offline restart behavior. No new dependencies or storage schema changes.
- Reuse HoloSpace Settings card, existing colors and controls; no new design system.

## Specific causes and solutions
| Before | After |
|---|---|
| Service worker returned a readiness boolean only | Counts from revision-specific cache keys; progress broadcasts after completed writes; backwards-compatible status response |
| Settings reported preparing without measurable feedback | Accessible determinate progress when partial counts are known; indeterminate when unknown or verifying; 100% only after confirmed readiness |
| Failed parallel batch could reject before other cache writes settled | Drain each bounded batch before cleanup; publish failure and retain retry |
| Repeated retry clicks could overlap | Coalesce retry requests and disable action during retry |

## Architecture
```mermaid
flowchart TD
 A[Static build manifest] --> B[Service worker cache preparation]
 B --> C[Revision-specific cache key counts]
 C --> D[Aggregate progress messages]
 B --> E[Existing cache verification]
 E --> F[Single status reply with ready flag and optional counts]
 D --> G[Trusted worker source and validated count parser]
 F --> G
 G --> H[Shared registration state]
 H --> I[Settings progress component]
 H --> J[Existing installation readiness gate]
```

## General and specific logic
Count required unique cache paths, including launch and index aliases, using cache keys; exclude unrelated paths. Publish counts after the launch entries and each bounded six-asset batch. Do not expose paths or user content in progress messages. Existing clients receive exactly one STATUS reply and can ignore added fields. New clients accept aggregate progress only from the current controller or known installing/waiting registration worker, do not let candidate progress displace confirmed readiness of the active cache, and reject invalid counts. A candidate worker's progress is not proof of readiness. Preserve old-worker boolean-only compatibility. Final status is checked against the current controller and generation. On failure, delete incomplete cache after writes settle and allow retry.

## UI
Existing Settings → Offline App & Device Installation. Responsive wrapping label and percentage, accessible native determinate progress, labeled indeterminate indicator with reduced-motion support, count detail, reconnect/error/unavailable states, and verified completion. No filename, byte or ETA display. Install App retains existing behavior. Both manuals explain the new indicator and the difference between cached assets and install readiness.

## Implementation and verification sequence
1. Extend service-worker cache inspection and aggregate progress; preserve fetch/cache policy and STATUS message contract.
2. Add validated count and presentation helpers; track source-bound progress in shared registration state and coalesce retries.
3. Add reusable progress component in existing Settings card, retain install/retry/update actions.
4. Add worker mock-cache and state regression tests; update both manuals and progress log.
5. Verify exact main CI (typecheck, 254 application tests, 25 diagnostics, production PWA build and existing browser regressions), canonical Cloudflare deployment and physical-browser preparation behavior separately. No new P09 acceptance requirement.
