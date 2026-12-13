#!/bin/sh
# macOS, Linux and Git Bash. Strip escaped characters before scanning simple
# identifiers so quoted argument text cannot impersonate a field.
decision=$(awk '
  { json = json $0 }
  END {
    gsub(/\\./, "?", json)
    gsub(/[[:space:]]*:[[:space:]]*/, ":", json)
    if (!match(json, /"session_id":"[a-zA-Z0-9_-]+"/)) exit
    id = substr(json, RSTART+14, RLENGTH-15)
    if (json ~ /"tool_name":"Skill"/) {
      if (json ~ /"skill":"aimee(-dev)?:content"/) print "loaded " id
    } else if (json ~ /"method":"(cms|stores\.configuration)\./) print "remind " id
  }
') || exit 0
[ -n "$decision" ] || exit 0
umask 077
mkdir "${TMPDIR:-/tmp}/aimee-content-${decision#* }" 2>/dev/null || exit 0
case "$decision" in
  remind*) cat "$CLAUDE_PLUGIN_ROOT/hooks/reminder.json" ;;
esac
exit 0
