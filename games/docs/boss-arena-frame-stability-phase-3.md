# Boss Arena: direct production presentation update

## Goal and decisions
Match Crystal Arena's active presentation scheduling more closely, reduce repeating shield overdraw and walking-animation jitter. High is the default; remove Low from the menu and Auto tier selection. Retain Medium, High, Ultra and Auto. User requested direct stage-1 update, without a feature branch or PR. Preserve study authority, motion speed, protection rules, asset-first rendering and silent runtime.

## Before / after and specific solutions
| Cause / risk | Before | After |
| --- | --- | --- |
| Frame pacing | Independent refresh divisor | One active draw per available browser callback |
| Gait | Latest discrete simulation phases | Interpolated periodic gait with position and heading |
| Smoothing | Several exponential pose filters | Single shared interpolation, direct authored pose sampling |
| Follow camera | Additional positional lag | Directly follows interpolated player |
| Shield | Large transparent shell and blended fragments | Opaque packaged energy arcs, original shield state and HUD |
| Walk authoring | Repeated smoothstep/trig channels | Offline 96-interval sampled gait tracks; interpolate adjacent values |
| Display | Auto default, Low selectable | High default; Auto/Medium/High/Ultra |
 
## Architecture
```text
Offline assets + packed gait / cast tracks
                   |
Input -> fixed simulation -> interpolated position, heading, gait
                   |                         |
              study host             authored pose / joints
                                             |
                          opaque shield cues + existing scene
                                             |
                         WebGL2 -> browser animation callback
```

## Implementation sequence and UI
1. Remove the live frame divisor; retain idle throttling and bounded 60 Hz simulation.
2. Interpolate gait with actor positions; snap teleport discontinuities; remove redundant pose smoothing and use gradual ordinary locomotion turning.
3. Generate reproducible gait samples offline; keep dynamic joint transforms and current rigid geometry.
4. Replace both shield domes with narrow opaque energy arcs using already packaged assets; maintain violet/gold guardian state and cyan hero protection, HUD and accessibility.
5. Default to High; remove Low option and bound Auto to Medium/High. Keep internal mesh LOD by screen coverage.
6. Adapt existing Display menu and guide, no new UI design or filenames displayed. Update manual and regression suite.
7. Commit directly to stage-1; run production branch Node tests, deterministic asset verification, and isolated browser smoke checks.

## Limitations
Browser callback rate may be below display refresh and drawing every callback on high refresh can increase GPU work. The new shield looks different from the dome. Gait approximation is bounded but not full offline skeletal animation baking: joint transformations and dynamic poses still run at runtime. The original phone's exact slowdown has not been measured.
