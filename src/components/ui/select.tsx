"use client";
import * as React from "react";
import { cn } from "cn";
import { ChevronDown, Check } from "lucide-react";

type SelectProps = {
  value: string;
  onValueChange: (value: string) => void;
  disabled?: boolean;
  children: React.ReactNode;
};

type SelectTriggerProps = {
  placeholder?: string;
  className?: string;
  children?: React.ReactNode;
};

type SelectContentProps = {
  children: React.ReactNode;
  className?: string;
};

type SelectItemProps = {
  value: string;
  children: React.ReactNode;
  disabled?: boolean;
};

type SelectValueProps = {
  placeholder?: string;
};

type SelectContextType = {
  value: string;
  onValueChange: (value: string) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
  disabled?: boolean;
};

const SelectContext = React.createContext<SelectContextType | null>(null);

function Select({ value, onValueChange, disabled, children }: SelectProps) {
  const [open, setOpen] = React.useState(false);

  return (
    <SelectContext.Provider value={{ value, onValueChange, open, setOpen, disabled }}>
      {children}
    </SelectContext.Provider>
  );
}

function SelectTrigger({ placeholder, className, children }: SelectTriggerProps) {
  const context = React.useContext(SelectContext);

  if (!context) {
    throw new Error("SelectTrigger must be used within a Select");
  }

  const { open, setOpen, disabled, value } = context;

  return (
    <button
      type="button"
      className={cn(
        "flex h-10 w-full items-center justify-between rounded-lg border bg-background px-3 py-2 text-sm",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
        className
      )}
      onClick={() => !disabled && setOpen(!open)}
      disabled={disabled}
    >
      {children || <span className="truncate">{placeholder || value || "Select an option"}</span>}
      <ChevronDown className="h-4 w-4 opacity-50" />
    </button>
  );
}

function SelectValue({ placeholder }: SelectValueProps) {
  const context = React.useContext(SelectContext);

  if (!context) {
    throw new Error("SelectValue must be used within a Select");
  }

  const { value } = context;

  return <span>{placeholder || value || "Select an option"}</span>;
}

function SelectContent({ children, className }: SelectContentProps) {
  const context = React.useContext(SelectContext);

  if (!context) {
    throw new Error("SelectContent must be used within a Select");
  }

  const { open, setOpen } = context;

  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-50"
        onClick={() => setOpen(false)}
      />
      <div
        className={cn(
          "absolute z-50 w-[calc(var(--width, 200px)+2px)] overflow-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-md",
          "max-h-60",
          className
        )}
      >
        {children}
      </div>
    </>
  );
}

function SelectItem({ value, children, disabled }: SelectItemProps) {
  const context = React.useContext(SelectContext);

  if (!context) {
    throw new Error("SelectItem must be used within a Select");
  }

  const { onValueChange, setOpen, disabled: contextDisabled, value: selectedValue } = context;

  const isDisabled = disabled || contextDisabled;
  const isSelected = value === selectedValue;

  return (
    <div
      role="option"
      aria-selected={isSelected}
      tabIndex={0}
      className={cn(
        "relative flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm",
        "hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground",
        "data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
        isDisabled && "pointer-events-none opacity-50",
        isSelected && "bg-accent"
      )}
      onClick={(e) => {
        e.stopPropagation();
        if (!isDisabled) {
          onValueChange(value);
          setOpen(false);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          if (!isDisabled) {
            onValueChange(value);
            setOpen(false);
          }
        }
        if (e.key === "Escape") {
          setOpen(false);
        }
      }}
    >
      <Check className={cn("mr-2 h-4 w-4", isSelected ? "opacity-100" : "opacity-0")} />
      <span className="truncate">{children}</span>
    </div>
  );
}

export {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
};