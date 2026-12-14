---
name: brainstorm-variants
description: A brainstorm request makes distinct bs-* variants, records the round, and asks for a pick.
tags: [brainstorm]
runs: 2
max_turns: 40
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Brainstorm 3 different directions for the top of the History screen in the Tempo design (the summary above the list).

The canvas is not reachable from here: skip the sync with the canvas and skip publishing. Work on the local copy only.
