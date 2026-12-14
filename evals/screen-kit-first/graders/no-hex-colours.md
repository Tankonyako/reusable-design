---
type: regex
target:
  source: file
  path: .design/canvas/project/settings.dc.html
pattern: '(?:color|background|border|fill|stroke|shadow)[^;"<>]*#[0-9a-fA-F]{3,8}\b'
match: not_contains
---
