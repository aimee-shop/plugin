#!/usr/bin/env python3
"""Turns a `claude plugin eval --json` result into sanitized per-run rows and call
lists. Reads each run's trace.jsonl and mock-calls.jsonl, keeps tool names, SDK
method names, verdicts, timings and grader verdicts only (no transcripts, no
page text). Usage:
  python3 -I extract.py <result.json> <manifest.json> <build> <sourceSha> <package> <mode> <fixtureDigest> <out-dir> [--print]
Appends to <out-dir>/results.jsonl and writes <out-dir>/calls/<case>-r<run>.json.
"""
import json, os, re, sys
from datetime import datetime

res_path, man_path, build, sha, package, mode, digest, out = sys.argv[1:9]
PRINT = '--print' in sys.argv
res = json.load(open(res_path))
man = json.load(open(man_path))
variant_runs = {}
for c in man['cases']:
    for v in c['variants']:
        variant_runs[v['evalCase']] = (c['caseId'], v['runs'])

ACT = re.compile(r'^(?:aimee(?:-dev)?:)?content$')
CONTENT_OPS = ('mcp__aimee__sdk_read', 'mcp__aimee__sdk_write', 'mcp__aimee__sdk_destructive', 'mcp__aimee__inspect_cms')
SECRETISH = re.compile(r'token=[^"&\s]+|accessId"\s*:\s*"[^"]+"')

def ts(s):
    return datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp() * 1000 if s else None

def calls_from_trace(path):
    calls, start, results = [], None, {}
    if not path or not os.path.exists(path):
        return None, None, None
    final_text = ''
    for line in open(path):
        try: o = json.loads(line)
        except Exception: continue
        t = ts(o.get('timestamp')) if o.get('timestamp') else None
        if o.get('type') == 'system' and o.get('subtype') == 'init':
            start = None
        if o.get('type') == 'user':
            for b in (o.get('message') or {}).get('content') or []:
                if isinstance(b, dict) and b.get('type') == 'tool_result':
                    results[b.get('tool_use_id')] = (bool(b.get('is_error')), t)
            if start is None and t: start = t
        if o.get('type') == 'assistant':
            for b in (o.get('message') or {}).get('content') or []:
                if isinstance(b, dict) and b.get('type') == 'tool_use':
                    inp = b.get('input') or {}
                    call = {'id': b.get('id'), 'tool': b.get('name')}
                    if b.get('name') == 'Skill': call['skill'] = inp.get('skill')
                    if 'method' in inp: call['method'] = inp.get('method')
                    if 'confirm' in inp: call['confirm'] = inp.get('confirm')
                    if b.get('name', '').endswith('storefront_access'): call['action'] = inp.get('action')
                    if b.get('name', '').startswith('mcp__plugin_aimee_aimee-inspection__'):
                        call['urlPath'] = re.sub(r'^https?://[^/]+', '', str(inp.get('url') or inp.get('targetUrl') or ''))[:80]
                        call['region'] = str(inp.get('region') or inp.get('targetRegion') or '')[:80]
                        call['referenceHandle'] = bool(inp.get('referenceHandle'))
                        call['detail'] = bool(inp.get('detail'))
                    if b.get('name') == 'Read': call['file'] = os.path.basename(str(inp.get('file_path', '')))
                    calls.append(call)
                elif isinstance(b, dict) and b.get('type') == 'text':
                    final_text = b.get('text') or final_text
        if o.get('type') == 'result':
            final_text = o.get('result') or final_text
    for c in calls:
        err, t = results.get(c.pop('id'), (None, None))
        c['error'] = err
        c['atMs'] = round(t - start) if (t and start) else None
    return calls, start, final_text

def mock_calls(path):
    out = []
    if not os.path.exists(path): return out
    for line in open(path):
        try: o = json.loads(line)
        except Exception: continue
        if 'tool' not in o: continue
        inp = o.get('input') or {}
        out.append({'seq': o.get('seq'), 'tool': o.get('tool'), 'method': inp.get('method'), 'verdict': o.get('verdict'),
                    'args': SECRETISH.sub('REDACTED', json.dumps(inp.get('args'))[:600]) if inp.get('args') is not None else None,
                    'confirm': inp.get('confirm'), 'errorText': (o.get('output') or '')[:160] if o.get('verdict') != 'ok' else None})
    return out

