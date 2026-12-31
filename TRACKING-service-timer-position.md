# Tracking: Service timer projector position (Centre / Upper ⅓)

Started 2026-12-31. Goal: for the NYE countdown, let the operator show the service timer in the upper third of the LED wall (singers stand in front of the lower part).

## Plan / status
- [x] 1. State: `serviceTimerProjectorPosition` + `setServiceTimerPosition()` + broadcast — `src/lib/state/controls.svelte.ts`
- [x] 2. Operator preview payload — `src/lib/components/layout/ControlPanel.svelte`
- [x] 3. Projector rendering (top band, no full-screen dim, height-capped font) — `src/lib/components/layout/display/ProjectorDisplay.svelte`
- [x] 4. Operator UI segmented control Centre | Upper ⅓ — `src/lib/components/layout/controlpanel/tabs/ControlsTab.svelte`
- [x] 5. Remote: `SET_SERVICE_TIMER_POSITION` command — `src/routes/(app)/+layout.svelte` + `src/routes/remote/components/timers.svelte`
- [x] 6. Type check (`svelte-check`) — no errors in touched files (16 errors exist elsewhere, unrelated)
- [ ] 7. Manual test on the real projector/LED output (user)
- [ ] 8. Commit (only these files, not the shortcuts work)

## Notes
- Unrelated uncommitted work exists in the tree (shortcuts.ts, operator settings page, ShortcutSettings.svelte) — do not touch/commit with this.
- Timer layer only shows when no lyric is live (`!display.liveText`) — operator must clear text.
- Timer stops at 00:00; no celebration state.

## Manual test checklist
1. Controls tab → set Service Target 00:00 → Start. Projector toggle on.
2. Clear lyrics (no live text) → timer shows centred with dim overlay.
3. Click "Upper ⅓" → timer jumps to top band, no full-screen dim, HH:MM:SS fits width.
4. Switch back to "Centre" → original look.
5. Remote → Timers → Centre / Upper ⅓ buttons switch the projector and highlight correctly.
6. Restart note: position resets to Centre on app restart (not persisted).

---
# Phase 2: NYE finale (requested 2026-12-31)
Decisions (user): big zooming numbers for the **last 60 seconds** (60…1); at 0 the timer **disappears**; operator picks a **Shoot** to auto-fire at 0.

- [x] A. ControlsState: `zeroShootId`, watcher that at 0 fires the shoot (shootState.getShoot + presentation.fire) then stopServiceTimer() — `controls.svelte.ts`
- [x] B. Projector: last-60s big number with zoom transition, hide at <=0 locally — `ProjectorDisplay.svelte`
- [x] C. Operator UI: "At zero, show:" Shoot dropdown — `ControlsTab.svelte`
- [x] D. svelte-check
- [ ] E. Manual test (user) — see Phase 2 test below
- [ ] F. Commit phase 1 + 2 together (exclude shortcuts work)

## Phase 2 manual test
1. Shoots: create "Happy New Year" shoot (text and/or fireworks video).
2. Controls tab → "At zero, show" → pick it. Set Service Target ~2 min ahead → Start.
3. At 60s remaining projector switches to big zooming numbers 60…1 (works in Centre and Upper ⅓).
4. At 0: timer vanishes on projector, stage and remote; shoot fires live immediately.
5. Repeat with "Nothing" selected → timer just clears.
6. Note: queued shoot choice resets to Nothing on app restart (not persisted).

## Implementation notes
- Zero watcher runs only in operator window (`controlsState` is only imported there), 100ms poll, fires once then `stopServiceTimer()`.
- Shoot cue is pre-loaded on select and re-loaded on Start, so no DB read at midnight.
- Projector hides timer itself the moment local diff <= 0 (no 00:00 flash).
