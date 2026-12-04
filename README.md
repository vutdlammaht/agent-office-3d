# Agent Office 3D

Antigravity MCP App plugin combining a **Paperclip-style Department & Org Chart Control Plane**, a **2-story 3D Interactive Office** (Three.js), and integration with **`agent-teams-ai`**.

## Features

- **Department & Role Management**: Create departments (e.g., IT & Engineering, Product & Growth) and add/edit/remove roles (`Lead`, `Dev`, `Design`, `Tester`, `DevOps`, `Custom`).
- **2-Story 3D Office**:
  - **Floor 2**: Workstations (`Code`, `Design`, `Test`, `Review`, `Deploy`, `Desk`) + Central Meeting Table.
  - **Floor 1**: Bubble Tea Counter, Espresso Coffee Counter, Bakery & Pastry Counter, and Lounge tables.
- **State-Driven Character Animations**: `preparing`, `discussing`, `sitting` (typing at desks), `ordering` (at the counters), `done` (relaxing with coffee/bubble tea/cake).
- **`agent-teams-ai` Integration**: Connects to `~/.claude/team-control-api.json` to sync teams, tasks, and group chats.

## Development & Build

```bash
pnpm install
pnpm build
```

## Install as Antigravity Plugin

Clone or copy this directory to `~/.gemini/config/plugins/agent-office-3d/` and refresh MCP servers in Antigravity.
