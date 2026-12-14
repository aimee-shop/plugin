# Native Windows when Git Bash is absent.
try {
  $event = [Console]::In.ReadToEnd() | ConvertFrom-Json
  if ($event.session_id -notmatch '^[a-zA-Z0-9_-]+$') { exit 0 }
  $loaded = $event.tool_name -eq 'Skill'
  if ($loaded) {
    if ($event.tool_input.skill -notmatch '^aimee(-dev)?:content$') { exit 0 }
  } elseif ($event.tool_name -notmatch '__inspect_cms$' -and $event.tool_input.method -notmatch '^(cms|stores\.(configuration|stylesheet))\.') { exit 0 }
  $path = Join-Path ([IO.Path]::GetTempPath()) "aimee-content-$($event.session_id)"
  New-Item -ItemType Directory -Path $path -ErrorAction Stop | Out-Null
  if (!$loaded) { Get-Content -Raw "$PSScriptRoot/reminder.json" }
} catch { exit 0 }
