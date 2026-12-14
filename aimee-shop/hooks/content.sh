#!/bin/sh
# macOS, Linux and Git Bash. One script for PreToolUse and PostToolUse.
# Local only: no network, model or browser calls. State is a few ids in a
# session temp folder: no tokens, URLs or merchant content.
#
# Pre:  remind once on CMS and theme reads. Block CMS and theme writes until
#       the content skill loaded. Block block trees nested deeper than the
#       store allows. Block a publish with no current draft check.
# Post: record a loaded skill, successful edits, draft checks and previews.
#
# Strip escaped characters before scanning so quoted argument text cannot
# impersonate a field. Strings are consumed whole.
out=$(awk '
  function safe(s) { return (s ~ /^[a-zA-Z0-9_.:@,-]*$/) ? s : "" }
  function max(a, b) { return a > b ? a : b }
  { json = json $0 }
  END {
    gsub(/\\./, "?", json)
    gsub(/"[^"]*"|[][{}:,]|[^][{}:,"[:space:]]+/, "&\n", json)
    n = split(json, tok, "\n")
    for (i = 1; i <= n; i++) {
      t = tok[i]
      sub(/^[[:space:]]+/, "", t)
      sub(/[[:space:]]+$/, "", t)
      if (t == "") continue
      c = substr(t, 1, 1)
      if (c == "{" || c == "[") {
        d++
        kind[d] = (c == "{") ? "o" : "a"
        key[d] = ""; idx[d] = 0; ek[d] = 1
        typed[d] = 0; any[d] = 0; vc[d] = 0; vb[d] = 0; am[d] = 0
      } else if (c == "}" || c == "]") {
        if (d < 1) continue
        pk = (d > 1 && kind[d-1] == "o") ? key[d-1] : ""
        if (kind[d] == "a") r = am[d]
        else if (pk == "content") r = vb[d]
        else if (typed[d]) r = 1 + vc[d]
        else r = any[d]
        if (d == 2 && key[1] == "tool_input") hgt = r
        d--
        if (d >= 1) {
          if (kind[d] == "a") am[d] = max(am[d], r)
          else {
            any[d] = max(any[d], r)
            if (key[d] == "content") vc[d] = max(vc[d], r)
            if (key[d] == "blocks") vb[d] = max(vb[d], r)
          }
        }
      } else if (c == ":") {
      } else if (c == ",") {
        if (d >= 1) { if (kind[d] == "a") idx[d]++; else ek[d] = 1 }
      } else if (d >= 1 && kind[d] == "o" && ek[d]) {
        key[d] = substr(t, 2, length(t) - 2)
        ek[d] = 0
      } else if (d >= 1) {
        str = (c == "\"")
        v = str ? substr(t, 2, length(t) - 2) : t
        k = (kind[d] == "o") ? key[d] : ""
        if (str && k == "type") typed[d] = 1
        if (d == 1) {
          if (k == "session_id") sid = v
          else if (k == "tool_name") tool = v
          else if (k == "hook_event_name") ev = v
        } else if (key[1] == "tool_input") {
          if (d == 2 && k == "method") method = v
          else if (d == 2 && k == "skill") skill = v
          else if (d == 2 && (k == "tenant" || k == "store")) scoped = 1
          else if (key[2] == "args") {
            if (d == 3 && kind[3] == "o" && (k == "entryId" || k == "id") && v ~ /^[a-zA-Z0-9_-]+$/ && !(v in seen)) {
              seen[v] = 1; ids = ids (ids == "" ? "" : ",") v
            } else if (d == 3 && kind[3] == "a" && idx[3] == 0 && str && v ~ /^[a-zA-Z0-9_-]+$/ && !(v in seen)) {
              seen[v] = 1; ids = ids (ids == "" ? "" : ",") v
            } else if (kind[d] == "a" && d > 3 && kind[d-1] == "o" && key[d-1] == "entryIds") {
              if (v ~ /^[a-zA-Z0-9_-]+$/ && !(v in seen)) { seen[v] = 1; ids = ids (ids == "" ? "" : ",") v }
              else bad = 1
            } else if (k == "version") ver = v
            else if (k == "action") act = v
          }
        } else if (key[1] == "tool_response") {
          if ((k == "isError" || k == "is_error") && v == "true") err = 1
          else if (k == "success" && v == "false") err = 1
          else if (d == 2 && k == "error") err = 1
          else if (str) {
            if (v ~ /cms\.entries\.check/) chk = 1
            if (v ~ /cms\.entries\./) cms = 1
          }
        }
      }
    }
    if (sid !~ /^[a-zA-Z0-9_-]+$/) exit
    kindname = ""
    if (tool == "Skill") kindname = "skill"
    else if (tool ~ /__sdk_read$/) kindname = "read"
    else if (tool ~ /__sdk_write$/) kindname = "write"
    else if (tool ~ /__sdk_destructive$/) kindname = "destructive"
    else if (tool ~ /__inspect_cms$/) kindname = "inspect"
    else if (tool ~ /__set_scope$/) kindname = "scope"
    else if (tool ~ /__list_sdk_methods$/) kindname = "list"
    server = tool
    sub(/^mcp__/, "", server)
    sub(/__[a-z_]+$/, "", server)
    printf "ev=%s kind=%s server=%s method=%s skill=%s ids=%s ver=%s act=%s hgt=%d err=%d chk=%d cms=%d scoped=%d bad=%d sid=%s\n",
      safe(ev), kindname, safe(server), safe(method), safe(skill), safe(ids), safe(ver), safe(act),
      hgt, err, chk, cms, scoped, bad, sid
  }
