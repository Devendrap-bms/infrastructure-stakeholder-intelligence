"use client";

import { Component, type ReactNode } from "react";
import { ErrorState } from "@/components/app/page-states";

type Props = { children: ReactNode; title?: string; message?: string };

/**
 * Convex queries throw when the signed-in role is not allowed to read something.
 * This keeps that failure inside one panel instead of breaking the whole page.
 */
export class PanelBoundary extends Component<
  Props,
  { failed: boolean; isPermissionError: boolean }
> {
  state = { failed: false, isPermissionError: false };

  static getDerivedStateFromError(error: Error) {
    const isPermissionError =
      /unauthorized|permission|not authorized|access required|access denied/i.test(
        error?.message ?? "",
      );
    return { failed: true, isPermissionError };
  }

  render() {
    if (this.state.failed) {
      return (
        <ErrorState
          title={
            this.state.isPermissionError
              ? "You don't have permission to access this project"
              : (this.props.title ?? "This section is not available")
          }
          message={
            this.state.isPermissionError
              ? "You are only able to access projects you created or were explicitly assigned to."
              : (this.props.message ??
                "You may not have access to it, or it could not be loaded.")
          }
          onRetry={() =>
            this.setState({ failed: false, isPermissionError: false })
          }
        />
      );
    }
    return this.props.children;
  }
}