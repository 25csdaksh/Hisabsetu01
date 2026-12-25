export type BackButtonAction = 'close_modal' | 'close_overlay' | 'navigate_back' | 'exit_app';

export interface BackButtonContext {
  hasActiveModal: boolean;
  hasActiveOverlay: boolean;
  pathname: string;
  canGoBack: boolean;
}

const ROOT_PATHS = new Set(['/', '/login']);

/**
 * Pure priority resolver for Android hardware back button:
 * 1. Close active modal
 * 2. Close drawer / overlay
 * 3. Navigate to previous route
 * 4. Exit app only from root screen
 */
export function resolveBackButtonAction(ctx: BackButtonContext): BackButtonAction {
  if (ctx.hasActiveModal) return 'close_modal';
  if (ctx.hasActiveOverlay) return 'close_overlay';
  if (!ROOT_PATHS.has(ctx.pathname) && ctx.canGoBack) return 'navigate_back';
  return 'exit_app';
}

type CloseHandler = () => void;

const modalCloseHandlers = new Set<CloseHandler>();
const overlayCloseHandlers = new Set<CloseHandler>();

export function registerModalBackHandler(handler: CloseHandler): () => void {
  modalCloseHandlers.add(handler);
  return () => {
    modalCloseHandlers.delete(handler);
  };
}

export function registerOverlayBackHandler(handler: CloseHandler): () => void {
  overlayCloseHandlers.add(handler);
  return () => {
    overlayCloseHandlers.delete(handler);
  };
}

export function getLatestModalHandler(): CloseHandler | null {
  const arr = Array.from(modalCloseHandlers);
  return arr.length > 0 ? arr[arr.length - 1] : null;
}

export function getLatestOverlayHandler(): CloseHandler | null {
  const arr = Array.from(overlayCloseHandlers);
  return arr.length > 0 ? arr[arr.length - 1] : null;
}
