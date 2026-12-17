# Adds the shared app shell to authenticated routes that have no layout.tsx yet.
# Run from the repository root: .\scripts\add-route-layouts.ps1
$routes = @(
  "documents", "feedback", "concerns", "graph", "risk",
  "prioritization", "historical", "evidence-search", "departments"
)

$content = @'
import type { ReactNode } from "react";
import DashboardLayout from "@/app/dashboard/layout";

export default function RouteLayout({ children }: { children: ReactNode }) {
  return <DashboardLayout>{children}</DashboardLayout>;
}
'@

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

foreach ($route in $routes) {
  $dir = Join-Path "src/app" $route
  $file = Join-Path $dir "layout.tsx"
  if (-not (Test-Path $dir)) { Write-Host "SKIP (no route folder): $route"; continue }
  if (Test-Path $file) { Write-Host "SKIP (layout exists): $route"; continue }
  [System.IO.File]::WriteAllText((Join-Path (Get-Location) $file), $content + "`n", $utf8NoBom)
  Write-Host "CREATED: $file"
}