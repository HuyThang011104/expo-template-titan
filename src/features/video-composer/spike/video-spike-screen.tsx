/**
 * TEMPORARY Phase 0 spike (VC0.3). Remove in VC5.4.
 *
 * Proves the native engine can preview and export one clip on a real device.
 * The runtime (engine + Skia imports) is lazy so the route stays safe on an
 * older dev client that lacks the native module.
 */

import { Redirect } from "expo-router";
import { Component, lazy, Suspense, type ErrorInfo, type ReactNode } from "react";

import { Button, Screen, Spinner, Text } from "@/shared/ui";

import { isVideoEngineAvailable } from "../lib/engine-availability";

const VideoSpikeRuntime = lazy(() => import("./video-spike-runtime"));

type BoundaryState = { error: Error | null };

class SpikeErrorBoundary extends Component<
  { children: ReactNode },
  BoundaryState
> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[video-spike] runtime failed", error, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <Screen>
          <Text variant="title">Engine spike failed</Text>
          <Text variant="body" color="textSecondary">
            {this.state.error.message}
          </Text>
          <Button
            title="Retry"
            onPress={() => {
              this.setState({ error: null });
            }}
          />
        </Screen>
      );
    }
    return this.props.children;
  }
}

export function VideoSpikeScreen() {
  if (!__DEV__) return <Redirect href="/" />;

  if (!isVideoEngineAvailable()) {
    return (
      <Screen>
        <Text variant="title">Video engine unavailable</Text>
        <Text variant="body" color="textSecondary">
          Rebuild the dev client with react-native-skia-webgpu-video and the
          MediaPipeline thumbnail API.
        </Text>
      </Screen>
    );
  }

  return (
    <SpikeErrorBoundary>
      <Suspense
        fallback={
          <Screen>
            <Spinner />
            <Text variant="body" color="textSecondary">
              Loading engine…
            </Text>
          </Screen>
        }
      >
        <VideoSpikeRuntime />
      </Suspense>
    </SpikeErrorBoundary>
  );
}