') || exit 0
[ -n "$out" ] || exit 0
eval "$out"
[ -n "$kind" ] || exit 0

# Rule 1: methods that touch the CMS or theme.
cmsm=0
case "$method" in
  cms.*|stores.configuration.*|stores.stylesheet.*) cmsm=1 ;;
esac
# Rule 2: draft edits that make earlier checks and previews stale.
edit=0
case "$method" in
  cms.entries.check|cms.entries.generatePreviewToken|cms.entries.revokePreviewToken|cms.entries.publish|cms.entries.publishDraft|cms.entries.approve|cms.entries.bulkUpdateStatus) ;;
  cms.entries.*) edit=1 ;;
esac
# Rule 3: calls that make an entry live.
publish=0
case "$method" in
  cms.entries.publish|cms.entries.publishDraft|cms.entries.approve) publish=1 ;;
  cms.entries.bulkUpdateStatus) case "$act" in publish|publish-draft|approve) publish=1 ;; esac ;;
esac

umask 077
state="${TMPDIR:-/tmp}/aimee-content-$sid"
log="$state/$server.log"

# Entries from $ids that lack a draft check after the last edit.
unchecked() {
  [ -f "$log" ] || { echo "$ids"; return; }
  awk -v want="$ids" '
    $1 == "edit" { split("", ok) }
    $1 == "check" { ok[$2] = 1 }
    END {
      n = split(want, w, ",")
      for (i = 1; i <= n; i++) if (!(w[i] in ok)) out = out (out == "" ? "" : ",") w[i]
      print out
    }' "$log"
}
deny() {
  printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"%s"}}\n' "$1"
  exit 0
}

case "$ev" in
PreToolUse)
  case "$kind" in
    inspect) ;;
    read|write|destructive) [ "$cmsm" = 1 ] || exit 0 ;;
    *) exit 0 ;;
  esac
  if [ ! -e "$state/loaded" ]; then
    case "$kind" in
      write|destructive)
        deny "Load the Aimee content skill first (aimee:content or aimee-dev:content), then make this call. A reminder is not enough for edits. This call was not sent."
        ;;
    esac
    mkdir -p "$state" 2>/dev/null || exit 0
    ( set -C; : > "$state/reminded" ) 2>/dev/null || exit 0
    IFS= read -r line < "${0%/*}/reminder.json" && printf '%s\n' "$line"
    exit 0
  fi
  case "$kind" in write|destructive) ;; *) exit 0 ;; esac
  if [ "$hgt" -gt 3 ]; then
    deny "This call nests blocks $hgt levels deep. A store allows 3 (a root block plus two levels of children), and a reusable section starts a new count. Nothing was sent. Remove the extra wrapper or move the inner group into a reusable section placed with a module block, then send it again."
  fi
  if [ "$publish" = 1 ] && [ -n "$ids" ] && [ ! -e "$state/$server.nocheck" ]; then
    missing=$(unchecked)
    if [ -n "$missing" ]; then
      deny "No current draft check for entry $missing: it was not checked, or it changed after the last check. This publish was not sent. Finish every edit, read cms.entries.check with query.version draft for each entry, tell the user the result and get their approval for the exact scope, then publish once. If cms.entries.check is not in list_sdk_methods, say so instead."
    fi
  fi
  ;;
PostToolUse)
  [ "$err" = 0 ] || exit 0
  case "$kind" in
    skill)
      case "$skill" in aimee:content|aimee-dev:content) ;; *) exit 0 ;; esac
      mkdir -p "$state" 2>/dev/null && : > "$state/loaded"
      ;;
    scope)
      # A new scope is a new store: forget earlier evidence.
      [ "$scoped" = 1 ] && rm -f "$log" "$state/$server.nocheck"
      ;;
    list)
      [ "$cms" = 1 ] || exit 0
      mkdir -p "$state" 2>/dev/null || exit 0
      if [ "$chk" = 1 ]; then rm -f "$state/$server.nocheck"; else : > "$state/$server.nocheck"; fi
      ;;
    read)
      [ "$method" = cms.entries.check ] && [ "$ver" = draft ] && [ -n "$ids" ] || exit 0
      mkdir -p "$state" 2>/dev/null || exit 0
      for id in $(echo "$ids" | tr , ' '); do printf 'check %s\n' "$id" >> "$log"; done
      ;;
    write|destructive)
      mkdir -p "$state" 2>/dev/null || exit 0
      if [ "$method" = cms.entries.generatePreviewToken ] && [ -n "$ids" ]; then
        for id in $(echo "$ids" | tr , ' '); do printf 'preview %s\n' "$id" >> "$log"; done
      elif [ "$edit" = 1 ]; then
        stale=0
        if [ -f "$log" ]; then
          stale=$(awk '$1 == "edit" { n = 0 } $1 == "check" || $1 == "preview" { n = 1 } END { print n + 0 }' "$log")
        fi
        echo edit >> "$log"
        if [ "$stale" = 1 ]; then
          printf '%s\n' '{"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":"This edit makes the earlier draft check and preview link stale. Finish ordering and every other edit, then run cms.entries.check on the draft for each entry and generate a fresh preview link. Report what you checked, not what you expect."}}'
        fi
      fi
      ;;
  esac
  ;;
esac
exit 0
