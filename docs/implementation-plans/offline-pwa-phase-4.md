# StudyVerse Offline PWA phase 4 — Large games

## Goals and decisions

Allow creators to move larger editable games between devices and keep the current scene playable while preparing the next area. Use the existing PWA interface, browser storage APIs, guest asset broker, resource tracker and offline decoder workers. Keep marketplace quotas, payment checks, sandbox permissions and per-format validation unchanged.

## Before and after

| Cause | Earlier behavior | Change |
| --- | --- | --- |
| Offline archives had a separate 512 MiB cap and copied payloads into another set of buffers | A game could fit the marketplace but exceed editable export limits | Support 2 GiB including source and metadata. Snapshot asset chunks and yield during CRC processing |
| Storage was checked at save time | Large imports could read the entire game before discovering insufficient space | Check planned unique asset paths and total bytes before reading asset bodies, then recheck at save |
| Progressive loads used two readers and item counts regardless of size | A large decode could overlap another and a tiny asset counted as much as a model | Use one startup reader for large jobs or small memory budgets and report declared bytes completed |
| The camera supplied distances and the game selected detail | Game authors needed to adapt tiers themselves | Select detail from current graphics and memory conditions when the tier is omitted |
| Prefetch used a zone count alone | Neighboring scenery could crowd the current scene | Limit speculative GPU allocations using available estimates and protect required transitions |
| Decoder requests ran in submission order | Optional assets could delay queued essentials | Defer background jobs until idle and let foreground jobs take the next available slot |

## Architecture

```mermaid
flowchart TD
  Package[Offline archive] --> Check[Quota and integrity checks]
  Check --> Store[Local asset storage]
  Store --> Broker[Verified range reads]
  Broker --> Stages[Required and optional loads]
  Stages --> Workers[Offline decoder workers]
  Workers --> Scene[Active scene]
  Scene --> Tracker[GPU resource tracking]
  Tracker --> Detail[Automatic model detail]
  Tracker --> Zones[Zone prefetch and cleanup]
  Zones --> Broker
  Detail --> Stages
```

## Behavior and interface

Reuse the existing project storage meter and the Asset Cache & Browser Quota panel in Settings. Display the archive limit in the large asset guidance. Offer Request persistent storage if the browser supports it and persistence is ungranted. Keep storage estimates and browser permission results separate from account usage. Continue to support manual backup and cleanup.

Automatic detail uses authored variants and the current texture target. Distance thresholds retain an 8% switching margin. Explicit tiers remain available. Under pressure, staged loads can skip optional work and the world streamer pauses speculative reads. The destination, active zone, and pinned checkpoint stay protected. GPU estimates include sizes reported by the offline Three.js adapters. Estimates describe tracked resources, not physical device capacity.

## Implementation steps

1. Increase the offline ZIP limit, check capacity up front, preserve checksum validation, and compose the download from smaller parts.
2. Add the persistence request and explain the browser decision in the existing storage panel.
3. Adapt startup concurrency, byte progress, cancellation and optional work to the current working set.
4. Use the graphics preset to select authored model detail and available KTX2 mip levels.
5. Prioritize decoder jobs and release idle workers sooner on low-memory devices.
6. Limit speculative zones, release unused GPU handles and expose streaming statistics to games.
7. Update the manual and creator guidance. Release through the production build and confirm the deployed commit.

## Limits

Editable imports still retain validated game assets in memory. The archive limit is not a guarantee that every device can edit a maximum-sized project. Existing published games need rebuilding to embed these changes. Games must supply model variants and zones to use those features. Runtime performance and maximum-size transfers require separate device validation.
