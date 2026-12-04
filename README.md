<div align="center">

# Cyroxen — Security Operations Console

Real-time Tracee kernel telemetry, AI & Sigma rule alert triage, MITRE ATT&CK tactical coverage, network topology containment, and enterprise MFA & session control.

[![Next.js 16](https://img.shields.io/badge/Next.js-16.4-0f203a?style=for-the-badge&logo=next.js&logoColor=38bdf8)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19.3-0f203a?style=for-the-badge&logo=react&logoColor=38bdf8)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-0f203a?style=for-the-badge&logo=typescript&logoColor=38bdf8)](https://www.typescriptlang.org/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-0f203a?style=for-the-badge&logo=tailwind-css&logoColor=a78bfa)](https://tailwindcss.com/)

</div>

---

## Tech Stack

- **Framework:** Next.js 16 (App Router, Turbopack) + React 19 + TypeScript 5
- **Styling & UI:** Tailwind CSS v4, Base UI (`@base-ui/react`), Lucide React, Motion, Sonner
- **Data & Real-Time:** TanStack Query v5 (`@tanstack/react-query`), SignalR (`@microsoft/signalr`)
- **Visualization & Reports:** Recharts, `react-markdown`, `remark-gfm`, `qrcode` (TOTP MFA provisioning)

---

## Local Setup

### Prerequisites

- **Node.js** 20+ and **npm**
- Cyroxen backend API running locally (optional if using Demo Preview mode)

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Create a `.env.local` file in the project root:

```env
NEXT_PUBLIC_BACKEND_URL=http://localhost:5086
```

### 3. Run the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Next.js Turbopack dev server on port 3000 |
| `npm run build` | Build production bundle |
| `npm run start` | Serve production build |
| `npm run lint` | Run ESLint |
| `npx tsc --noEmit` | Run TypeScript type check |

---

## Demo Preview Mode

Cyroxen includes a built-in **Demo Preview** mode so you can explore the full SOC console without connecting to a live backend.

- From `/login`, choose **Demo Preview** (or continue when `NEXT_PUBLIC_BACKEND_URL` is unreachable) to load curated Tracee telemetry, Sigma/AI triage alerts, MITRE ATT&CK coverage, topology nodes, and reports.
- Demo sessions stay entirely local in the browser and never mutate production data.

---

## Routes

| Route | Purpose |
| --- | --- |
| `/` | Executive SOC Dashboard — KPIs, alert volume, severity mix, and live SignalR stream |
| `/alerts` | Alerts & Incident Investigation Hub — search, filtering, AI & Sigma rule triage, and slide-over details |
| `/mitre` | MITRE ATT&CK Tactical Matrix — enterprise kill-chain coverage and technique drill-down |
| `/topology` | Network Topology — host relationships, blast-radius inspection, and containment controls |
| `/reports` | Incident & Executive Reports — structured Markdown forensic summaries and exports |
| `/sessions` | Active Sessions — enterprise device inventory and session revocation |
| `/profile` | Analyst Profile & Security — TOTP MFA QR enrollment, credentials, and preferences |
| `/login` | Authentication Gateway — analyst sign-in and Demo Preview entry |
| `/auth/callback` | SSO / OAuth authentication callback handler |
| `/auth/reset` | Password reset and account recovery flow |

---

## Branding & Metadata

- Vector app icons are served from `src/app/icon.svg` and `public/favicon.svg`, paired with `public/cyrexon-logo.png` for Apple touch icons and OpenGraph/Twitter previews.
- Search engine indexing is disabled (`robots: { index: false, follow: false }`) as expected for a private SOC console.
