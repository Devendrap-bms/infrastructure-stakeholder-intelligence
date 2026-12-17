"use client";

import { Component, type ReactNode } from "react";
import { ErrorState } from "@/components/app/page-states";

type Props = { children: ReactNode; title?: string; message?: string };

/**
 * Convex queries throw when the signed-in role is not allowed to read something.
 * This keeps that failure inside one panel instead of breaking the whole page.
 */
export class PanelBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <ErrorState
          title={this.props.title ?? "This section is not available"}
          message={
            this.props.message ??
            "You may not have access to it, or it could not be loaded."
          }
          onRetry={() => this.setState({ failed: false })}
        />
      );
    }
    return this.props.children;
  }
}