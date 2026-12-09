# Resident validation

From this repository after `npm ci`:

```bash
./scripts/check-style.sh
npm run check
npm test
```

Tests use scripted loopback inference, never real credentials or paid API
requests. They cover prompt/resource isolation, tool restrictions, manuals,
skills, timing, commentary, budgets, oversized batches, duplicate IDs, and
stopping after uncertain mutations.

Real-core resident checks need a separately built and provisioned c64-host
on PATH and standalone VICE's `c1541`:

```bash
PATH="/path/to/c64-host/zig-out/bin:$PATH" npm run test:host
```

They create temporary profiles, sockets, software roots, writable disks,
and system roots. They do not attach to the live host or use saved disks.
The power test explicitly selects the resolved executable in its temporary
resident.json and copies licensed firmware only when locally available.
Native unit/protocol/equipment coverage belongs to c64-host/docs/results.md.

See [the separation record](repository-split-plan.md) for extraction checks.
