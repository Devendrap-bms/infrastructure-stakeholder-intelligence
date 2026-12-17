# Design System Master File

> **LOGIC:** When building a specific page, first check `design-system/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** Infrastructure Stakeholder Intelligence  
**Generated:** 2026-12-10 20:12:40  
**Category:** Analytics Dashboard

---

## Global Rules

### Color Palette (Implemented)

| Role | Hex | CSS Variable | Tailwind Class |
|------|-----|--------------|----------------|
| Primary | `#1E40AF` | `--primary` | `text-primary` / `bg-primary` |
| On Primary | `#FFFFFF` | `--primary-foreground` | `text-primary-foreground` |
| Secondary | `#3B82F6` | `--secondary` | `text-secondary` / `bg-secondary` |
| Accent/CTA | `#D97706` | `--accent` | `text-accent` / `bg-accent` |
| Background | `#F8FAFC` | `--background` | `bg-background` |
| Foreground | `#1E3A8A` | `--foreground` | `text-foreground` |
| Card | `#FFFFFF` | `--card` | `bg-card` |
| Card Foreground | `#1E3A8A` | `--card-foreground` | `text-card-foreground` |
| Muted | `#E9EEF6` | `--muted` | `bg-muted` |
| Muted Foreground | `#475569` | `--muted-foreground` | `text-muted-foreground` |
| Border | `#DBEAFE` | `--border` | `border-border` |
| Destructive | `#DC2626` | `--destructive` | `text-destructive` / `bg-destructive` |
| Ring | `#1E40AF` | `--ring` | `focus:ring-ring` |

**Chart Colors:**
| Color | Hex | Usage |
|-------|-----|-------|
| Chart 1 | `#3B82F6` | Primary data series |
| Chart 2 | `#10B981` | Success / Completed |
| Chart 3 | `#F59E0B` | Warnings / Pending |
| Chart 4 | `#8B5CF6` | Secondary data |
| Chart 5 | `#EF4444` | Critical / Risk |

### Typography (Implemented)

**Fonts:** Fira Sans (body), Fira Code (code/monospace)  
**Source:** `next/font/google` in `src/app/layout.tsx`

**Implementation:**
```tsx
// In layout.tsx
import { Fira_Sans, Fira_Code } from "next/font/google";

const firaSans = Fira_Sans({
  variable: "--font-fira-sans",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
});

const firaCode = Fira_Code({
  variable: "--font-fira-code",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});
```

**CSS Variables:**
```css
@theme inline {
  --font-sans: 'Fira Sans', 'Inter', var(--font-geist-sans), sans-serif;
  --font-mono: 'Fira Code', var(--font-geist-mono), monospace;
}
```

### Spacing System

| Token | Value | Usage |
|-------|-------|-------|
| `--space-xs` | `4px` / `0.25rem` | Icon gaps, micro-spacing |
| `--space-sm` | `8px` / `0.5rem` | Small padding, element gaps |
| `--space-md` | `16px` / `1rem` | Standard padding, gutter |
| `--space-lg` | `24px` / `1.5rem` | Section padding |
| `--space-xl` | `32px` / `2rem` | Large section gaps |
| `--space-2xl` | `48px` / `3rem` | Major section margins |
| `--space-3xl` | `64px` / `4rem` | Hero section padding |

### Shadow System

| Level | Value | Usage |
|-------|-------|-------|
| `shadow-sm` | `0 1px 2px rgba(0,0,0,0.05)` | Subtle elevation |
| `shadow-md` | `0 4px 6px rgba(0,0,0,0.1)` | Cards, buttons |
| `shadow-lg` | `0 10px 15px rgba(0,0,0,0.1)` | Modals, dropdowns |
| `shadow-xl` | `0 20px 25px rgba(0,0,0,0.15)` | Hero elements |

---

## Component Specs (shadcn/ui)

### Buttons

```tsx
// Primary - for CTAs and main actions
<Button className="bg-primary hover:bg-primary/90 text-primary-foreground">
  Primary Action
</Button>

// Secondary - for secondary actions
<Button variant="outline" className="border-primary text-primary hover:bg-primary/10">
  Secondary
</Button>

// Accent - for destructive/expansive actions
<Button className="bg-accent hover:bg-accent/90 text-accent-foreground">
  Accent Action
</Button>
```

