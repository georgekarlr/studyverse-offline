# P07A physical-device and live-account acceptance record

Status: **not executed; explicitly deferred for P07A only** by owner on 2026-12-08. Automated and canonical deployment gates satisfied; see [P07A release acceptance](P07A_RELEASE_ACCEPTANCE.md). Actual observations remain outstanding, not passed.

## Preparation

1. Record exact candidate SHA, all five successful CI job links and canonical production deployment SHA/status. Use an authorized disposable test account, synthetic study sets, sample games and non-sensitive test backups. Do not capture credentials, tokens, private study content or personal account identifiers.
2. Test actual Android Chrome browser and installed PWA; iOS Safari browser and installed PWA; representative tablet and desktop. Record device model, OS/browser version, browser/PWA mode, CSS viewport, device pixel ratio, orientation and actual fullscreen capability. Record unavailable devices as not tested, not passed.
3. Record actual before/after measurement revision, repeatable workload, browser/device, cache state and sample count. Separate app launch, rotation/resize settling, guest frame intervals, memory (where available), and persistence operations. Do not equate synthetic software-rendered FPS with physical performance. No speedup claim without matched baseline.

## Checklist (each applicable environment)

| ID | Procedure | Pass condition |
|---|---|---|
| PHY-01 | Online normal sign-in with active test entitlement; prepare offline access, quit and reopen offline; try separate fresh signed-out profile, reconnect | Correct membership and cached access; fresh signed-out profile denied; no credentials retained in evidence |
| PHY-02 | Dashboard, Library, editor draft, import draft, Manual, Settings, membership, setup, backup review; rotate portrait→landscape→portrait, including keyboard shown | No horizontal page overflow, reachable actions, retained edits, readable safe-area content |
| PHY-03 | Seven Standard types, both layouts/check modes; enter responses and rotate; manual finish and genuine timeout; inspect history | No lost response, timer reset or duplicate result; expected mode-specific grades |
| PHY-04 | Standard custom local DOM/Canvas2D/3D supported projects; rotate, touch edges, keyboard, native fullscreen, exit; retry/next | Actual canvas/backing dimensions and hit alignment where observable; stable intended frame, readable trusted controls |
| PHY-05 | Session source/compiled, four supported frameworks; rotate with answered item, edit/retry, navigate, finish/cancel | Same active guest, timer/answer continuity, trusted grading and exactly one completion |
| PHY-06 | Adventure source/compiled, four supported frameworks; rotate in world, during study, after reward; Save & Exit, Continue | Same active world during rotation; exact checkpoint and receipt behavior, no duplicate reward |
| PHY-07 | IDE source preview, dock/window/minimize/expand, exact portrait/landscape presets, rotate device, fullscreen, edit draft | No preview remount from presentation-only changes, draft retained, reachable controls, correct preset dimensions |
| PHY-08 | Download actual supported runnable files; open offline using supported device/browser file workflow; grade, sample Continue/Reset where applicable | Correct sample-only behavior, no account history writes, reachable menu and exit. Record platform file-opening limits separately |
| PHY-09 | Native fullscreen when available; exit via UI and browser/device back; unsupported/rejected path | CSS fallback usable, same guest, focus/scroll restored; unsupported distinct from rejected and not exercised |
| PHY-10 | Keyboard-only navigation, screen reader landmarks/labels, visible focus, Escape, 200% zoom where supported, light/dark/reduced-motion | No trapped/unreachable action or unreadable controls; no forced orientation or zoom restrictions |
| PHY-11 | Offline backup export, reviewed disposable restore, full restart | Exact test library/history/world/receipt recovery, no real data deletion |
| PHY-12 | Matched baseline/candidate repeated rotation and launch workload | Record actual timing/frame/heap observations and limitations; evaluate regression without inventing universal budgets |

For every row record: run ID, SHA, environment, result (pass/fail/blocked/not tested), concise observation, redacted screenshot or evidence path where appropriate, and follow-up issue. Record platform capability limitations without silently skipping rows. Do not advance to P08 until automated acceptance and canonical deployment of final revision are verified and physical/live-account checks are completed or explicitly deferred for P07A.

## Execution log (blank template, no results claimed)

| Run ID | Exact SHA | Environment | Check ID | Result | Observation / evidence | Follow-up |
|---|---|---|---|---|---|---|
| — | — | — | — | Not tested | — | — |

Owner P07A-specific deferral (2026-12-08): "I explicitly defer P07A physical-device, actual accessibility and live-account acceptance. Record this decision, close P07A, and proceed with P08 Independent Gaming." P07A closed; all physical rows remain not tested. P08 implementation may proceed, Independent stays disabled until its own acceptance. No P08/P09 deferral.
