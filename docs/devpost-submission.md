# Devpost submission: Holly Street Desk

> **Aside용 메모 (제출 담당).** 아래 영어 본문을 Devpost 칸에 그대로 붙여 넣으면 돼요.
> - **남은 일 1, YouTube:** `video/final/holly-street-desk-demo-v2.mp4`(2:34, 1080p)를 YouTube에 **공개(Public)**로 올려 주세요. 제목 "Holly Street Desk: Codegeist 2026 demo".
> - **남은 일 2, 링크 바꾸기:** 받은 링크를 아래 `VIDEO_URL` 자리와 README의 "Demo video" 줄에 넣어 주세요.
> - **부문:** Apps for Specialized Industries (도시 공공공간 운영). 2026 양식에 이 부문이 없으면 가장 가까운 부문을 고르세요.
> - **보너스:** Rovo Apps(Rovo 에이전트 + MCP), Runs on Atlassian. production 배포 때 대상 자격이 확인됐어요.
> - **수치 표기:** 모든 수치는 시뮬레이션 샘플 데이터에서 나온 거예요. "simulated" 표현은 지우지 마세요.

## Links
- Demo video: https://youtu.be/SI-d-Y1L3II
- Source code: https://github.com/hyeongukjeon/holly-street-desk
- Installation link (Jira + Confluence, production): https://developer.atlassian.com/console/install/c43220aa-51b4-4cd6-881e-170bdd98fccc?signature=AYABeOE63tvvjg%2BCxcJJPKvDCVMAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBClMAmkR2XTTixmaDNOhQgwAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDKWp1L1pwUmNJWXE1wIBEIA7deh6jmwG1Bpnw%2FW0FoqN335yhaeojh74uyUfAEw%2BnhBx9oMAW66f7CUVNDNuy0Ojcy%2FQ2Rkqf%2FNEGj4AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEOs%2FYNpIBoiH%2BWaOMnUn%2FpAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMXK4%2BN2I%2BybPba10fAgEQgDufvjbo0ooAvm0ubfLEAQ2gV%2FtWjqhfXyTk5T7idDcc555ab0K0fIs777jeEJgQRmRamu6LL0yhJTxewQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAcFzClltWnoX5ZsaYb%2FPiAMAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxtU3lnYDqd%2F0y8X94CARCAO7Df5DeZajecrPIhoaI3wETedIy6HX%2FTgdQZsYivLTvI7D6TWhTtUqprzPZP7Bq4%2Fn1GfQi0kuhLSYXRAgAAAAAMAAAQAAAAAAAAAAAAAAAAAArI20M5Fy9gcqNjzJ9zF2H%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLTJLdauQsTZE%2FDocFN9B%2FgQFb5UaFixzFFiEygxfuWbwAxoydMMToSiym2UxcFpX18ys88RQ9KKp8cw5O4Lq5stAQ%3D&product=jira&product=confluence

## Tagline
A Jira app and Rovo agent that reads street reports the way urban researchers read streets, and tells crews what to fix first.

## Inspiration
Street teams fix what gets reported, in the order it arrives. Urban research says the order matters. In Groningen, people littered twice as often in an alley covered in graffiti (Keizer, Lindenberg & Steg, Science 2008). In Philadelphia, cleaning and greening vacant lots changed what happened around them (Branas et al., PNAS 2018). Teams that run campuses, parks and business districts already use Jira Service Management, but nothing connects their tickets to that evidence.

