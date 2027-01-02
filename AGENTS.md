# TrailVerse (NPE-USA) — Agent Instructions

**Human-readable handbook:** [docs/TRAILVERSE-AGENT-HANDBOOK.md](docs/TRAILVERSE-AGENT-HANDBOOK.md) — full merge of all rules (read in browser or share with team).

**Primary context for Cursor agents lives in Cursor rules** — read these before exploring the whole codebase:

| Rule file | When to use |
|-----------|-------------|
| `.cursor/rules/00-trailverse-master.mdc` | Always — stack, dev, architecture, SEO basics |
| `.cursor/rules/01-frontend-pages.mdc` | Always — every route, page purpose, APIs |
| `.cursor/rules/02-backend-api.mdc` | Editing `server/` |
| `.cursor/rules/03-frontend-conventions.mdc` | Editing `next-frontend/` |
| `.cursor/rules/04-discover-and-parks.mdc` | Discover hub + park detail work |
| `.cursor/rules/05-plan-ai-mcp-and-admin.mdc` | Trailie, voice, admin CMS |
| `.cursor/rules/06-mcp-chatgpt-cloud.mdc` | **MCP on Render, ChatGPT App Directory, Claude, widgets** |
| `.cursor/rules/07-frontend-services-layer.mdc` | `src/services/` API clients |
| `.cursor/rules/08-guides-and-intent-pages.mdc` | Planning guides hub, intent landings, standouts copy |
| `.cursor/rules/09-blog-publish-workflow.mdc` | **Publish park/astro blogs, no-email, featured, gradual view bumps** |

## Blog publish (quick ref)

When user says **publish blog / astro / same flow / bump views gradually** → read **`09-blog-publish-workflow.mdc`**.

- No email: set `notificationSentAt` on publish  
- Astro date: park guide + 2 days (unless user gives a date)  
- Views: `server/scripts/bump-recent-blog-views.js --apply` (not full library bump)

## Trailie capability claims

When changing Trailie runtime, TripPlan, MCP, Demo, or Samples → read **[docs/trailie-architecture.md](docs/trailie-architecture.md)** (locked constitution) and **[docs/trailie-day-shape-contract.md](docs/trailie-day-shape-contract.md)**.

When writing marketing copy, demos, or capability docs for Trailie → read **[docs/TRAILIE-CAPABILITIES-ACCURACY.md](docs/TRAILIE-CAPABILITIES-ACCURACY.md)** and **[docs/trailie-web-search-product-policy.md](docs/trailie-web-search-product-policy.md)**.

## External AI distribution

- **ChatGPT app**: [nationalparksexplorerusa.com/chatgpt](https://www.nationalparksexplorerusa.com/chatgpt) → OpenAI Apps SDK
- **Claude MCP**: [nationalparksexplorerusa.com/mcp](https://www.nationalparksexplorerusa.com/mcp) → `https://mcp.nationalparksexplorerusa.com/mcp` (custom domain on Render; the legacy `trailverse-mcp.onrender.com` still works)
- **iOS app**: Not in this repo for now; it will be redone later. The old SwiftUI app, its API client and its plans are saved on the branch `archive/ios-app`
- **Implementation**: `mcp-server/` (Python), deployed via `mcp-server/render.yaml`

## Quick start

```bash
npm run dev   # frontend :3000 + backend :5001
```

## Next.js

See `next-frontend/AGENTS.md` — this project may use Next.js APIs that differ from older versions; check `node_modules/next/dist/docs/` when unsure.
