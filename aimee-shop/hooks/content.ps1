# Native Windows when Git Bash is absent. Same rules as content.sh, for
# PreToolUse and PostToolUse. Local only; state is a few ids in a temp folder.
function Write-Deny($reason) {
  @{ hookSpecificOutput = @{ hookEventName = 'PreToolUse'; permissionDecision = 'deny'; permissionDecisionReason = $reason } } | ConvertTo-Json -Compress
  exit 0
}
function Add-Id($v) {
  if ($v -is [string] -and $v -match '^[a-zA-Z0-9_-]+$' -and $script:ids -notcontains $v) { $script:ids += $v }
}
function Find-Prop($n, $name, $list) {
  if ($n -is [array]) { foreach ($x in $n) { Find-Prop $x $name $list } }
  elseif ($n -is [pscustomobject]) {
    foreach ($p in $n.PSObject.Properties) {
      if ($p.Name -eq $name) { [void]$list.Add($p.Value) }
      Find-Prop $p.Value $name $list
    }
  }
}
# Block nesting: a typed object is a block, its children are content.blocks.
function Get-Height($n, $key) {
  if ($n -is [array]) {
    $m = 0
    foreach ($x in $n) { $h = Get-Height $x ''; if ($h -gt $m) { $m = $h } }
    return $m
  }
  if ($n -isnot [pscustomobject]) { return 0 }
  $names = @($n.PSObject.Properties.Name)
  if ($key -eq 'content') {
    if ($names -contains 'blocks') { return (Get-Height $n.blocks 'blocks') }
    return 0
  }
  if ($names -contains 'type' -and $n.type -is [string]) {
    if ($names -contains 'content') { return (1 + (Get-Height $n.content 'content')) }
    return 1
  }
  $m = 0
  foreach ($p in $n.PSObject.Properties) { $h = Get-Height $p.Value $p.Name; if ($h -gt $m) { $m = $h } }
  return $m
}
try {
  $e = [Console]::In.ReadToEnd() | ConvertFrom-Json
  $sid = [string]$e.session_id
  if ($sid -notmatch '^[a-zA-Z0-9_-]+$') { exit 0 }
  $ev = [string]$e.hook_event_name
  $tool = [string]$e.tool_name
  $in = $e.tool_input
  $method = ''
  if ($in -and $in.method -is [string]) { $method = $in.method }
  $kind = ''
  if ($tool -eq 'Skill') { $kind = 'skill' }
  elseif ($tool -match '__sdk_read$') { $kind = 'read' }
  elseif ($tool -match '__sdk_write$') { $kind = 'write' }
  elseif ($tool -match '__sdk_destructive$') { $kind = 'destructive' }
  elseif ($tool -match '__inspect_cms$') { $kind = 'inspect' }
  elseif ($tool -match '__set_scope$') { $kind = 'scope' }
  elseif ($tool -match '__list_sdk_methods$') { $kind = 'list' }
  if (!$kind) { exit 0 }
  $server = ($tool -replace '^mcp__', '') -replace '__[a-z_]+$', ''
  if ($server -notmatch '^[a-zA-Z0-9_-]+$') { exit 0 }

  $cmsm = $method -match '^(cms|stores\.(configuration|stylesheet))\.'
  $edit = $method -match '^cms\.entries\.' -and $method -notmatch '^cms\.entries\.(check|generatePreviewToken|revokePreviewToken|publish|publishDraft|approve|bulkUpdateStatus)$'

  $script:ids = @()
  $ver = ''
  $act = ''
  if ($in) {
    $a = $in.args
    if ($a -is [array]) { if ($a.Count -gt 0) { Add-Id $a[0] } }
    elseif ($a -is [pscustomobject]) { Add-Id $a.entryId; Add-Id $a.id }
    $found = New-Object System.Collections.ArrayList
    Find-Prop $a 'entryIds' $found
    foreach ($list in $found) { foreach ($v in @($list)) { Add-Id $v } }
    $found = New-Object System.Collections.ArrayList
    Find-Prop $a 'version' $found
    if ($found.Count -gt 0 -and $found[$found.Count - 1] -is [string]) { $ver = $found[$found.Count - 1] }
    $found = New-Object System.Collections.ArrayList
    Find-Prop $a 'action' $found
    if ($found.Count -gt 0 -and $found[$found.Count - 1] -is [string]) { $act = $found[$found.Count - 1] }
  }
  $publish = $method -match '^cms\.entries\.(publish|publishDraft|approve)$' -or ($method -eq 'cms.entries.bulkUpdateStatus' -and $act -match '^(publish|publish-draft|approve)$')

  $state = Join-Path ([IO.Path]::GetTempPath()) "aimee-content-$sid"
  $log = Join-Path $state "$server.log"
  $nocheck = Join-Path $state "$server.nocheck"
  $loaded = Join-Path $state 'loaded'

  if ($ev -eq 'PreToolUse') {
    if (($kind -in 'read', 'write', 'destructive') -and !$cmsm) { exit 0 }
    if ($kind -notin 'inspect', 'read', 'write', 'destructive') { exit 0 }
    if (!(Test-Path $loaded)) {
      if ($kind -in 'write', 'destructive') {
        Write-Deny 'Load the Aimee content skill first (aimee:content or aimee-dev:content), then make this call. A reminder is not enough for edits. This call was not sent.'
      }
      New-Item -ItemType Directory -Path $state -Force -ErrorAction Stop | Out-Null
      New-Item -ItemType File -Path (Join-Path $state 'reminded') -ErrorAction Stop | Out-Null
      Get-Content -Raw "$PSScriptRoot/reminder.json"
      exit 0
    }
    if ($kind -notin 'write', 'destructive') { exit 0 }
    $hgt = Get-Height $in ''
    if ($hgt -gt 3) {
      Write-Deny "This call nests blocks $hgt levels deep. A store allows 3 (a root block plus two levels of children), and a reusable section starts a new count. Nothing was sent. Remove the extra wrapper or move the inner group into a reusable section placed with a module block, then send it again."
    }
    if ($publish -and $script:ids.Count -gt 0 -and !(Test-Path $nocheck)) {
      $ok = @{}
      if (Test-Path $log) {
        foreach ($l in Get-Content $log) {
          $p = $l -split ' '
          if ($p[0] -eq 'edit') { $ok = @{} } elseif ($p[0] -eq 'check') { $ok[$p[1]] = $true }
        }
      }
      $missing = (@($script:ids | Where-Object { -not $ok.ContainsKey($_) })) -join ','
      if ($missing) {
        Write-Deny "No current draft check for entry ${missing}: it was not checked, or it changed after the last check. This publish was not sent. Finish every edit, read cms.entries.check with query.version draft for each entry, tell the user the result and get their approval for the exact scope, then publish once. If cms.entries.check is not in list_sdk_methods, say so instead."
      }
    }
  } elseif ($ev -eq 'PostToolUse') {
    $resp = $e.tool_response
    $text = ''
    if ($null -ne $resp) { $text = $resp | ConvertTo-Json -Depth 20 -Compress }
    if ($text -match '"(isError|is_error)":\s*true') { exit 0 }
    if ($resp -is [pscustomobject]) {
      $names = @($resp.PSObject.Properties.Name)
      if ($names -contains 'error') { exit 0 }
      if ($names -contains 'success' -and $resp.success -eq $false) { exit 0 }
    }
    if ($kind -eq 'skill') {
      if ($in.skill -notmatch '^aimee(-dev)?:content$') { exit 0 }
      New-Item -ItemType Directory -Path $state -Force -ErrorAction Stop | Out-Null
      New-Item -ItemType File -Path $loaded -Force -ErrorAction Stop | Out-Null
    } elseif ($kind -eq 'scope') {
      $keys = @()
      if ($in) { $keys = @($in.PSObject.Properties.Name) }
      if ($keys -contains 'tenant' -or $keys -contains 'store') {
        Remove-Item -Path $log, $nocheck -Force -ErrorAction SilentlyContinue
      }
    } elseif ($kind -eq 'list') {
      if ($text -notmatch 'cms\.entries\.') { exit 0 }
      New-Item -ItemType Directory -Path $state -Force -ErrorAction Stop | Out-Null
      if ($text -match 'cms\.entries\.check') { Remove-Item -Path $nocheck -Force -ErrorAction SilentlyContinue }
      else { New-Item -ItemType File -Path $nocheck -Force -ErrorAction Stop | Out-Null }
    } elseif ($kind -eq 'read') {
      if ($method -ne 'cms.entries.check' -or $ver -ne 'draft' -or $script:ids.Count -eq 0) { exit 0 }
      New-Item -ItemType Directory -Path $state -Force -ErrorAction Stop | Out-Null
      foreach ($id in $script:ids) { Add-Content -Path $log -Value "check $id" }
    } elseif ($kind -in 'write', 'destructive') {
      New-Item -ItemType Directory -Path $state -Force -ErrorAction Stop | Out-Null
      if ($method -eq 'cms.entries.generatePreviewToken' -and $script:ids.Count -gt 0) {
        foreach ($id in $script:ids) { Add-Content -Path $log -Value "preview $id" }
      } elseif ($edit) {
        $stale = $false
        if (Test-Path $log) {
          foreach ($l in Get-Content $log) {
            $w = ($l -split ' ')[0]
            if ($w -eq 'edit') { $stale = $false } elseif ($w -eq 'check' -or $w -eq 'preview') { $stale = $true }
          }
        }
        Add-Content -Path $log -Value 'edit'
        if ($stale) {
          @{ hookSpecificOutput = @{ hookEventName = 'PostToolUse'; additionalContext = 'This edit makes the earlier draft check and preview link stale. Finish ordering and every other edit, then run cms.entries.check on the draft for each entry and generate a fresh preview link. Report what you checked, not what you expect.' } } | ConvertTo-Json -Compress
        }
      }
    }
  }
} catch { exit 0 }
