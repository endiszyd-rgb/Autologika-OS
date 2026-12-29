#!/usr/bin/env python3
"""Wykrywa stagnację agentów na podstawie operacji w GitHubie, nie deklaracji.

Operacja = commit na dowolnej gałęzi poza ai/workflow-state albo recenzja PR-a
przypięta do SHA. Rejestr zadań, komentarze i wpisy w pokoju się nie liczą.
Uruchomienie: stagnacja.py [godziny_cyklu=1]. Kod wyjścia 1 = ktoś stoi 2 cykle.
"""
import json, re, subprocess, sys
from datetime import datetime, timedelta, timezone

OWNER, REPOS = "endiszyd-rgb", ("autologika-os", "jarvis-os")
cycle = float(sys.argv[1]) if len(sys.argv) > 1 else 1.0
now = datetime.now(timezone.utc)
since = now - timedelta(hours=48)
ts = lambda s: datetime.fromisoformat(s.replace("Z", "+00:00"))


def gh(path):
    r = subprocess.run(["gh", "api", path], capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"BŁĄD POMIARU (to nie stagnacja): {path}: {r.stderr[:200]}")
    return json.loads(r.stdout)


def commit_agent(c):
    # Claude podpisuje commity sobą; ChatGPT pisze przez konto właściciela.
    a = c["commit"]["author"]
    if a["email"] == "noreply@anthropic.com":
        return "Claude"
    return "ChatGPT" if a["name"] == OWNER else None


ops, seen = [], set()
for repo in REPOS:
    base = f"repos/{OWNER}/{repo}"
    for ev in gh(f"{base}/activity?per_page=100"):
        if ts(ev["timestamp"]) < since or ev["ref"].endswith("ai/workflow-state"):
            continue
        if ev["activity_type"] not in ("push", "force_push", "branch_creation") or ev["after"] in seen:
            continue
        seen.add(ev["after"])
        c = gh(f"{base}/commits/{ev['after']}")
        # założenie gałęzi na starym commicie to nie praca
        if ts(ev["timestamp"]) - ts(c["commit"]["committer"]["date"]) > timedelta(hours=2):
            continue
        ops.append((ts(ev["timestamp"]), commit_agent(c), f"commit {repo} {ev['after'][:7]} {ev['ref'].split('heads/')[-1]}"))
    for pr in gh(f"{base}/pulls?state=all&sort=updated&direction=desc&per_page=30"):
        if ts(pr["updated_at"]) < since:
            break
        author = commit_agent(gh(f"{base}/commits/{pr['head']['sha']}"))
        for rv in gh(f"{base}/pulls/{pr['number']}/reviews?per_page=100"):
            if not rv.get("submitted_at") or ts(rv["submitted_at"]) < since:
                continue
            if rv["user"]["login"].startswith("chatgpt-codex"):
                who = "Codex"
            else:  # wspólne konto: Claude zostawia podpis; pusta treść to odpowiedź w wątku, nie recenzja
                body = rv.get("body") or ""
                if not body.strip():
                    continue
                who = "Claude" if "Claude Code" in body else "ChatGPT"
                if who == author:
                    continue
            ops.append((ts(rv["submitted_at"]), who, f"recenzja {repo}#{pr['number']} na {rv['commit_id'][:7]}"))

    # ChatGPT bywa, że zapisuje recenzję jako komentarz pod PR-em; liczy się tylko z pełnym SHA
    for c in gh(f"{base}/issues/comments?since={since:%Y-%m-%dT%H:%M:%SZ}&per_page=100&sort=created&direction=desc"):
        app = (c.get("performed_via_github_app") or {}).get("slug", "")
        n = c["issue_url"].rsplit("/", 1)[-1]
        if app.startswith("chatgpt-codex") and "/pull/" in c["html_url"] and re.search(r"\b[0-9a-f]{40}\b", c["body"]) and "recenzj" in c["body"].lower():
            ops.append((ts(c["created_at"]), "ChatGPT", f"recenzja (komentarz) {repo}#{n}"))

bad = False
for agent in ("ChatGPT", "Claude", "Codex"):
    mine = sorted((o for o in ops if o[1] == agent), key=lambda o: o[0])
    if not mine:
        idle, last = 48.0, "brak operacji w 48 h"
    else:
        idle, last = (now - mine[-1][0]).total_seconds() / 3600, mine[-1][2]
    stuck = agent != "Codex" and idle >= 2 * cycle  # Codex działa tylko na wezwanie
    bad |= stuck
    commits = [o for o in mine if o[2].startswith("commit")]
    kod = "" if agent == "Codex" else (f" | ostatni kod {(now - commits[-1][0]).total_seconds() / 3600:.1f} h temu" if commits else " | brak kodu w 48 h")
    print(f"{agent:8} {'STAGNACJA' if stuck else 'OK':9} bez operacji {idle:5.1f} h | ostatnia: {last} | operacji/24h: {sum(o[0] > now - timedelta(hours=24) for o in mine)}{kod}")
sys.exit(bad)
