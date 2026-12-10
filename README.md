# Lost & Found Detective Pro

An upgraded autonomous campus lost-and-found investigation platform built with **Next.js 15**, **React 19**, **Tailwind CSS v4**, **Leaflet**, **FastAPI**, and a **6-stage LangGraph multi-agent pipeline**.

## What Was Built & Advanced Features

In addition to all core Lost & Found Detective workflows (6-stage LangGraph triage, 512-d visual embeddings, weighted scoring, private ownership verification, campus admin review, and dual-confirmed handover), **Detective Pro** adds:

1. **Multi-Image Gallery Upload & Best-Pair Matching**: Attach up to 4 angles per report; `multi_image_similarity` evaluates all image pairs and surfaces angle thumbnails in the Match Investigation Room.
2. **Natural-Language AI Search**: Parse conversational queries (e.g., `"black wallet library yesterday"`) into structured category, color, location, and timeframe filters with relevance scoring.
3. **Real-Time SSE Notification Stream**: Live Server-Sent Events (`/api/notifications/stream`) push instant match alerts, chat messages, and unread badge counts without polling.
4. **Interactive 6-Stage LangGraph Trace Visualizer**: Inspect stage timing (`duration_ms`) and expandable structured agent outputs on submission and match dossiers.
5. **Privacy-Preserving Relay Chat**: Authenticated owner ↔ finder/admin messaging per match with automatic PII scrubbing (`[redacted-email]`, `[redacted-phone]`).
6. **QR Digital Custody Pass**: Generates a deterministic SVG 2D custody matrix and `qr_token` upon handover scheduling; dual confirmation accepts either the release code or QR token.
7. **Live "What-If" Weight Simulator**: Interactive sliders on match dossiers recompute confidence scores and tiers in real time.
8. **Campus Spatial Heatmap & Proximity Vectors**: Toggle between report pins and density hotspot clusters in Admin Overview, and view lost-to-found proximity vectors on match pages.
9. **Proactive Auto-Hunt Watchlists & Karma Trust Tiers**: Toggle monitoring per report, trigger on-demand re-investigation, and earn Good-Samaritan karma points.
10. **Official Case Dossier Export**: Download full forensic case JSON or print formatted dossiers.

## Local Development

Start the FastAPI backend (`http://127.0.0.1:8000`) and Next.js frontend (`http://localhost:3000`):

```powershell
# Terminal 1 (Backend)
npm run backend:dev

# Terminal 2 (Frontend)
npm run dev
```

Demo accounts (local development):
- **Owner**: `alex.chen@northbridge.edu` / `Detective123!`
- **Finder**: `maya.patel@northbridge.edu` / `Detective123!`
- **Campus Admin**: `security.admin@northbridge.edu` / `Admin123!`
- **Super Admin**: `super.admin@northbridge.edu` / `Super123!`

## Verification

```powershell
npm test
npm run typecheck
npm run build
```