### Cards

```tsx
<Card className="border-border bg-card hover:shadow-lg transition-shadow">
  <CardHeader>
    <CardTitle>Title</CardTitle>
    <CardDescription>Optional description</CardDescription>
  </CardHeader>
  <CardContent>Content</CardContent>
</Card>
```

### Forms (shallow integration)

Use React Hook Form with shadcn Field:
```tsx
import { useForm } from "react-hook-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

const form = useForm();
<Controller
  render={({ field }) => (
    <Field>
      <Input {...field} />
    </Field>
  )}
/>
```

### Tables

```tsx
<div className="rounded-md border overflow-x-auto">
  <table className="w-full text-sm">
    <thead>
      <tr className="bg-muted">
        <th className="px-4 py-3 text-left text-sm font-medium text-muted-foreground">Column</th>
      </tr>
    </thead>
    <tbody className="divide-y">
      <tr className="hover:bg-muted/50 transition-colors">
        <td className="px-4 py-3">Cell</td>
      </tr>
    </tbody>
  </table>
</div>
```

---

## Layout System

### Dashboard Grid

**Stat Cards (KPIs):**
```tsx
<div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
  <StatCard />
</div>
```

**Dashboard Content:**
```tsx
<div className="space-y-6">
  <section className="space-y-4">
    <h2>Section Title</h2>
    {/* Grid content */}
  </section>
</div>
```

### Sidebar Navigation

The existing sidebar in `src/app/dashboard/layout.tsx` follows the Enterprise Gateway pattern. Navigation items use:
- Primary color (`text-primary`) for active states
- Muted background (`bg-sidebar-accent`) for hover
- Consistent icon set: `lucide-react`

---

## Charts & Data Visualization

### Chart Color Variables
Apply to chart containers:
```tsx
// Bar charts - sequential colors
<div className="flex gap-2">
  <div className="w-4 h-4 bg-chart-1 rounded" />
  <div className="w-4 h-4 bg-chart-2 rounded" />
  <div className="w-4 h-4 bg-chart-3 rounded" />
</div>
```

### Bullet Charts for KPIs
- Use `recharts` or `chart.js` with CSS variables
- Always include text labels - color alone is insufficient

---

## Responsive Breakpoints

| Size | Width | Behavior |
|------|-------|----------|
| Mobile | `< 640px` | Single column |
| Tablet | `640px - 1024px` | 2 columns |
| Desktop | `> 1024px` | 4 columns |

**Tables:** Horizontal scroll wrapper (`overflow-x-auto`) on mobile

---

## Accessibility Requirements

- [ ] All interactive elements have `cursor-pointer`
- [ ] Color contrast ≥ 4.5:1
- [ ] Focus states visible (`focus-visible:ring-2 focus-visible:ring-ring`)
- [ ] `prefers-reduced-motion` respected
- [ ] Tables responsive with `overflow-x-auto`
- [ ] Form labels associated with inputs (`htmlFor`/`id`)
- [ ] Error messages announced (`role="alert"`)

---

## Pre-Delivery Checklist

- [ ] TypeScript compiles clean
- [ ] Build succeeds
- [ ] No emojis as icons (use Lucide SVGs)
- [ ] `cursor-pointer` on all clickable elements
- [ ] Hover states with smooth transitions (150-300ms)
- [ ] Light/dark mode contrast verified
- [ ] Focus states visible for keyboard nav
- [ ] Responsive: 375px, 768px, 1024px, 1440px
- [ ] No horizontal scroll on mobile

---

## Stack Integration Notes

### File Locations
- **Global styles:** `src/app/globals.css` - CSS variables defined here
- **Fonts:** `src/app/layout.tsx` - Font loading via `next/font/google`
- **Components:** `src/components/ui/` - shadcn/ui components
- **Pages:** `src/app/` - App Router structure

### Tailwind CSS 4
- Uses CSS variables (`oklch` color space)
- `@theme inline` for design tokens
- Native dark mode via `.dark` class

### shadcn/ui Components
All components use semantic class names (`text-primary`, `bg-card`, etc.) that map to CSS variables defined in globals.css.