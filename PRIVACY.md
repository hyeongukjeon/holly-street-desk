# Privacy policy: Holly Street Desk

Last updated: 14 December 2026

Holly Street Desk is a Forge app for Jira Service Management, Jira Assets and Confluence. It runs entirely on Atlassian's Forge platform ("Runs on Atlassian").

## What the app reads
- Work items (issues) in the service projects an admin selects in the app settings: summary, description, request type, status, dates, comments and issue properties.
- Objects in the Jira Assets schema the app creates (`HSD`), if Assets is enabled on the site.
- Pages in the Confluence space the admin selects, if the app is installed in Confluence.

## What the app stores
- In Forge hosted storage on Atlassian's infrastructure: app settings, the sample district and its simulated report history, computed pattern results, the weekly fix order and its approval state.
- In Jira: labels, links, comments and an issue property (`holly-triage`) on the work items it triages, plus the crew route and Pattern Alert work items it creates.
- In Confluence: the "Urban Patterns" and weekly "Fix Order" pages it publishes.

The app does not copy user profile data into its own storage. Reporter details stay in Jira, where Jira's own permissions apply. If an admin picks a default assignee for a crew, that person's Atlassian account ID is kept in the app settings.

## What the app does not do
- It makes no requests to services outside Atlassian (no egress).
- It does not use AI models outside Atlassian. Numbers are computed by code; the Rovo agent only explains them.
- It has no analytics or tracking of its own.

## External AI clients (MCP)
If a site admin turns on "Expose tools to MCP-compatible apps", users can connect an external MCP client through Atlassian's MCP endpoint after an OAuth consent. The exposed tools are read-only and run with that user's own permissions. Admins can turn this off at any time.

## Deleting data
Uninstalling the app deletes its Forge hosted storage. Work items, comments and pages it created stay in Jira and Confluence until someone deletes them.

## Contact
Open an issue at https://github.com/hyeongukjeon/holly-street-desk/issues
