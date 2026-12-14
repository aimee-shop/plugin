#!/bin/sh
# macOS, Linux and Git Bash. Strip escaped characters before scanning simple
# identifiers so quoted argument text cannot impersonate a field.
decision=$(awk '
  { json = json $0 }
  END {
    gsub(/\\./, "?", json)
    # Only inspect root fields and direct children of tool_input. Consume
    # strings whole so braces or method names inside arguments are inert.
    while (match(json, /"[^"]*"[[:space:]]*:?|[][{}]/)) {
      token = substr(json, RSTART, RLENGTH)
      json = substr(json, RSTART + RLENGTH)
      if (token ~ /^[[{]/) {
        if (++depth == 2) input = (key == "tool_input")
      } else if (token ~ /^[]}]/) {
        depth--
      } else if (token ~ /:$/) {
        key = substr(token, 2, index(substr(token, 2), "\"") - 1)
      } else {
        sub(/[[:space:]]+$/, "", token)
        value = substr(token, 2, length(token)-2)
        if (depth == 1 && key == "session_id") id = value
        if (depth == 1 && key == "tool_name") tool = value
        if (depth == 2 && input && key == "method") method = value
        if (depth == 2 && input && key == "skill") skill = value
      }
    }
    if (id !~ /^[a-zA-Z0-9_-]+$/) exit
    if (tool == "Skill") {
      if (skill ~ /^aimee(-dev)?:content$/) print "loaded " id
    } else if (tool ~ /__inspect_cms$/ || method ~ /^(cms|stores\.(configuration|stylesheet))\./) print "remind " id
  }
') || exit 0
[ -n "$decision" ] || exit 0
umask 077
mkdir "${TMPDIR:-/tmp}/aimee-content-${decision#* }" 2>/dev/null || exit 0
case "$decision" in
  remind*) cat "$CLAUDE_PLUGIN_ROOT/hooks/reminder.json" ;;
esac
exit 0