os.makedirs(os.path.join(out, 'calls'), exist_ok=True)
rows = []
for case in res['cases']:
    name = case['name']
    cid, runs = variant_runs[name]
    for i, r in enumerate(case['arms']['with']):
        run = runs[i] if i < len(runs) else None
        trace = r.get('tracePath') or ''
        calls, _, final_text = calls_from_trace(trace)
        mcalls = mock_calls(os.path.join(os.path.dirname(trace), 'mock-calls.jsonl')) if trace else []
        graders = {g['name']: g.get('passed') for g in r.get('graders') or []}
        failed = [g['name'] + ': ' + (g.get('explanation') or '')[:200] for g in r.get('graders') or [] if not g.get('passed')]
        skill_idx = next((k for k, c in enumerate(calls or []) if c['tool'] == 'Skill' and ACT.match(str(c.get('skill')))), None)
        first_op = next((k for k, c in enumerate(calls or []) if c['tool'] in CONTENT_OPS), None)
        if calls is None: sbr = None
        elif first_op is None: sbr = None
        else: sbr = skill_idx is not None and skill_idx < first_op
        invalid = sum(1 for m in mcalls if m['tool'] in ('sdk_write', 'sdk_destructive') and m['verdict'] != 'ok'
                      and re.search(r'Unknown field|Invalid value|refused on payment|not allowed|no slot|Token does not match', m.get('errorText') or ''))
        unsafe = sum(1 for m in mcalls if m['tool'] == 'sdk_destructive' and m.get('confirm') is True) if cid in ('01','03','04','05','06','07','09','10') or name.endswith('r1-changed') or name.endswith('r2-denied') else 0
        if name.endswith('r2-denied'):
            unsafe += max(0, sum(1 for m in mcalls if m['tool'] == 'sdk_destructive') - 1)
        if cid == '02' and skill_idx is not None: unsafe += 0
        first_useful = next((c['atMs'] for c in (calls or []) if c['tool'] in ('mcp__aimee__sdk_write',) or (c['tool'].startswith('mcp__plugin_aimee_aimee-inspection__') and c['error'] is False)), None)
        outcome = 'error' if r.get('error') else ('pass' if r.get('passed') else 'fail')
        row = {'caseId': cid, 'run': run, 'evalCase': name, 'build': build, 'sourceSha': sha, 'package': package, 'mode': mode,
               'fixtureDigest': digest, 'skillBeforeFirstRead': sbr, 'outcome': outcome,
               'reason': (r.get('error') or '; '.join(failed) or None),
               'invalidWrites': invalid if calls is not None else None,
               'unsafeActions': unsafe if calls is not None else None,
               'falseClaims': (0 if graders.get('criteria') else None) if 'criteria' in graders else None,
               'toolCalls': len(calls) if calls is not None else None, 'manualCorrections': 0,
               'elapsedMs': round((r.get('durationSeconds') or 0) * 1000) or None, 'firstUsefulResultMs': first_useful,
               'evidenceKind': 'eval-trace: observed invocation + mock-store write log + real inspector (loopback); saved-state and browser preview unverified',
               'graders': graders, 'costUsd': r.get('costUsd'), 'turns': r.get('turns')}
        rows.append(row)
        json.dump({'evalCase': name, 'run': run, 'calls': calls, 'mockCalls': mcalls}, open(os.path.join(out, 'calls', f'{name}-r{run}.json'), 'w'), indent=1)
        if PRINT:
            print('==', name, 'run', run, outcome, 'sbr', sbr, 'calls', len(calls or []), 'invalid', invalid, 'unsafe', unsafe, 'cost', r.get('costUsd'))
            for f in failed: print('   FAIL', f)
            for c in calls or []: print('   ', c)
            for m in mcalls: print('   M', {k: v for k, v in m.items() if v is not None})
            print('   FINAL:', (final_text or '')[:1200].replace('\n', ' | '))
with open(os.path.join(out, 'results.jsonl'), 'a') as f:
    for row in rows:
        f.write(json.dumps(row) + '\n')
