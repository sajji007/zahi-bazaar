#!/usr/bin/env python3
"""Builds the audit matrices in docs/ from docs/audit/requirements.txt, so the counts always match the list."""
import collections, pathlib, sys
D = pathlib.Path(__file__).resolve().parent.parent / 'docs'
NAME = dict(C='COMPLETE', P='PARTIALLY COMPLETE', U='UI ONLY', N='NOT IMPLEMENTED', R='BROKEN', B='BLOCKED', A='NOT APPLICABLE')
rows, phase, mod = [], None, None
for n, l in enumerate((D / 'audit/requirements.txt').read_text().splitlines(), 1):
    if not l.strip() or l.startswith('#'): continue
    if l.startswith('@'): phase, mod = l[1:].split('|'); k = 0; continue
    p = l.split('|')
    if len(p) != 3 or p[1] not in NAME: sys.exit(f'line {n}: {l}')
    k += 1; rows.append((phase, mod, k, *p))
cnt = collections.Counter(r[4] for r in rows); T = len(rows)
sumtab = '| Status | Count |\n|---|---|\n' + ''.join(f'| {NAME[s]} | {cnt[s]} |\n' for s in NAME) + f'| **Total** | **{T}** |\n'
gen = '_Made by `scripts/audit-matrix.py` from `docs/audit/requirements.txt`. Change the list, then run the script._\n\n'
mods = list(dict.fromkeys((r[0], r[1]) for r in rows))
o = '# Master Requirements Audit\n\n' + gen + '''Date: 2026-12-22, branch `pilot-v1`. The live site still runs the older `main`.

**What was compared.** Every bullet of phases 3 to 13 of the owner's "Full Enterprise Source Code Audit" prompt. The older sources it names
(the 58-section master prompt, and the logo, app icon, Official Store and Super Admin instructions) are **not in this repository**; they were
written in another tool. They could not be checked line by line. If the owner sends them, their points are added to the list.

**How to read the evidence.** `x.test` is a file in `apps/api/test/`, run against a real Postgres. `desk-flow.py` and `pilot-flow.py` in `scripts/e2e/`
use the website in a real browser. A file name alone means the code was read and tried, not that an automatic test covers it.
COMPLETE means it works on this branch in those checks; it does not mean it was seen on the live site or on a real phone.

''' + sumtab
for m in mods:
    o += f'\n## Phase {m[0]}: {m[1]}\n\n| Ref | Requirement | Status | Evidence / what is missing |\n|---|---|---|---|\n'
    pre = f'{m[0]}.{[x for x in mods if x[0] == m[0]].index(m) + 1}'
    for r in rows:
        if (r[0], r[1]) == m: o += f'| {pre}.{r[2]} | {r[3]} | {NAME[r[4]]} | {r[5]} |\n'
(D / 'MASTER_REQUIREMENTS_AUDIT.md').write_text(o)
o = '# Module Completion Matrix\n\n' + gen + '| Phase | Module | Total | Complete | Partial | UI only | Missing | Broken | Blocked | N/A |\n|---|---|---|---|---|---|---|---|---|---|\n'
for m in mods:
    c = collections.Counter(r[4] for r in rows if (r[0], r[1]) == m)
    o += f'| {m[0]} | {m[1]} | {sum(c.values())} | ' + ' | '.join(str(c[s]) for s in NAME) + ' |\n'
o += f'| | **All** | **{T}** | ' + ' | '.join(f'**{cnt[s]}**' for s in NAME) + ' |\n'
(D / 'MODULE_COMPLETION_MATRIX.md').write_text(o)
o = '# Feature Gap Analysis\n\n' + gen + sumtab + '\nEverything below is not finished. Why it is open, and who has to act, is in PENDING_OWNER_DECISIONS.md where a decision or an account is needed.\n'
for s in 'RUNBP':
    x = [r for r in rows if r[4] == s]
    if x: o += f'\n## {NAME[s]} ({len(x)})\n\n| Phase | Module | Requirement | What is missing |\n|---|---|---|---|\n' + ''.join(f'| {r[0]} | {r[1]} | {r[3]} | {r[5]} |\n' for r in x)
(D / 'FEATURE_GAP_ANALYSIS.md').write_text(o)
print(T, {NAME[s]: cnt[s] for s in NAME})
