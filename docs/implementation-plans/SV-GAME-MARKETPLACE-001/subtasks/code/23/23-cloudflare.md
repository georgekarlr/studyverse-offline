# 23 · Cloudflare

[Sequence database, Worker and client activation](../../23-release-order.md) · [Shared progress](../../README.md#progress)

[Offline](23-offline-repo.md) · [Backend](23-backend-repo.md) · [Supabase SQL](23-supabase-update.sql) · [Cloudflare](23-cloudflare.md)

**Worker source** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1)

**Secrets** No new secret or credential rotation for this step.

Coordinate the approved migrations, Worker, maintenance binding and client release in that order. Reuse the fragment from 09 only once. Do not add environment flags for source gates.

## Ordered handoff

1. Record the authorized database migration IDs and approved role scope. Keep request admission closed during the handoff.
2. Retain [fresh routing](../06/06-cloudflare.md) and the [private provider](../08/08-cloudflare.md). Integrate the [dedicated binding and dispatcher](../09/09-cloudflare.md) with the actual approved ID. Preserve unrelated jobs.
3. Record the Worker deployment version serving the compatibility change. Maintain the object-accounting path while objects or reservations remain. Keep the independent recovery path available under its approved role.
4. Only after owner authorization coordinate Worker admission with the existing client origin, binary capability and UI release decisions. Do not use a client flag to override server policy.
5. On containment, stop new admission and client exposure. Preserve existing accounting and recovery. Resolve outstanding requests through the approved restricted process before changing stored data.

The activation switches are source functions. No additional secrets, DNS changes or second Worker are proposed.
