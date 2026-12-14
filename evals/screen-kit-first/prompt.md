---
name: screen-kit-first
description: A new screen is built from the existing kit, with tokens and text styles, and recorded in the manifest.
tags: [kit, screens]
runs: 2
max_turns: 40
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Add a Settings screen to the Tempo app design in this project: a daily focus goal, a sound picker, a notifications switch, and a "Reset history" action that asks for confirmation. Save it as `.design/canvas/project/settings.dc.html`.

The canvas is not reachable from here: skip the sync with the canvas and skip publishing. Work on the local copy only, update the manifest, and run the plugin's lint on the local copy.
