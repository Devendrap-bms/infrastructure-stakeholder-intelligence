# Design System: Infrastructure Stakeholder Intelligence

**Project:** Government Technology SaaS Dashboard  
**Version:** 1.0  
**Last Updated:** 2026-12-10

---

## Overview

This design system is designed for a **Government Technology SaaS platform** that analyzes infrastructure stakeholders and risks. It combines **vibrant professional aesthetics** with **data-dense dashboard efficiency** using Next.js 16, React 19, Tailwind CSS 4, and shadcn/ui.

---

## 1. Color System (Light Theme)

### Primary Palette - Government Technology Identity

```css
/* Core semantic colors - Apply to globals.css */
:root {
  /* Government Blue - Primary brand */
  --primary: #1E40AF;           /* Royal Blue - professional, trustworthy */
  --primary-foreground: #FFFFFF;
  
  /* Secondary - Supportive blues and teal */
  --secondary: #3B82F6;         /* Sky Blue - approachable */
  --secondary-foreground: #000000;
  
  /* Accent - Vibrant amber for CTAs and highlights */
  --accent: #D97706;            /* Amber - energetic, attention-grabbing */
  --accent-foreground: #000000;
  
  /* Background - Clean, spacious */
  --background: #F8FAFC;        /* Very light blue-gray */
  --foreground: #1E3A8A;          /* Dark blue-gray for text */
  
  /* Cards - Clean white */
  --card: #FFFFFF;
  --card-foreground: #1E3A8A;
  
  /* Muted - Subtle UI elements */
  --muted: #E9EEF6;             /* Light blue-gray */
  --muted-foreground: #475569;    /* Medium gray */
  
  /* Borders - Subtle separation */
  --border: #DBEAFE;            /* Soft blue */
  --input: #DBEAFE;
  --ring: #1E40AF;
  
  /* Destructive - Red for errors */
  --destructive: #DC2626;
  --destructive-foreground: #FFFFFF;
}
```

### Status Colors

```css
/* Map to your existing badge system */
:root {
  --success: #10B981;           /* Emerald green */
  --warning: #F59E0B;           /* Amber */
  --info: #3B82F6;              /* Sky blue */
  --danger: #EF4444;            /* Red */
}
```

### Dark Mode Override

```css
.dark {
  --primary: #BFDBFE;           /* Lighter blue in dark mode */
  --primary-foreground: #0C1727;
  --background: #0C1727;        /* Deep navy */
  --foreground: #E0E7FF;          /* Light blue-white text */
  --card: #1E293B;              /* Dark cards */
  --card-foreground: #E0E7FF;
  --muted: #1E293B;
  --muted-foreground: #94A3B8;
  --border: #334155;
  --input: #334155;
  --ring: #BFDBFE;
}
```

---

## 2. Typography System

### Font Selection

**Fira Sans** - Clean, technical, accessible

```css
/* Add to globals.css after Tailwind imports */
@import url('https://fonts.googleapis.com/css2?family=Fira+Code:wght@400;500;600;700&family=Fira+Sans:wght@300;400;500;600;700&display=swap');

:root {
  --font-sans: 'Fira Sans', 'Inter', var(--font-geist-sans), sans-serif;
  --font-mono: 'Fira Code', var(--font-geist-mono), monospace;
}

/* Override Geist with Fira */
html {
  font-family: var(--font-sans);
}
```

### Typography Scale

| Token | Size | Font Weight | Line Height | Usage |
|-------|------|-------------|-------------|-------|
| `text-3xl` | 36px | 700 | 1.1 | Page titles |
| `text-2xl` | 28px | 700 | 1.2 | Section headings |
| `text-xl` | 24px | 600 | 1.3 | Card titles |
| `text-lg` | 18px | 600 | 1.4 | Subheadings |
| `text-base` | 16px | 400 | 1.5 | Body text |
| `text-sm` | 14px | 400 | 1.5 | Captions, labels |
| `text-xs` | 12px | 500 | 1.4 | Meta info |

---

## 3. Layout System

### Spacing Tokens

```css
:root {
  --space-xs: 4px;   /* 0.25rem - icon gaps, tight spacing */
  --space-sm: 8px;   /* 0.5rem - small padding, group gaps */
  --space-md: 16px;  /* 1rem - standard padding, gutter */
  --space-lg: 24px;  /* 1.5rem - section padding */
  --space-xl: 32px;  /* 2rem - large section gaps */
  --space-2xl: 48px; /* 3rem - major section margins */
  --space-3xl: 64px; /* 4rem - hero section padding */
}
```

### Breakpoints

| Size | Width | Container Max | Notes |
|------|-------|---------------|-------|
| `sm` | `640px` | `none` | Mobile landscape |
| `md` | `768px` | `768px` | Tablet portrait |
| `lg` | `1024px` | `1024px` | Desktop |
| `xl` | `1280px` | `1280px` | Large desktop |
| `2xl` | `1536px` | `1440px` | Wide screens |

---

## 4. Dashboard Layout

### Grid Systems

**Stat Cards (KPIs):**
```tsx
// 4 columns on desktop, 2 on tablet, 1 on mobile
<div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
  {/* StatCard */}
</div>
```

**Dashboard Content:**
```tsx
// Main content grid
<div className="grid gap-6">
  {/* Section 1 */}
  <section className="space-y-4">
    <h2>Section Title</h2>
    {/* Grid content */}
  </section>
  
  {/* Section 2 */}
  <section>
    <h2>Data Tables</h2>
    <Card>
      <CardContent>
        {/* Table */}
      </CardContent>
    </Card>
  </section>
</div>
```

