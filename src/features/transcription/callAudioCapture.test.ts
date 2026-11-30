import { afterEach, describe, expect, it, vi } from "vitest";
import { pickCallAudio } from "./callAudioCapture";

function fakeTrack(kind: "audio" | "video", settings: MediaTrackSettings = {}) {
  return { kind, stop: vi.fn(), getSettings: () => settings };
}
function fakeStream(tracks: ReturnType<typeof fakeTrack>[]) {
  return {
    getTracks: () => tracks,
    getAudioTracks: () => tracks.filter((track) => track.kind === "audio"),
    getVideoTracks: () => tracks.filter((track) => track.kind === "video"),
  };
}
function stubDisplayMedia(getDisplayMedia: ReturnType<typeof vi.fn>) {
  vi.stubGlobal("navigator", { mediaDevices: { getDisplayMedia } });
}

describe("pickCallAudio", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("abre o seletor nas abas, com o áudio da chamada sem tratamento, e devolve a chamada", async () => {
    const stream = fakeStream([fakeTrack("video", { displaySurface: "browser" }), fakeTrack("audio")]);
    const getDisplayMedia = vi.fn().mockResolvedValue(stream);
    stubDisplayMedia(getDisplayMedia);

    const result = await pickCallAudio();

    expect(result).toEqual({ ok: true, stream, surface: "browser" });
    const options = getDisplayMedia.mock.calls[0][0] as Record<string, unknown>;
    expect(options.video).toEqual({ displaySurface: "browser" });
    expect(options.audio).toEqual({ echoCancellation: false, noiseSuppression: false, autoGainControl: false });
    expect(options.selfBrowserSurface).toBe("exclude");
    expect(options.systemAudio).toBe("include");
  });

  it("mantém o ClinicFlow à frente quando o navegador permite escolher o foco", async () => {
    const setFocusBehavior = vi.fn();
    vi.stubGlobal("CaptureController", class { setFocusBehavior = setFocusBehavior; });
    const getDisplayMedia = vi.fn().mockResolvedValue(
      fakeStream([fakeTrack("video", { displaySurface: "window" }), fakeTrack("audio")]));
    stubDisplayMedia(getDisplayMedia);

    const result = await pickCallAudio();

    expect(result).toMatchObject({ ok: true, surface: "window" });
    expect((getDisplayMedia.mock.calls[0][0] as { controller?: unknown }).controller).toBeDefined();
    expect(setFocusBehavior).toHaveBeenCalledWith("no-focus-change");
  });

  it("compartilhamento sem áudio encerra a captura e diz o que foi compartilhado", async () => {
    const video = fakeTrack("video", { displaySurface: "browser" });
    stubDisplayMedia(vi.fn().mockResolvedValue(fakeStream([video])));

    expect(await pickCallAudio()).toEqual({ ok: false, reason: "noAudio", surface: "browser" });
    expect(video.stop).toHaveBeenCalled();
  });

  it("seletor fechado é cancelamento, não erro", async () => {
    stubDisplayMedia(vi.fn().mockRejectedValue(new DOMException("closed", "NotAllowedError")));

    expect(await pickCallAudio()).toEqual({ ok: false, reason: "cancelled" });
  });

  it("navegador sem captura de tela não abre nada", async () => {
    vi.stubGlobal("navigator", { mediaDevices: {} });

    expect(await pickCallAudio()).toEqual({ ok: false, reason: "unsupported" });
  });
});
