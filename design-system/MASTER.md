# Design System — Aga Model Hospital Medical Inventory

**Arabic Title:** نظام إدارة مخزن المستلزمات الطبية — مستشفى أجا النموذجي  
**Authority:** وزارة الصحة والسكان (Ministry of Health and Population, Egypt)  
**Direction & Locale:** Arabic RTL (`dir="rtl" lang="ar"`)

## 1. Visual Direction & Color Tokens

A clinical, high-trust healthcare operations palette built on a 3-layer CSS token architecture (`css/tokens.css`):
- **Primitive Layer:** Raw Tailwind-like ramps (`--teal-*`, `--emerald-*`, `--gold-*`, `--slate-*`, semantic status ramps).
- **Semantic Layer:** Purpose aliases (`--color-bg`, `--color-surface`, `--color-primary`, `--color-danger`, `--color-warning`, `--color-success`) with full `[data-theme="dark"]` parity.
- **Component Layer:** Sizing and surface overrides (`--btn-height-*`, `--input-height`, `--table-header-bg`, `--table-row-hover`).

| Role | Light Mode | Dark Mode | Purpose |
|------|------------|-----------|---------|
| Primary Brand | `#0B6E6E` | `#27B1AC` | Navigation accents, primary CTAs, active tabs |
| Secondary Accent | `#0F9D8A` | `#34C7B1` | Healthcare vitality, progress indicators |
| Ministry Gold | `#C89B3C` | `#DFB65D` | Official gov top bar, subtle prestige accent |
| App Surface | `#F3F7F8` / `#FFFFFF` | `#0B161D` / `#13232D` | High-legibility card & table surfaces |
| Status: Normal / In Stock | `#059669` | `#34D399` | Healthy stock & matched audit counts |
| Status: Warning / Low / Expiring | `#D97706` | `#FBBF24` | Below reorder threshold or near expiry (≤60 days) |
| Status: Critical / Out / Expired | `#DC2626` | `#F87171` | Zero stock, expired lot, or audit shortage |

## 2. Typography & Iconography
- **Font Stack:** `'Cairo', 'Tajawal', 'Segoe UI', Tahoma, system-ui, sans-serif` (Google Fonts loaded gracefully with native Arabic fallback so offline & Electron work identically).
- **Monospace Numerals:** `'JetBrains Mono', ui-monospace` for item codes, voucher numbers, and batch lots (`direction: ltr; unicode-bidi: isolate`).
- **Icons:** Uniform inline SVG icon registry (`js/icons.js`), 20×20 / 24×24 viewBox, `stroke-width: 1.85`, **zero emojis** as structural UI icons.

## 3. Accessibility & UX Rules
- Minimum touch/button target height: `36px`–`48px`.
- Visible keyboard focus ring via `--shadow-focus`.
- Semantic status always paired with text badges (never color alone).
- Full print stylesheets (`@media print`) for vouchers (`إذن إضافة`, `إذن صرف`) and reports.
- `prefers-reduced-motion` honored globally.

## 4. Layout Hierarchy
- `index.html`: Landing Hub (Gov Topbar → Sticky Navbar → Hero + Live KPI Glass Panel → 5 Services Grid → Real-time Alerts & Activity Timeline → About Hospital → Contact Form with Validation → Footer).
- `page1.html` – `page5.html`: Consistent Operational Shell (Gov Topbar → Sticky Navbar → Breadcrumb & Page Header → Live KPI Strip → Card Toolbar [Search + Filters + Actions] → Sortable/Paginated RTL Data Grid → Slide/Modal CRUD Forms).
- `slides.html`: Executive RTL Presentation Deck using the exact same design tokens.
