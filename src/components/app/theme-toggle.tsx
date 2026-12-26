"use client";

import { Check, Monitor, Moon, Sun } from "lucide-react";
import { type Theme, useTheme } from "@/components/app/theme-provider";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const OPTIONS: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const Icon = resolvedTheme === "dark" ? Moon : Sun;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Change theme"
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon" }),
          className,
        )}
      >
        <Icon className="h-4 w-4" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        {OPTIONS.map((option) => (
          <DropdownMenuItem
            key={option.value}
            onClick={() => setTheme(option.value)}
            className="flex items-center justify-between gap-2"
          >
            <span className="flex items-center gap-2">
              <option.icon className="h-4 w-4" aria-hidden />
              {option.label}
            </span>
            {theme === option.value ? (
              <Check className="h-4 w-4 text-primary" aria-label="Selected" />
            ) : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Inline three-way selector for the Settings page. */
export function ThemeSelector() {
  const { theme, setTheme } = useTheme();
  return (
    <fieldset className="flex flex-wrap gap-2">
      <legend className="sr-only">Theme</legend>
      {OPTIONS.map((option) => (
        <Button
          key={option.value}
          type="button"
          variant={theme === option.value ? "default" : "outline"}
          aria-pressed={theme === option.value}
          onClick={() => setTheme(option.value)}
        >
          <option.icon aria-hidden />
          {option.label}
        </Button>
      ))}
    </fieldset>
  );
}