export type TabSide = "right" | "left";

export interface ExtensionSettings {
  hideActionBar: boolean;
  hideSocialContext: boolean;
  hideAuthorTools: boolean;
  hideSocialCounts: boolean;
  hideHeaderControls: boolean;
  expandSeeMore: boolean;
  roundedCorners: boolean;
  tabSide: TabSide;
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  hideActionBar: true,
  hideSocialContext: true,
  hideAuthorTools: true,
  hideSocialCounts: false,
  hideHeaderControls: true,
  expandSeeMore: false,
  roundedCorners: true,
  tabSide: "right",
};

export interface SliceSpec {
  srcX: number;
  srcY: number;
  srcWidth: number;
  srcHeight: number;
  destY: number;
  viewportWidth: number;
  viewportHeight: number;
}

export interface CaptureSliceRequest {
  type: "CAPTURE_SLICE";
  captureId: string;
  slice: SliceSpec;
}

export interface FinalizeCaptureRequest {
  type: "FINALIZE_CAPTURE";
  captureId: string;
  totalWidth: number;
  totalHeight: number;
  dpr: number;
  borderRadius: number;
  filename: string;
}

export interface AbortCaptureRequest {
  type: "ABORT_CAPTURE";
  captureId: string;
}

export type RuntimeMessage = CaptureSliceRequest | FinalizeCaptureRequest | AbortCaptureRequest;

export interface OkResponse {
  ok: true;
  downloadId?: number;
  filename?: string;
}

export interface ErrorResponse {
  ok: false;
  error: string;
}

export type RuntimeResponse = OkResponse | ErrorResponse;
