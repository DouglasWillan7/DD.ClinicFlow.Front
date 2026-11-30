/**
 * Captura do áudio da videochamada na teleconsulta. O navegador só entrega o áudio de outra aba ou
 * janela pelo seletor de compartilhamento: não existe permissão salva que o dispense, e ele só abre
 * a partir de um clique. Por isso `pickCallAudio` deve ser a primeira coisa que o clique em Gravar
 * aguarda.
 */
export type CallSurface = "browser" | "window" | "monitor";

export type CallAudioPick =
  | { ok: true; stream: MediaStream; surface: CallSurface | null }
  | { ok: false; reason: "cancelled" | "unsupported" }
  | { ok: false; reason: "noAudio"; surface: CallSurface | null };

/** Opções do seletor que o lib.dom do TypeScript ainda não declara. */
interface CallDisplayMediaOptions extends DisplayMediaStreamOptions {
  selfBrowserSurface?: "include" | "exclude";
  surfaceSwitching?: "include" | "exclude";
  systemAudio?: "include" | "exclude";
  windowAudio?: "exclude" | "system" | "window";
  monitorTypeSurfaces?: "include" | "exclude";
  controller?: CaptureControllerLike;
}
interface CaptureControllerLike {
  setFocusBehavior(behavior: "focus-captured-surface" | "no-focus-change"): void;
}

export function supportsCallAudio() {
  return typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getDisplayMedia === "function";
}

export async function pickCallAudio(): Promise<CallAudioPick> {
  if (!supportsCallAudio()) return { ok: false, reason: "unsupported" };
  const Controller = (globalThis as unknown as { CaptureController?: new () => CaptureControllerLike }).CaptureController;
  const controller = Controller ? new Controller() : undefined;
  const options: CallDisplayMediaOptions = {
    // O seletor abre na lista de abas, onde fica o Meet e os outros sites de vídeo.
    video: { displaySurface: "browser" },
    // O áudio da chamada vai cru: cancelamento de eco e ganho automático são do microfone.
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    selfBrowserSurface: "exclude",
    surfaceSwitching: "include",
    systemAudio: "include",
    windowAudio: "window",
    monitorTypeSurfaces: "include",
    ...(controller ? { controller } : {}),
  };
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia(options);
  } catch (cause) {
    if (cause instanceof DOMException && (cause.name === "NotAllowedError" || cause.name === "AbortError"))
      return { ok: false, reason: "cancelled" };
    if (cause instanceof TypeError) return { ok: false, reason: "unsupported" };
    throw cause;
  }
  try {
    // Mantém o ClinicFlow à frente: o médico vê que a gravação começou e volta à chamada quando quiser.
    controller?.setFocusBehavior("no-focus-change");
  } catch {
    // Tela inteira, ou chamado tarde demais: o navegador decide o foco.
  }
  const surface = surfaceOf(stream);
  if (stream.getAudioTracks().length === 0) {
    stream.getTracks().forEach((track) => track.stop());
    return { ok: false, reason: "noAudio", surface };
  }
  return { ok: true, stream, surface };
}

function surfaceOf(stream: MediaStream): CallSurface | null {
  const surface = stream.getVideoTracks()[0]?.getSettings().displaySurface;
  return surface === "browser" || surface === "window" || surface === "monitor" ? surface : null;
}

export const callSurfaceLabels: Record<CallSurface, string> = {
  browser: "aba",
  window: "janela",
  monitor: "tela inteira",
};
