# Devpost draft: Holly Street Desk

> Draft for review. Numbers come from the simulated Seongsu sample district; keep the "simulated" wording.

## Tagline
Holly reads street reports the way William "Holly" Whyte read plazas: it turns citizen photos into tracked work, tests urban-research patterns on your own data, and tells crews what to fix first.

## Inspiration
Street teams fix what gets reported, in the order it arrives. Urban research says order matters: in Groningen, visible disorder that was left alone was followed by more disorder (Keizer et al., Science 2008), and in Philadelphia, cleaning and greening vacant lots changed what happened around them (Branas et al., PNAS 2018). Teams that run campuses, parks and business districts already use Jira Service Management, but nothing connects their tickets to that evidence.

## What it does
1. **Intake triage.** A report comes in through the JSM portal or email. Holly finds the spot (asset sticker ID, map link, block code or street name), links it to the bench, light, bin, tree or plaza in Jira Assets, groups duplicates (same asset, same problem, within 7 days), routes it to a crew, and asks the reporter one question when the location is missing.
2. **Pattern Radar.** Every week, code tests five research patterns on the team's own reports and publishes the results to a Confluence "Urban Patterns" page, with sources, sample sizes and limits. Patterns that need action raise a Pattern Alert. Small samples are reported as "not enough data", never as findings.
3. **Fix-first plan.** Open work is ranked by severity, spread risk from the patterns, and waiting time. Every point of the score has a written reason. The team lead unticks what to skip and approves; Holly creates one walking route per crew.
4. **Before / after.** When a report is resolved, the issue panel compares reports on that asset or block in the 14 days before and after.
5. **Street map.** Blocks and assets drawn as SVG from stored geometry, colored by open reports, 30-day trend or pattern risk. No map tiles, no external requests.
6. **Rovo agent "Holly".** Ask "What should crews fix first today?" or "Did the cleanup on C-5 reduce reports?". Holly answers from action results only, names the research source, and says when data is observational. The same read tools are exposed through `rovo:mcp`.

## How we built it
- Forge (Node 24 runtime): Jira issue triggers, weekly scheduled trigger, async queue for long jobs, UI Kit issue panel, project page and admin page, Custom UI map, Forge KVS.
- Jira Service Management + Jira Assets (schema created by the app), Confluence pages via REST v2.
- Rovo: `rovo:agent` with 8 actions, `rovo:mcp` with 5 read tools.
- No Forge LLM calls and no external egress: the app is eligible for Runs on Atlassian. All numbers are computed deterministically in code; Rovo only explains them.
- Sample district: 30 real street blocks in Seongsu-dong, Seoul, built from OpenStreetMap (ODbL), 150 street assets, and 400 simulated reports over six months with a few patterns planted on purpose.

## Challenges
- Jira Assets data is closed to apps by default; the app needs an Assets role and the right `cmdb` scopes.
- UI calls stop after 25 seconds, so schema setup, weekly runs and approvals go through an async queue.
- Keeping an agent honest: Holly may not compute or invent numbers, and every pattern result carries its sample size and a causality caveat.

## What's next
Photo classification as an opt-in setting, real seasonal baselines, and a crew mobile view of the route.

## Built with
forge, jira-service-management, jira-assets, confluence, rovo, javascript, react, openstreetmap
