// src/lib/state/controls.svelte.ts
import { emit, listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { presentation } from "$lib/state/presentation.svelte";
import { shootState } from "$lib/state/shoot.svelte";

export type ServiceTimerPosition = "center" | "upper-third";

export class ControlsState {
  // -------------------------
  // Stage Message State
  // -------------------------
  stageMessage = $state("");
  showMessageOnStage = $state(false);
  showMessageOnProjector = $state(false);
  isMessageActive = $derived(
    this.showMessageOnStage || this.showMessageOnProjector,
  );

  // -------------------------
  // Service Countdown State
  // -------------------------
  serviceTargetTimestamp = $state<number | null>(null);
  showServiceTimerOnStage = $state(false);
  showServiceTimerOnProjector = $state(true);
  serviceTimerProjectorPosition = $state<ServiceTimerPosition>("center");
  // Shoot to auto-fire when the service countdown reaches zero (null = none)
  serviceZeroShootId = $state<string | null>(null);
  private serviceZeroWatcher: ReturnType<typeof setInterval> | null = null;
  // Pre-loaded so the shoot fires instantly at zero (no DB round-trip at midnight)
  private serviceZeroCue: any = null;
  isServiceTimerActive = $derived(this.serviceTargetTimestamp !== null);

  // -------------------------
  // Speaker Timer State
  // -------------------------
  speakerDurationMs = $state(50 * 60 * 1000);
  speakerTargetTimestamp = $state<number | null>(null);
  speakerPausedRemainingMs = $state<number | null>(null);
  showSpeakerTimerOnStage = $state(true);
  showSpeakerTimerOnProjector = $state(false);
  isSpeakerTimerRunning = $derived(this.speakerTargetTimestamp !== null);
  speakerTotalDurationMs = $state(0);

  constructor() {
    this.initSyncListener();
  }

  private async initSyncListener() {
    try {
      await listen("request-controls-state", () => {
        this.broadcastControls();
      });
    } catch (err) {
      console.error("[Operator] Failed to bind controls listener:", err);
    }
  }

  // --- Messages ---
  setStageMessage(text: string) {
    this.stageMessage = text;
  }
  clearStageMessage() {
    this.stageMessage = "";
    this.showMessageOnStage = false;
    this.showMessageOnProjector = false;
    this.broadcastControls();
  }
  toggleMessageStage() {
    this.showMessageOnStage = !this.showMessageOnStage;
    this.broadcastControls();
  }
  toggleMessageProjector() {
    this.showMessageOnProjector = !this.showMessageOnProjector;
    this.broadcastControls();
  }

  // --- Service Timer ---
  startServiceTimer(targetDate: Date) {
    this.serviceTargetTimestamp = targetDate.getTime();
    this.startServiceZeroWatcher();
    // Refresh the pre-loaded shoot in case it was edited since it was picked
    if (this.serviceZeroShootId) this.setServiceZeroShoot(this.serviceZeroShootId);
    this.broadcastControls();
  }
  stopServiceTimer() {
    this.clearServiceZeroWatcher();
    this.serviceTargetTimestamp = null;
    this.broadcastControls();
  }
  async setServiceZeroShoot(shootId: string | null) {
    this.serviceZeroShootId = shootId;
    this.serviceZeroCue = null;
    if (!shootId) return;
    try {
      const cue = await shootState.getShoot(shootId);
      // Ignore if the selection changed while loading
      if (this.serviceZeroShootId === shootId) this.serviceZeroCue = cue;
    } catch (err) {
      console.error("[Controls] Failed to pre-load zero shoot:", err);
    }
  }

  // Operator-side watcher: at zero, remove the timer everywhere and fire the queued shoot
  private startServiceZeroWatcher() {
    this.clearServiceZeroWatcher();
    this.serviceZeroWatcher = setInterval(() => {
      if (
        this.serviceTargetTimestamp === null ||
        Date.now() < this.serviceTargetTimestamp
      ) {
        return;
      }
      const shootId = this.serviceZeroShootId;
      this.stopServiceTimer();
      if (shootId) this.fireZeroShoot(shootId);
    }, 100);
  }
  private clearServiceZeroWatcher() {
    if (this.serviceZeroWatcher !== null) {
      clearInterval(this.serviceZeroWatcher);
      this.serviceZeroWatcher = null;
    }
  }
  private async fireZeroShoot(shootId: string) {
    try {
      const cue =
        this.serviceZeroCue?.id === shootId
          ? this.serviceZeroCue
          : await shootState.getShoot(shootId);
      // Re-fetch next time so later edits to the shoot are picked up
      this.serviceZeroCue = null;
      if (cue) presentation.fire(cue);
    } catch (err) {
      console.error("[Controls] Failed to fire zero shoot:", err);
    }
  }
  toggleServiceTimerStage() {
    this.showServiceTimerOnStage = !this.showServiceTimerOnStage;
    this.broadcastControls();
  }
  toggleServiceTimerProjector() {
    this.showServiceTimerOnProjector = !this.showServiceTimerOnProjector;
    this.broadcastControls();
  }
  setServiceTimerPosition(position: ServiceTimerPosition) {
    this.serviceTimerProjectorPosition = position;
    this.broadcastControls();
  }

  // --- Speaker Timer ---
  startSpeakerTimer() {
    if (this.speakerPausedRemainingMs !== null) {
      this.speakerTargetTimestamp = Date.now() + this.speakerPausedRemainingMs;
      this.speakerPausedRemainingMs = null;
    } else {
      this.speakerTargetTimestamp = Date.now() + this.speakerDurationMs;
    }
    this.broadcastControls();
  }
  pauseSpeakerTimer() {
    if (this.speakerTargetTimestamp) {
      this.speakerPausedRemainingMs = this.speakerTargetTimestamp - Date.now();
      this.speakerTargetTimestamp = null;
      this.broadcastControls();
    }
  }
  resetSpeakerTimer() {
    this.speakerTargetTimestamp = null;
    this.speakerPausedRemainingMs = null;
    this.broadcastControls();
  }
  adjustSpeakerTimer(minutes: number) {
    const adjustmentMs = minutes * 60 * 1000;

    // NEW: Always adjust the base duration so the Stage percentage math stays accurate!
    this.speakerDurationMs = Math.max(0, this.speakerDurationMs + adjustmentMs);

    if (this.speakerTargetTimestamp !== null) {
      this.speakerTargetTimestamp += adjustmentMs;
    } else if (this.speakerPausedRemainingMs !== null) {
      this.speakerPausedRemainingMs += adjustmentMs;
    }
    this.broadcastControls();
  }
  setSpeakerDuration(minutes: number) {
    this.speakerDurationMs = minutes * 60 * 1000;
    if (!this.isSpeakerTimerRunning && this.speakerPausedRemainingMs === null) {
      this.broadcastControls();
    }
  }
  toggleSpeakerTimerStage() {
    this.showSpeakerTimerOnStage = !this.showSpeakerTimerOnStage;
    this.broadcastControls();
  }
  toggleSpeakerTimerProjector() {
    this.showSpeakerTimerOnProjector = !this.showSpeakerTimerOnProjector;
    this.broadcastControls();
  }

  // --- Broadcast ---
  public async broadcastControls() {
    const now = Date.now();
    const payload = {
      stageMessage: this.stageMessage,
      showMessageOnStage: this.showMessageOnStage,
      showMessageOnProjector: this.showMessageOnProjector,

      // end relative time to eliminate network clock drift!
      serviceRemainingMs: this.serviceTargetTimestamp
        ? this.serviceTargetTimestamp - now
        : null,
      showServiceTimerOnStage: this.showServiceTimerOnStage,
      showServiceTimerOnProjector: this.showServiceTimerOnProjector,
      serviceTimerProjectorPosition: this.serviceTimerProjectorPosition,

      speakerRemainingMs: this.speakerTargetTimestamp
        ? this.speakerTargetTimestamp - now
        : this.speakerPausedRemainingMs,
      isSpeakerRunning: this.speakerTargetTimestamp !== null,
      speakerTotalDurationMs: this.speakerDurationMs,
      showSpeakerTimerOnStage: this.showSpeakerTimerOnStage,
      showSpeakerTimerOnProjector: this.showSpeakerTimerOnProjector,
    };

    try {
      await emit("controls-update", payload);
      await invoke("broadcast_payload", {
        eventType: "controls-update",
        payload: payload,
      });
    } catch (error) {
      console.error("Failed to broadcast controls:", error);
    }
  }
}

export const controlsState = new ControlsState();
