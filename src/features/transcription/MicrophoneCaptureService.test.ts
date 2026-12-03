import { afterEach, describe, expect, it, vi } from "vitest";
import { MicrophoneCaptureService } from "./MicrophoneCaptureService";

describe("MicrophoneCaptureService", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("traduz permission denied sem expor erro do navegador", async () => {
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: vi.fn().mockRejectedValue(new DOMException("denied", "NotAllowedError")) } });
    const service = new MicrophoneCaptureService("session", () => "token");
    await expect(service.start()).rejects.toThrow("Permissão do microfone negada");
  });

  it("stop é idempotente antes da captura", async () => {
    const state = vi.fn(); const service = new MicrophoneCaptureService("session", () => "token", { onConnectionState: state });
    await service.stop(); await service.stop();
    expect(state).toHaveBeenLastCalledWith("closed");
  });
});

/** Grafo de áudio e canal falsos: só registram como a captura foi montada. */
class FakeNode {
  connect = vi.fn();
  disconnect = vi.fn();
}
class FakeTrack {
  onended: (() => void) | null = null;
  stop = vi.fn();
  private readonly listeners: (() => void)[] = [];
  constructor(readonly kind: "audio" | "video") {}
  addEventListener(_type: string, listener: () => void) { this.listeners.push(listener); }
  end() { this.listeners.forEach((listener) => listener()); }
}
class FakeMediaStream {
  constructor(private readonly tracks: FakeTrack[]) {}
  getTracks() { return this.tracks; }
  getAudioTracks() { return this.tracks.filter((track) => track.kind === "audio"); }
}

function stubAudioGraph() {
  const graph = { worklets: [] as FakeWorklet[], mergers: [] as FakeNode[], sockets: [] as FakeSocket[] };
  class FakeWorklet extends FakeNode {
    port: { onmessage: ((event: { data: ArrayBuffer }) => void) | null } = { onmessage: null };
    constructor(_context: unknown, _name: string, readonly options: unknown) { super(); graph.worklets.push(this); }
  }
  class FakeAudioContext {
    sampleRate = 48_000;
    state = "running";
    audioWorklet = { addModule: vi.fn(() => Promise.resolve()) };
    createMediaStreamSource = vi.fn(() => new FakeNode());
    createGain = vi.fn(() => Object.assign(new FakeNode(), { channelCount: 2, channelCountMode: "max", channelInterpretation: "speakers" }));
    createAnalyser = vi.fn(() => Object.assign(new FakeNode(), { getFloatTimeDomainData: vi.fn() }));
    createChannelMerger = vi.fn(() => { const merger = new FakeNode(); graph.mergers.push(merger); return merger; });
    close = vi.fn(() => Promise.resolve());
  }
  class FakeSocket {
    static OPEN = 1;
    readyState = 1;
    binaryType = "";
    sent: unknown[] = [];
    close = vi.fn();
    onopen: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onclose: (() => void) | null = null;
    constructor(readonly url: URL) { graph.sockets.push(this); queueMicrotask(() => this.onopen?.()); }
    send(data: unknown) { this.sent.push(data); }
  }
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("AudioWorkletNode", FakeWorklet);
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("MediaStream", FakeMediaStream);
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: vi.fn(() => Promise.resolve(new FakeMediaStream([new FakeTrack("audio")]))) } });
  return graph;
}

function audioConfig(socket: { sent: unknown[] }) {
  return JSON.parse(String(socket.sent[0])) as Record<string, unknown>;
}

describe("MicrophoneCaptureService na teleconsulta", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("grava em estéreo, microfone no canal 0 e chamada no canal 1, e avisa a API", async () => {
    const graph = stubAudioGraph();
    const video = new FakeTrack("video");
    const audio = new FakeTrack("audio");
    const service = new MicrophoneCaptureService("session", () => "token", {}, {
      call: new FakeMediaStream([video, audio]) as unknown as MediaStream,
    });

    await service.start();

    expect(audioConfig(graph.sockets[0])).toEqual({ type: "audio.config", encoding: "linear16", sampleRate: 48_000, channels: 2 });
    expect(graph.worklets[0].options).toMatchObject({ channelCount: 2, processorOptions: { channels: 2 } });
    expect(graph.mergers).toHaveLength(1);
    expect(graph.mergers[0].connect).toHaveBeenCalledWith(graph.worklets[0]);

    await service.stop();
    expect(video.stop).toHaveBeenCalled();
    expect(audio.stop).toHaveBeenCalled();
  });

  it("avisa uma vez quando a chamada para e mantém o microfone gravando", async () => {
    const graph = stubAudioGraph();
    const onCallLost = vi.fn();
    const video = new FakeTrack("video");
    const audio = new FakeTrack("audio");
    const service = new MicrophoneCaptureService("session", () => "token", { onCallLost }, {
      call: new FakeMediaStream([video, audio]) as unknown as MediaStream,
    });
    await service.start();

    video.end();
    audio.end();

    expect(onCallLost).toHaveBeenCalledTimes(1);
    expect(graph.sockets[0].close).not.toHaveBeenCalled();
    await service.stop();
  });

  it("sem chamada continua mono e não aceita chamada depois", async () => {
    const graph = stubAudioGraph();
    const service = new MicrophoneCaptureService("session", () => "token");
    await service.start();

    expect(audioConfig(graph.sockets[0])).toMatchObject({ channels: 1 });
    expect(graph.mergers).toHaveLength(0);
    const late = new FakeTrack("audio");
    expect(() => service.attachCall(new FakeMediaStream([late]) as unknown as MediaStream)).toThrow();
    expect(late.stop).toHaveBeenCalled();
    await service.stop();
  });
});

describe("MicrophoneCaptureService ao retomar uma gravação", () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  function frameHeader(frame: unknown) {
    const view = new DataView(frame as ArrayBuffer);
    return { sequence: Number(view.getBigInt64(0, true)), offsetMs: Number(view.getBigInt64(8, true)) };
  }

  it("continua a sequência e o ponto do áudio e pede a troca de stream só na primeira conexão", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const graph = stubAudioGraph();
    const service = new MicrophoneCaptureService("session", () => "token", {}, {
      resumeFrom: { sequence: 120, offsetMs: 12_000 },
    });
    await service.start();

    expect(audioConfig(graph.sockets[0])).toMatchObject({ channels: 1, resume: true });
    graph.worklets[0].port.onmessage?.({ data: new ArrayBuffer(8) });
    const first = frameHeader(graph.sockets[0].sent[1]);
    expect(first.sequence).toBe(121);
    expect(first.offsetMs).toBeGreaterThanOrEqual(12_000);

    // Queda de rede: a reconexão reenvia o que não foi confirmado, no mesmo stream.
    graph.sockets[0].onclose?.();
    await vi.advanceTimersByTimeAsync(1_500);
    expect(graph.sockets).toHaveLength(2);
    expect(audioConfig(graph.sockets[1])).not.toHaveProperty("resume");
    expect(frameHeader(graph.sockets[1].sent[1]).sequence).toBe(121);
    await service.stop();
  });

  it("uma gravação nova começa do zero e não pede troca de stream", async () => {
    const graph = stubAudioGraph();
    const service = new MicrophoneCaptureService("session", () => "token");
    await service.start();

    expect(audioConfig(graph.sockets[0])).not.toHaveProperty("resume");
    graph.worklets[0].port.onmessage?.({ data: new ArrayBuffer(8) });
    expect(frameHeader(graph.sockets[0].sent[1]).sequence).toBe(1);
    await service.stop();
  });
});
