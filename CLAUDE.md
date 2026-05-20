# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Running the App

**Requires a local HTTP server** — Babel Standalone cannot load external `.js` files over `file://`.

From the project directory:
```
python -m http.server 8080
```
Then open `http://localhost:8080/gm_dashboard.html` in any modern browser.

All dependencies (React 18, Babel, Tailwind) load from CDN. No npm, no bundler.

## Architecture

React app split across `gm_dashboard.html` (shell, state, shared UI, existing tabs) and `modules/` (AI-powered tab components). React/JSX is transpiled in-browser by Babel Standalone.

### File Structure

```
gm_dashboard.html       # Shell: CDN imports, state, reducer, shared UI, existing tabs + App
modules/
  debrief.js            # DebriefTab — post-session AI processing
  secrets.js            # SecretsTab — GM secrets registry + ripple generation
  encounter.js          # EncounterGeneratorModule — in-session encounter + NPC + combat
  pressure_clock.js     # PressureClockPanel — threat clock dials + Advance All AI
  rumor_mill.js         # RumorMillPanel + ReputationPanel — world reaction tracker
```

Module files load before the final App script via `<script type="text/babel" src="modules/xxx.js">`. The global scope is shared — all utilities defined in `gm_dashboard.html` are available to module files.

### State Management

Uses `useReducer` with a single centralized reducer. All state lives in one object:
- `campaigns[]` — per-campaign data (characters, session notes, XP checklist, random tables, debriefs, secrets, threats, rumors, reputation, currentLocation)
- `activeCampaignId` — currently selected campaign
- `factions[]` / `npcs[]` — **global**, shared across all campaigns

State auto-saves to `localStorage` key `gm_dashboard_v2` with a 2.5s debounce. A migration path exists from `gm_dashboard_v1`.

### Code Organization (within gm_dashboard.html)

The file is organized top-to-bottom in this order:
1. Utilities (`uid`, stat modifiers, random picker)
2. Blank state templates (shapes for new campaigns, characters, NPCs, factions)
3. `loadState()` / `makeFreshState()` with v1→v2 migration + pre-loaded campaign data
4. Reducer with all action types
5. Static data (GM Moves, magic tables, XP questions, NPC name tables, scene forge system prompt)
6. **Shared AI infrastructure** (`buildCampaignContext`, `callAI`, `AI_LOADING_MSGS`, `ApiKeyPanel`)
7. Module registry
8. Shared UI components (`Btn`, `Field`, `Section`, `TagList`, `HPTracker`, `StatsBlock`, etc.)
9. Tab components (`CharactersTab`, `QuickReferenceTab`, `NPCFactionsTab`, `SessionTab`)
10. Session modules (`DiceRollerModule`, `RandomTablesModule`, `SceneForgeModule`)
11. `CampaignBar`, `Header`, `TabBar`
12. *(module files load here)*
13. `WorldStateTab`, root `App`

### Shared AI Utilities (available to all module files)

- `buildCampaignContext(state)` — assembles the Campaign Context object from current state
- `callAI(apiKey, systemPrompt, userMessage, maxTokens)` — generic fetch wrapper, returns parsed JSON
- `AI_LOADING_MSGS` — array of campaign-flavored loading strings
- `ApiKeyPanel({ apiKey, onSave })` — reusable API key input component

### Reducer Action Namespaces

- Campaign: `ADD_CAMPAIGN`, `SWITCH_CAMPAIGN`, `DEL_CAMPAIGN`, `RENAME_CAMPAIGN`
- Character (campaign-scoped): `ADD_CHAR`, `UPD_CHAR`, `DEL_CHAR`
- Faction (global): `ADD_FAC`, `UPD_FAC`, `DEL_FAC`, `APPLY_HEAT_DELTA`
- NPC (global): `ADD_NPC`, `ADD_NPC_WITH_DATA`, `UPD_NPC`, `DEL_NPC`
- Session (campaign-scoped): `SET_NOTES`, `TOGGLE_XP`, `RESET_XP`, `SET_LOCATION`
- Random Tables (campaign-scoped): `ADD_TABLE`, `UPD_TABLE`, `DEL_TABLE`
- Debriefs (campaign-scoped): `ADD_DEBRIEF`, `UPD_DEBRIEF`
- Secrets (campaign-scoped): `ADD_SECRET`, `UPD_SECRET`, `DEL_SECRET`
- Threats / Pressure Clocks (campaign-scoped): `ADD_THREAT`, `UPD_THREAT`, `DEL_THREAT`, `TICK_THREAT`
- Rumors (campaign-scoped): `ADD_RUMOR`, `UPD_RUMOR`
- Reputation (campaign-scoped): `UPD_REPUTATION`

### Styling

Tailwind CSS via CDN + inline styles where needed. Dark theme with amber accent `#f59e0b`.

## Architectural Patterns

**Read `architectural_patterns.md` before adding any new feature.** It documents recurring patterns with exact line references:

- `updAC` helper for campaign-scoped mutations (never mutate directly)
- Template factory functions (`newChar`, `newNPC`, etc.) — always use these, not inline literals
- Tab-local UI state vs. reducer state (only persist-across-reload data goes in reducer)
- `useEffect` campaign-switch reset for tabs holding a selected entity ID
- Dropdown overlay pattern for click-away dismissal
- `{ id, patch }` dispatch convention for all `UPD_*` actions (send only changed fields)
- `TagList` component for all tag-style inputs
- Color palette constants (dark bg `#0f172a`, panel `#070f1c`, input `#1f2937`, border `#374151`, amber `#f59e0b`, success `#10b981`, danger `#ef4444`)
- Conditional ternary inline styles (not CSS classes) for state-dependent colors
- Debounced auto-save via `useRef` timer — do not add secondary persistence


## Adding New Features or Fixing Bugs

**IMPORTANT**: When you work on a new feature or bug, create a girt branch first. Then work on changes in that branch for the remainder of the session.

## Key Design Constraints


- **localStorage is the only persistence** — no backend, no IndexedDB, no file system APIs. This can be improved in the future, but needs to be fully defined and understood before expanding.


## Known Gaps / Roadmap

- Voice Recap module (placeholder exists, currently disabled)
- Export/import campaign data as JSON
- Print-friendly character sheet view
- Player-facing view (hides GM Notes fields)
- Mobile layout polish
