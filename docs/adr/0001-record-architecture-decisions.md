# 0001: Record architecture decisions

- Status: Accepted
- Date: 2026-12-21
- Supersedes: None
- Superseded by: None

## Context

This repository was extracted as a standalone package, which
[wintermuted/cv](https://github.com/wintermuted/cv) consumes through `startPreview`. Its design is
described only in the [README](../../README.md). It says what
the package does, but not why, or what else was considered. The wintermuted ADR standard defines
one location, format and status vocabulary for decision records across wintermuted repositories,
so contributors and agents can rely on the same layout everywhere. Adopting it is part of the
rollout in [wintermuted/corpo#1](https://github.com/wintermuted/corpo/issues/1).

## Decision

We will record significant architecture decisions in `docs/adr/` following the
[wintermuted ADR standard](https://github.com/wintermuted/corpo/blob/main/adr/STANDARD.md),
starting new ADRs from its
[template](https://github.com/wintermuted/corpo/blob/main/adr/template.md).

We will keep the [index](README.md) current and point coding agents at these records through the
standard's instruction snippet in [`AGENTS.md`](../../AGENTS.md).

## Consequences

- Decisions have one documented location, format and status vocabulary, shared with other
  wintermuted repositories, and agents are told to check them before architectural changes.
- Contributors add or update the index in the same pull request as an ADR, and change direction
  through superseding ADRs rather than rewriting accepted ones.
- Nothing checks the ADR format automatically. Reviewers check it.