## What it does
1. **Intake triage.** A report comes in through the JSM portal. Holly finds the spot (asset sticker ID, coordinates, block code or street name), links the bench, light, bin or tree in Jira Assets, groups duplicates (same asset, same problem, within 7 days), routes it to a crew, and asks the reporter one question when the location is missing.
2. **Pattern Radar.** Every week, code tests five research patterns against the team's own reports. Each result has a verdict, sample size, source and limits, and small samples are reported as "not enough data", never as findings. Holly publishes the results to a Confluence "Urban Patterns" page and raises a Pattern Alert for risky patterns. In the simulated sample district, graffiti left up for more than five days was followed by 8x more litter on the same block (15 vs. 27 episodes, p < 0.001).
3. **Fix-first plan.** Open work is ranked by severity, spread risk from the patterns, and waiting time, and every point of the score has a written reason. The team lead switches off anything to skip and approves. Holly then creates one walking route per crew as Jira work items and publishes a "Fix Order" page.
4. **Before / after.** For resolved work, Holly compares reports on that asset or block in the 14 days before and after, and says plainly that this is observational data, not proof.
5. **Dashboard and street map.** A project page with a point-cloud style map of blocks and assets, the ranked fix list with approval, and the pattern radar. There are no map tiles and no external requests.
6. **Rovo agent "Holly".** Ask "What should crews fix first?" or "Did the cleanup on C-5 reduce reports?". Holly answers from action results only, names the research source, and never invents numbers.
7. **Open to any agent.** The same read tools are exposed through `rovo:mcp`. In the demo, Claude Code connects through Atlassian's MCP endpoint and gets the same ranked list, evidence and caveat.

## How we built it
- **Forge (Node 24 runtime):** Jira issue triggers, a weekly scheduled trigger, an async queue for long jobs, a UI Kit issue panel and admin page, a Custom UI project page and global map page, and Forge hosted storage.
- **Atlassian products:** Jira Service Management, Jira Assets (the app creates the schema), and Confluence pages via REST v2.
- **Rovo:** `rovo:agent` with 8 actions, and `rovo:mcp` with 5 read-only tools.
- **No egress and no outside AI**, so the app qualifies for Runs on Atlassian. All numbers are computed deterministically in code (permutation tests, difference-in-differences); Rovo only explains them.
- **Sample district:** 30 real street blocks in Seongsu-dong, Seoul, built from OpenStreetMap (ODbL), with 150 street assets and 400 simulated reports over six months. A few patterns are planted on purpose.

## Challenges we ran into
- Jira Assets data is closed to apps by default, so the app needs an Assets role and the right `cmdb` scopes.
- UI calls stop after 25 seconds, so schema setup, weekly runs and approvals go through an async queue.
- Keeping an agent honest. Holly may not compute or invent numbers, and every pattern result carries its sample size and a causality caveat.
- External MCP access when the app is installed in both Jira and Confluence. Turning tools on while both installs exist left the endpoint closed, or bound it to the Confluence install with empty storage. Enabling tools on the Jira install first fixed it; the testing notes say how.

## Accomplishments that we're proud of
- An agent that says "not enough data yet" instead of guessing.
- One set of tools that works in the Jira UI, in Rovo chat, and in an outside agent over MCP, with the same answers.

## What we learned
Research findings become useful to operations teams when they are re-tested on the team's own data and attached to the work item where the decision is made.

## What's next
Photo classification as an opt-in setting, seasonal baselines, and a mobile view of the crew route.

## Built with
forge, jira-service-management, jira-assets, confluence, rovo, mcp, javascript, react, vite, openstreetmap

## Testing instructions (for judges)
1. Open the installation link and install on your site's **Jira**. The site needs Jira Service Management. Jira Assets is optional; without it, asset linking is skipped.
2. Open the app's settings page (**Apps > Manage apps > Holly Street Desk**, or the app's admin page):
   - Select **Load report history** to load the simulated sample district.
   - Optionally select **Create Assets schema**, then give the app the Object Schema Manager role on the `HSD` schema when the page asks.
   - Under **Routing**, enter your service project key(s).
3. (Optional) To try external MCP clients, go to Atlassian Administration > **Apps > Sites > your site > Connected apps > Holly Street Desk > Tools > Enable tools**. Do this **before** installing on Confluence; Atlassian has a known issue with enabling tools while both installs exist. Then add `https://mcp.atlassian.com/forge/c43220aa-51b4-4cd6-881e-170bdd98fccc` to an MCP client and sign in.
4. (Optional) Install on **Confluence** from the same link, and set the Confluence space key in the settings.
5. In your service project, open the **Holly** project page and select **Run weekly check**. Then:
   - file a report in the customer portal and open the work item's **Holly Street Desk** panel;
   - approve the fix order on the Holly page;
   - ask the **Holly** agent in Rovo "What should crews fix first?".

All sample data is simulated and labelled as such.
