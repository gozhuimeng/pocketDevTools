/**
 * All UI styles live in this string (no external assets).
 *
 * Conventions that keep the light-DOM CSP fallback working:
 *  - every rule selector starts with `.pt-ui` (or is a @keyframes block),
 *  - no other class name contains the substring ".pt-ui".
 * In fallback mode every `.pt-ui` occurrence is rewritten to `#__pt_root.pt-ui`.
 */
export const UI_CSS = `
.pt-ui {
  position: fixed !important;
  top: 0 !important;
  right: 0 !important;
  bottom: 0 !important;
  left: 0 !important;
  z-index: 2147483647 !important;
  pointer-events: none !important;
  margin: 0 !important;
  padding: 0 !important;
  border: 0 !important;
  background: transparent !important;
  color: #111827;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif;
  font-size: 14px;
  line-height: 1.45;
  font-weight: 400;
  font-style: normal;
  text-align: left;
  text-transform: none;
  letter-spacing: normal;
  direction: ltr;
  color-scheme: light;
  -webkit-text-size-adjust: 100%;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
}
.pt-ui *, .pt-ui *::before, .pt-ui *::after {
  box-sizing: border-box;
}
.pt-ui button {
  font: inherit;
  color: inherit;
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  -webkit-appearance: none;
  appearance: none;
  text-transform: none;
  letter-spacing: normal;
  box-shadow: none;
  text-align: inherit;
}
.pt-ui button:active {
  opacity: 0.82;
}
.pt-ui .__pt_probe_9f3c {
  position: absolute !important;
  left: -9999px !important;
  top: 0 !important;
  width: 7px !important;
  height: 7px !important;
}

/* ---------- highlight ---------- */
.pt-ui .pt-hl {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 1;
  pointer-events: none;
  display: none;
}
.pt-ui .pt-hl.is-visible {
  display: block;
}
.pt-ui .pt-hl-box {
  position: fixed;
  pointer-events: none;
  display: none;
}
.pt-ui .pt-hl-box.is-visible {
  display: block;
}
.pt-ui .pt-hl-margin { background: rgba(246, 178, 107, 0.42); }
.pt-ui .pt-hl-border { background: rgba(255, 229, 100, 0.55); }
.pt-ui .pt-hl-padding { background: rgba(147, 196, 125, 0.55); }
.pt-ui .pt-hl-content { background: rgba(111, 168, 220, 0.5); }
.pt-ui .pt-hl-outline {
  position: fixed;
  pointer-events: none;
  border: 1.5px solid #2563eb;
  border-radius: 1px;
}
.pt-ui .pt-hl-label {
  position: fixed;
  pointer-events: none;
  background: #2563eb;
  color: #ffffff;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  font-size: 11px;
  line-height: 1.5;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 4px;
  white-space: nowrap;
  max-width: 86vw;
  overflow: hidden;
  text-overflow: ellipsis;
  z-index: 2;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
}

/* ---------- picker overlay ---------- */
.pt-ui .pt-overlay {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 2;
  pointer-events: auto;
  touch-action: none;
  background: rgba(37, 99, 235, 0.07);
  cursor: crosshair;
  display: none;
  overflow: hidden;
}
.pt-ui .pt-overlay.is-active {
  display: block;
}
.pt-ui .pt-hint {
  position: absolute;
  top: 10px;
  top: calc(env(safe-area-inset-top, 0px) + 10px);
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  background: rgba(17, 24, 39, 0.92);
  color: #ffffff;
  border-radius: 999px;
  padding: 4px 4px 4px 14px;
  font-size: 12px;
  line-height: 1.4;
  white-space: nowrap;
  pointer-events: none;
  max-width: calc(100% - 20px);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
}
.pt-ui .pt-hint-text {
  overflow: hidden;
  text-overflow: ellipsis;
}
.pt-ui .pt-hint-exit {
  flex: none;
  pointer-events: auto;
  margin-left: 8px;
  min-height: 34px;
  padding: 0 14px;
  border-radius: 999px;
  background: #2563eb;
  color: #ffffff;
  font-size: 12px;
  font-weight: 600;
}

/* ---------- floating button ---------- */
.pt-ui .pt-fab {
  position: fixed;
  left: 0;
  top: 0;
  width: 46px;
  height: 46px;
  border-radius: 50%;
  background: #2563eb;
  color: #ffffff;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.3), 0 0 0 1px rgba(255, 255, 255, 0.18) inset;
  pointer-events: auto;
  touch-action: none;
  display: none;
  align-items: center;
  justify-content: center;
  z-index: 3;
  cursor: pointer;
  opacity: 0.94;
  transition: left 0.16s ease-out, opacity 0.16s ease-out;
}
.pt-ui .pt-fab.is-visible {
  display: flex;
}
.pt-ui .pt-fab.is-collapsed {
  opacity: var(--pt-fab-collapsed-opacity, 0.55);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.22), 0 0 0 1px rgba(255, 255, 255, 0.16) inset;
}
.pt-ui .pt-fab.is-dragging {
  transition: none;
  opacity: 1;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.38);
}
.pt-ui .pt-fab svg {
  width: 24px;
  height: 24px;
  display: block;
  pointer-events: none;
}

/* ---------- bottom sheet panel ---------- */
.pt-ui .pt-panel {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 4;
  pointer-events: auto;
  background: #ffffff;
  color: #111827;
  border-radius: 16px 16px 0 0;
  box-shadow: 0 -8px 30px rgba(0, 0, 0, 0.24);
  display: none;
  flex-direction: column;
  padding-bottom: 0;
  padding-bottom: env(safe-area-inset-bottom, 0px);
  overflow: hidden;
}
.pt-ui .pt-panel.is-open {
  display: flex;
}
.pt-ui .pt-panel.is-docked-top {
  top: 0;
  bottom: auto;
  border-radius: 0 0 16px 16px;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.24);
  padding-top: 0;
  padding-top: env(safe-area-inset-top, 0px);
}
.pt-ui .pt-panel.is-docked-top .pt-panel-head {
  padding-top: 8px;
}
.pt-ui .pt-panel-scroll {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
}
.pt-ui .pt-panel-head {
  flex: none;
  padding: 0 12px 0;
}
.pt-ui .pt-resize-handle {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 26px;
  margin: 0;
  padding: 0 12px;
  touch-action: none;
  cursor: ns-resize;
  pointer-events: auto;
  order: -1;
}
.pt-ui .pt-panel.is-docked-top .pt-resize-handle {
  order: 99;
}
.pt-ui .pt-grabber {
  width: 40px;
  height: 5px;
  border-radius: 3px;
  background: #cbd5e1;
}
.pt-ui .pt-resize-handle.is-resizing .pt-grabber {
  background: #2563eb;
}
.pt-ui .pt-resize-handle.is-dismissing .pt-grabber {
  background: #ef4444;
}
.pt-ui .pt-title-row {
  display: flex;
  align-items: center;
  margin-bottom: 6px;
  min-height: 36px;
}
.pt-ui .pt-tag {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  font-weight: 700;
  font-size: 13px;
  color: #1d4ed8;
  background: #eff6ff;
  padding: 2px 7px;
  border-radius: 5px;
  max-width: 52%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 0 1 auto;
  min-width: 0;
}
.pt-ui .pt-badge {
  flex: none;
  font-size: 11px;
  line-height: 1.4;
  padding: 2px 6px;
  border-radius: 999px;
  background: #ecfdf5;
  color: #047857;
  margin-left: 6px;
  font-weight: 600;
}
.pt-ui .pt-badge--warn {
  background: #fef3c7;
  color: #92400e;
}
.pt-ui .pt-badge--shadow {
  background: #ede9fe;
  color: #6d28d9;
}
.pt-ui .pt-spacer {
  flex: 1 1 auto;
  min-width: 4px;
}
.pt-ui .pt-icon-btn {
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 8px;
  color: #4b5563;
  font-size: 17px;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
}
.pt-ui .pt-selector-row {
  display: flex;
  align-items: center;
  margin-bottom: 6px;
}
.pt-ui .pt-selector {
  flex: 1 1 auto;
  min-width: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  font-size: 12px;
  line-height: 1.5;
  background: #f3f4f6;
  color: #111827;
  padding: 6px 8px;
  border-radius: 6px;
  overflow-x: auto;
  white-space: nowrap;
  user-select: text;
  -webkit-user-select: text;
  scrollbar-width: none;
}
.pt-ui .pt-selector::-webkit-scrollbar,
.pt-ui .pt-crumbs::-webkit-scrollbar {
  display: none;
}
.pt-ui .pt-mini-btn {
  flex: none;
  height: 32px;
  padding: 0 10px;
  margin-left: 6px;
  font-size: 12px;
  font-weight: 600;
  border: 1px solid #d1d5db;
  background: #ffffff;
  color: #374151;
  border-radius: 6px;
  white-space: nowrap;
}
.pt-ui .pt-crumbs-row {
  display: flex;
  align-items: center;
  margin-bottom: 6px;
}
.pt-ui .pt-crumbs {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  overflow-x: auto;
  white-space: nowrap;
  padding: 0;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
  cursor: grab;
}
.pt-ui .pt-crumbs.is-panning {
  cursor: grabbing;
}
.pt-ui .pt-nav-btn {
  flex: none;
  height: 30px;
  padding: 0 9px;
  margin-left: 6px;
  border: 1px solid #d1d5db;
  border-radius: 7px;
  background: #ffffff;
  color: #1d4ed8;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.2;
  pointer-events: auto;
  white-space: nowrap;
}
.pt-ui .pt-nav-btn.is-active {
  background: #dbeafe;
  border-color: #93c5fd;
  color: #1e40af;
}
.pt-ui .pt-nav-btn:disabled {
  opacity: 0.38;
  color: #6b7280;
  cursor: default;
}
.pt-ui .pt-crumb {
  flex: none;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  font-size: 12px;
  line-height: 1.4;
  padding: 4px 6px;
  border-radius: 6px;
  color: #2563eb;
  background: transparent;
}
.pt-ui .pt-crumb.is-current {
  background: #dbeafe;
  color: #1e40af;
  font-weight: 700;
}
.pt-ui .pt-crumb-sep {
  flex: none;
  color: #9ca3af;
  font-size: 12px;
  padding: 0 1px;
}
.pt-ui .pt-tabs {
  flex: none;
  display: flex;
  align-items: center;
  padding: 0 12px;
  border-top: 1px solid #f3f4f6;
  border-bottom: 1px solid #e5e7eb;
  background: #ffffff;
}
.pt-ui .pt-tab {
  height: 38px;
  padding: 0 14px;
  color: #6b7280;
  font-size: 13px;
  font-weight: 600;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
  pointer-events: auto;
}
.pt-ui .pt-tab.is-active {
  color: #2563eb;
  border-bottom-color: #2563eb;
}
.pt-ui .pt-tab-settings {
  margin-left: auto;
  padding: 0 8px;
  font-weight: 500;
}
.pt-ui .pt-preview {
  flex: 1 1 auto;
  min-height: 56px;
  overflow: auto;
  padding: 10px 12px;
  background: #fafafa;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  touch-action: pan-y;
}
.pt-ui .pt-pre {
  display: none;
  margin: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  font-size: 12px;
  line-height: 1.55;
  color: #111827;
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
  user-select: text;
  -webkit-user-select: text;
}
.pt-ui .pt-preview.is-text .pt-pre,
.pt-ui .pt-preview.is-json .pt-pre {
  display: block;
}
.pt-ui .pt-quick {
  display: none;
}
.pt-ui .pt-preview.is-quick .pt-quick {
  display: block;
}
.pt-ui .pt-quick-item {
  display: flex;
  align-items: center;
  width: 100%;
  min-height: 40px;
  padding: 5px 8px;
  margin: 0 0 6px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: #ffffff;
  text-align: left;
  pointer-events: auto;
}
.pt-ui .pt-quick-item:last-child {
  margin-bottom: 0;
}
.pt-ui .pt-quick-key {
  flex: none;
  min-width: 62px;
  max-width: 98px;
  padding: 2px 6px;
  margin-right: 8px;
  border-radius: 5px;
  background: #eff6ff;
  color: #1d4ed8;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.5;
  text-align: center;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pt-ui .pt-quick-val {
  flex: 1 1 auto;
  min-width: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  font-size: 12px;
  line-height: 1.5;
  color: #111827;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pt-ui .pt-quick-note {
  flex: none;
  margin-left: 8px;
  padding: 1px 6px;
  border-radius: 999px;
  background: #fef3c7;
  color: #92400e;
  font-size: 11px;
  line-height: 1.5;
  white-space: nowrap;
}
.pt-ui .pt-quick-copy {
  flex: none;
  margin-left: 8px;
  font-size: 11px;
  line-height: 1.4;
  color: #6b7280;
}
.pt-ui .pt-tree {
  display: none;
}
.pt-ui .pt-preview.is-tree .pt-quick,
.pt-ui .pt-preview.is-tree .pt-pre {
  display: none;
}
.pt-ui .pt-preview.is-tree .pt-tree {
  display: block;
}
.pt-ui .pt-tree-head {
  display: flex;
  align-items: center;
  margin-bottom: 6px;
  padding: 2px 0;
}
.pt-ui .pt-tree-title {
  font-size: 12px;
  color: #6b7280;
}
.pt-ui .pt-tree-close {
  margin-left: auto;
  height: 30px;
}
.pt-ui .pt-tree-row {
  display: flex;
  align-items: center;
  width: 100%;
  min-height: 34px;
  padding: 3px 8px;
  margin: 0 0 2px;
  border-radius: 6px;
  background: transparent;
  text-align: left;
  pointer-events: auto;
}
.pt-ui .pt-tree-row:active {
  background: #eff6ff;
}
.pt-ui .pt-tree-indent {
  flex: none;
  height: 1px;
}
.pt-ui .pt-tree-label {
  flex: 1 1 auto;
  min-width: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  font-size: 12px;
  line-height: 1.5;
  color: #111827;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pt-ui .pt-tree-note {
  margin-top: 6px;
  font-size: 11px;
  line-height: 1.5;
  color: #92400e;
  background: #fef3c7;
  border-radius: 6px;
  padding: 6px 8px;
}
.pt-ui .pt-actions {
  flex: none;
  display: flex;
  align-items: center;
  padding: 10px 12px;
  border-top: 1px solid #e5e7eb;
  background: #ffffff;
}
.pt-ui .pt-btn {
  flex: 1 1 auto;
  min-width: 0;
  height: 40px;
  padding: 0 12px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
  border: 1px solid #d1d5db;
  background: #ffffff;
  color: #374151;
  pointer-events: auto;
  white-space: nowrap;
}
.pt-ui .pt-btn--primary {
  background: #2563eb;
  border-color: #2563eb;
  color: #ffffff;
  flex: 1.6 1 0;
  padding: 0 12px;
}
.pt-ui .pt-btn--spaced {
  margin-left: 8px;
  flex: 0 0 auto;
  padding: 0 14px;
}
.pt-ui .pt-btn:disabled {
  opacity: 0.38;
  cursor: default;
}
.pt-ui .pt-children-bar {
  flex: none;
  display: none;
  align-items: center;
  padding: 8px 12px;
  border-top: 1px solid #e5e7eb;
  background: #f8fafc;
  overflow-x: auto;
  white-space: nowrap;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  cursor: grab;
}
.pt-ui .pt-children-bar.is-panning {
  cursor: grabbing;
}
.pt-ui .pt-children-bar::-webkit-scrollbar {
  display: none;
}
.pt-ui .pt-children-bar.is-open {
  display: flex;
}
.pt-ui .pt-panel.is-settings .pt-children-bar {
  display: none;
}
.pt-ui .pt-children-label {
  flex: none;
  font-size: 12px;
  color: #6b7280;
  margin-right: 6px;
}
.pt-ui .pt-child-chip {
  flex: none;
  height: 34px;
  padding: 0 10px;
  margin-right: 6px;
  border: 1px solid #d1d5db;
  border-radius: 8px;
  background: #ffffff;
  color: #1d4ed8;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  font-size: 12px;
  font-weight: 600;
  pointer-events: auto;
  white-space: nowrap;
}
.pt-ui .pt-notice {
  flex: none;
  margin: 0 12px 6px;
  padding: 6px 8px;
  border-radius: 6px;
  background: #fef3c7;
  color: #92400e;
  font-size: 12px;
  display: none;
}
.pt-ui .pt-notice.is-visible {
  display: block;
}

/* ---------- settings ---------- */
.pt-ui .pt-settings {
  display: none;
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 2px 12px 12px;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
}
.pt-ui .pt-panel.is-settings .pt-settings {
  display: block;
}
.pt-ui .pt-panel.is-settings .pt-preview,
.pt-ui .pt-panel.is-settings .pt-actions {
  display: none;
}
.pt-ui .pt-set-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 0;
  border-bottom: 1px solid #f3f4f6;
  font-size: 13px;
}
.pt-ui .pt-set-label {
  flex: 1 1 auto;
  min-width: 0;
  padding-right: 12px;
}
.pt-ui .pt-set-title {
  color: #111827;
  font-weight: 600;
}
.pt-ui .pt-set-desc {
  font-size: 11px;
  line-height: 1.4;
  color: #6b7280;
  margin-top: 2px;
  white-space: normal;
}
.pt-ui .pt-seg {
  flex: none;
  display: flex;
  border: 1px solid #d1d5db;
  border-radius: 8px;
  overflow: hidden;
}
.pt-ui .pt-seg button {
  height: 32px;
  padding: 0 12px;
  font-size: 12px;
  font-weight: 600;
  color: #4b5563;
  background: #ffffff;
  pointer-events: auto;
}
.pt-ui .pt-seg button.is-active {
  background: #2563eb;
  color: #ffffff;
}
.pt-ui .pt-switch {
  flex: none;
  position: relative;
  width: 42px;
  height: 24px;
  border-radius: 999px;
  background: #d1d5db;
  pointer-events: auto;
  transition: background 0.15s;
}
.pt-ui .pt-switch::after {
  content: "";
  position: absolute;
  top: 3px;
  left: 3px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  transition: transform 0.15s;
}
.pt-ui .pt-switch.is-on {
  background: #2563eb;
}
.pt-ui .pt-switch.is-on::after {
  transform: translateX(18px);
}
.pt-ui .pt-set-action-btn {
  flex: none;
  height: 34px;
  padding: 0 12px;
  border: 1px solid #d1d5db;
  border-radius: 8px;
  background: #ffffff;
  color: #374151;
  font-size: 12px;
  font-weight: 600;
  pointer-events: auto;
  white-space: nowrap;
}
.pt-ui .pt-set-action-btn--danger {
  color: #b91c1c;
  border-color: #fecaca;
  background: #fef2f2;
}
.pt-ui .pt-set-range {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  width: 140px;
}
.pt-ui .pt-range {
  flex: 1 1 auto;
  min-width: 0;
  height: 28px;
  margin: 0;
  accent-color: #2563eb;
  pointer-events: auto;
  touch-action: pan-y;
  cursor: pointer;
}
.pt-ui .pt-set-range-val {
  flex: none;
  min-width: 42px;
  text-align: right;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: #374151;
  pointer-events: none;
}

/* ---------- toast ---------- */
.pt-ui .pt-toast {
  position: fixed;
  top: 18px;
  top: calc(env(safe-area-inset-top, 0px) + 18px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 8;
  max-width: 86vw;
  padding: 8px 16px;
  border-radius: 999px;
  background: rgba(17, 24, 39, 0.94);
  color: #ffffff;
  font-size: 13px;
  line-height: 1.4;
  text-align: center;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.18s;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
}
.pt-ui .pt-toast.is-visible {
  opacity: 1;
}

/* ---------- clipboard fallback ---------- */
.pt-ui .pt-fallback {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 7;
  display: none;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.55);
  pointer-events: auto;
}
.pt-ui .pt-fallback.is-open {
  display: flex;
}
.pt-ui .pt-fallback-box {
  width: 100%;
  max-width: 560px;
  max-height: 84vh;
  display: flex;
  flex-direction: column;
  background: #ffffff;
  border-radius: 14px;
  padding: 12px;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);
}
.pt-ui .pt-fallback-title {
  font-size: 13px;
  color: #374151;
  margin-bottom: 8px;
  line-height: 1.45;
}
.pt-ui .pt-fallback-ta {
  width: 100%;
  height: 40vh;
  min-height: 120px;
  margin: 0;
  padding: 8px;
  border: 1px solid #d1d5db;
  border-radius: 8px;
  background: #f9fafb;
  color: #111827;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  font-size: 12px;
  line-height: 1.5;
  resize: none;
  user-select: text;
  -webkit-user-select: text;
  -webkit-user-modify: read-write-plaintext-only;
}
.pt-ui .pt-fallback-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 10px;
}
`;