---

## 5. Component Specifications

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
    <CardTitle>Card Title</CardTitle>
    <CardDescription>Optional description</CardDescription>
  </CardHeader>
  <CardContent>
    {/* Content */}
  </CardContent>
</Card>
```

### Tables

```tsx
<div className="rounded-md border overflow-x-auto">
  <table className="w-full text-sm">
    <thead>
      <tr className="bg-muted">
        <th className="px-4 py-3 text-left font-medium text-muted-foreground">Column</th>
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

### Forms

```tsx
// Accessible form structure
<div className="space-y-4">
  <div>
    <Label htmlFor="project-name" className="text-sm font-medium">
      Project Name
    </Label>
    <Input
      id="project-name"
      className="mt-1"
      placeholder="Enter project name"
    />
  </div>
  
  {/* Error message */}
  <div className="text-sm text-destructive" role="alert">
    Project name is required
  </div>
</div>
```

---

## 6. Charts & Data Visualization

### Chart Color Palette

```css
:root {
  --chart-1: #3B82F6;    /* Blue - primary data */
  --chart-2: #10B981;    /* Green - success/completed */
  --chart-3: #F59E0B;    /* Amber - warnings */
  --chart-4: #8B5CF6;    /* Purple - secondary data */
  --chart-5: #EF4444;    /* Red - critical/risk */
}
```

### Bullet Charts for KPIs (Recommended)
- Use `recharts` or `chart.js` with CSS variables
- Color ranges: `--chart-1` through `--chart-5`
- Always include text labels - color alone is insufficient

---

## 7. Sidebar Navigation

```tsx
// Updated navigation with improved visual hierarchy
const navigation = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard, label: "overview" },
  { name: "Projects", href: "/projects", icon: FolderKanban, label: "projects" },
  { name: "Documents", href: "/documents", icon: FileText, label: "documents" },
  { name: "Feedback", href: "/feedback", icon: MessageSquare, label: "feedback" },
  { name: "Conerns", href: "/concerns", icon: AlertTriangle, label: "concerns" },
  { name: "Knowledge Graph", href: "/graph", icon: Network, label: "knowledge" },
  { name: "Risks", href: "/risk", icon: ShieldAlert, label: "risks" },
  { name: "Prioritization", href: "/prioritization", icon: Trophy, label: "prioritize" },
  { name: "Historical", href: "/historical", icon: BookOpen, label: "history" },
  { name: "Evidence Search", href: "/evidence-search", icon: Search, label: "search" },
];
```

### Active State Colors
```css
/* Use primary color for active sidebar items */
.sidebar-item-active {
  @apply bg-primary/10 text-primary;
}
```

---

## 8. Responsive Behavior

### Mobile-First Approach

```tsx
// Responsive grid patterns
// 1 column mobile
<div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
  <Card>Content</Card>
</div>

// Tables on mobile
// Horizontal scroll wrapper
<div className="md:overflow-visible">
  <div className="w-full overflow-x-auto md:w-auto">
    <table>...</table>
  </div>
</div>

// Responsive typography
<h1 className="text-3xl md:text-4xl lg:text-5xl font-bold">
  Responsive Heading
</h1>
```

---

## 9. Accessibility Checklist

- [ ] All interactive elements have `cursor-pointer`
- [ ] Color contrast ≥ 4.5:1 (use [Contrast Checker](https://webaim.org/resources/contrastchecker/))
- [ ] Focus states visible (`focus-visible:ring-2 focus-visible:ring-ring`)
- [ ] `prefers-reduced-motion` respected
- [ ] Tables responsive with `overflow-x-auto`
- [ ] Form labels associated with inputs (`htmlFor`/`id`)
- [ ] Error messages announced to screen readers (`role="alert"`)

---

## 10. Implementation Notes

### File Locations
- **Global styles:** `src/app/globals.css` - add color variables after Tailwind imports
- **Fonts:** Import at top of `globals.css`
- **Components:** Use existing `src/components/ui/` patterns
- **Pages:** Follow `src/app/` App Router structure

### Tailwind Configuration
Your existing setup uses `tailwindcss` 4.3.3 with CSS variables. The design system integrates by:
1. Overriding CSS variables in `globals.css`
2. Using shadcn/ui components with custom CSS variables
3. Applying utility classes with semantic naming

### Design Tokens Export

To export tokens in CSS format:
```bash
# Generate CSS variables file
cat > src/styles/tokens.css << 'EOF'
:root {
  --primary: #1E40AF;
  --secondary: #3B82F6;
  --accent: #D97706;
  /* ... rest of tokens ... */
}
EOF
```

---

## 11. Quick Reference

| Component | Primary Class | Notes |
|-----------|---------------|-------|
| Primary Button | `bg-primary hover:bg-primary/90` | CTA actions |
| Secondary Button | `variant="outline"` | Secondary actions |
| Card | `bg-card border-border` | Content containers |
| Stat Card | `hover:shadow-lg transition-shadow cursor-pointer` | KPI cards |
| Table Row | `hover:bg-muted/50 transition-colors` | Interactive tables |
| Sidebar Item | `hover:bg-sidebar-accent` | Navigation links |

---

## Next Steps

1. Update `globals.css` with the color tokens
2. Add Fira font imports
3. Review existing pages against this system
4. Create page-specific overrides in `design-system/pages/`