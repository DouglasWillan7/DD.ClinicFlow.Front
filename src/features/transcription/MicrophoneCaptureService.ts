import { getApiUrl } from "../../api/client";
import { CallLeakDetector, levelDb } from "./callAudioLeak";

export type CaptureConnectionState = "connecting" | "connected" | "degraded" | "closed";
export interface MicrophoneCaptureCallbacks {
  onConnectionState?(state: CaptureConnectionState): void;
  onDeviceLost?(): void;
  onError?(error: Error): void;
  /** Teleconsulta: o compartilhamento da chamada terminou (barra do navegador, aba fechada). */
  onCallLost?(): void;
  /** Teleconsulta: o microfone está captando o som da chamada (alto-falante sem fone). */
  onCallLeak?(): void;
}
export interface MicrophoneCaptureOptions {
  /**
   * Áudio da videochamada. Com ele a captura é estéreo durante toda a sessão: microfone do médico
   * no canal 0 e chamada no canal 1, e a API atribui os papéis pelo canal. Se a chamada cair, o
   * canal 1 segue em silêncio até `attachCall`.
   */
  call?: MediaStream | null;
  /**
   * Continua uma gravação cuja captura anterior se perdeu (o médico saiu da tela do atendimento ou
   * recarregou a página): a sequência e o ponto do áudio seguem de onde a API diz que pararam.
   */
  resumeFrom?: { sequence: number; offsetMs: number };
}

interface BufferedFrame { sequence: number; bytes: ArrayBuffer }

const leakSampleMs = 100;

export class MicrophoneCaptureService {
  private stream: MediaStream | null = null;
  private context: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private worklet: AudioWorkletNode | null = null;
  private merger: ChannelMergerNode | null = null;
  private micInput: GainNode | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private callStream: MediaStream | null;
  private callSource: MediaStreamAudioSourceNode | null = null;
  private callInput: GainNode | null = null;
  private callAnalyser: AnalyserNode | null = null;
  private leakTimer: number | null = null;
  private readonly leak = new CallLeakDetector();
  private readonly channels: 1 | 2;
  private socket: WebSocket | null = null;
  private sequence: number;
  private readonly baseOffsetMs: number;
  // Só a primeira conexão pede a troca de stream; uma reconexão de rede segue no mesmo.
  private resumePending: boolean;
  private startedAt = 0;
  private pausedAt = 0;
  private pausedDuration = 0;
  private unacknowledged: BufferedFrame[] = [];
  private reconnectTimer: number | null = null;
  private stopping = false;
  private terminalError = false;
  private readonly maxBufferedFrames = 100;

  constructor(
    private readonly sessionId: string,
    private readonly accessToken: () => string,
    private readonly callbacks: MicrophoneCaptureCallbacks = {},
    options: MicrophoneCaptureOptions = {},
  ) {
    this.callStream = options.call ?? null;
    this.channels = this.callStream ? 2 : 1;
    this.sequence = options.resumeFrom?.sequence ?? 0;
    this.baseOffsetMs = options.resumeFrom?.offsetMs ?? 0;
    this.resumePending = Boolean(options.resumeFrom);
  }

  async start() {
    this.stopping = false;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: {
        echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1,
      } });
    } catch (cause) {
      throw new Error(cause instanceof DOMException && cause.name === "NotAllowedError"
        ? "Permissão do microfone negada. Libere o acesso para iniciar a gravação."
        : "Nenhum microfone disponível para a gravação.", { cause });
    }
    this.context = new AudioContext();
    await this.context.audioWorklet.addModule("/transcription-audio-worklet.js");
    this.source = this.context.createMediaStreamSource(this.stream);
    this.worklet = this.channels === 2
      ? new AudioWorkletNode(this.context, "clinicflow-pcm16", {
        channelCount: 2, channelCountMode: "explicit", channelInterpretation: "discrete",
        processorOptions: { chunkMilliseconds: 100, channels: 2 },
      })
      : new AudioWorkletNode(this.context, "clinicflow-pcm16", { processorOptions: { chunkMilliseconds: 100 } });
    this.worklet.port.onmessage = (event: MessageEvent<ArrayBuffer>) => this.sendAudio(event.data);
    if (this.channels === 2) {
      this.merger = this.context.createChannelMerger(2);
      this.micInput = this.monoInput();
      this.micAnalyser = this.context.createAnalyser();
      this.source.connect(this.micInput);
      this.micInput.connect(this.merger, 0, 0);
      this.micInput.connect(this.micAnalyser);
      this.merger.connect(this.worklet);
      if (this.callStream) this.connectCall(this.callStream);
      this.leakTimer = window.setInterval(() => this.sampleLeak(), leakSampleMs);
    } else {
      this.source.connect(this.worklet);
    }
    this.stream.getAudioTracks().forEach((track) => { track.onended = () => this.callbacks.onDeviceLost?.(); });
    this.startedAt = performance.now();
    await this.connect();
  }

  /** Reconecta a chamada numa captura estéreo, depois de `onCallLost`. */
  attachCall(stream: MediaStream) {
    if (this.channels !== 2 || !this.context || !this.merger) {
      stream.getTracks().forEach((track) => track.stop());
      throw new Error("Esta gravação não captura o áudio da chamada.");
    }
    this.detachCall();
    this.callStream = stream;
    this.connectCall(stream);
  }

  async pause() { if (this.context?.state === "running") { await this.context.suspend(); this.pausedAt = performance.now(); } }
  async resume() { if (this.context?.state === "suspended") { this.pausedDuration += performance.now() - this.pausedAt; await this.context.resume(); } }

  private monoInput() {
    const gain = this.context!.createGain();
    gain.channelCount = 1;
    gain.channelCountMode = "explicit";
    gain.channelInterpretation = "speakers";
    return gain;
  }

  private connectCall(stream: MediaStream) {
    this.callSource = this.context!.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
    this.callInput = this.monoInput();
    this.callAnalyser = this.context!.createAnalyser();
    this.callSource.connect(this.callInput);
    this.callInput.connect(this.merger!, 0, 1);
    this.callInput.connect(this.callAnalyser);
    const onEnded = () => {
      if (this.stopping || this.callStream !== stream) return;
      this.detachCall();
      this.callbacks.onCallLost?.();
    };
    // O vídeo e o áudio terminam juntos quando o médico para o compartilhamento.
    stream.getTracks().forEach((track) => track.addEventListener("ended", onEnded));
  }

  private detachCall() {
    this.callSource?.disconnect();
    this.callInput?.disconnect();
    this.callStream?.getTracks().forEach((track) => track.stop());
    this.callSource = null; this.callInput = null; this.callAnalyser = null; this.callStream = null;
  }

  private readonly micSamples = new Float32Array(2048);
  private readonly callSamples = new Float32Array(2048);
  private sampleLeak() {
    if (!this.micAnalyser || !this.callAnalyser || this.context?.state !== "running") return;
    this.micAnalyser.getFloatTimeDomainData(this.micSamples);
    this.callAnalyser.getFloatTimeDomainData(this.callSamples);
    if (this.leak.push(levelDb(this.micSamples), levelDb(this.callSamples))) this.callbacks.onCallLeak?.();
  }

  private async connect() {
    this.callbacks.onConnectionState?.("connecting");
    const url = new URL(getApiUrl(`/transcription-sessions/${this.sessionId}/audio`));
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.searchParams.set("access_token", this.accessToken());
    const socket = new WebSocket(url);
    socket.binaryType = "arraybuffer";
    this.socket = socket;
    await new Promise<void>((resolve, reject) => {
      socket.onopen = () => {
        socket.send(JSON.stringify({
          type: "audio.config", encoding: "linear16", sampleRate: this.context!.sampleRate, channels: this.channels,
          ...(this.resumePending ? { resume: true } : {}),
        }));
        this.resumePending = false;
        for (const frame of this.unacknowledged) socket.send(frame.bytes);
        this.callbacks.onConnectionState?.("connected"); resolve();
      };
      socket.onerror = () => reject(new Error("Não foi possível abrir o canal de áudio."));
      socket.onmessage = (event) => this.receiveAck(event.data);
      socket.onclose = () => { if (!this.stopping && !this.terminalError) this.scheduleReconnect(); };
    });
  }

  private sendAudio(payload: ArrayBuffer) {
    const sequence = ++this.sequence;
    const frame = new ArrayBuffer(16 + payload.byteLength);
    const view = new DataView(frame);
    view.setBigInt64(0, BigInt(sequence), true);
    view.setBigInt64(8, BigInt(this.baseOffsetMs + Math.max(0, Math.round(performance.now() - this.startedAt - this.pausedDuration))), true);
    new Uint8Array(frame, 16).set(new Uint8Array(payload));
    this.unacknowledged.push({ sequence, bytes: frame });
    if (this.unacknowledged.length > this.maxBufferedFrames) {
      this.unacknowledged.shift(); this.callbacks.onConnectionState?.("degraded");
    }
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(frame);
  }

  private receiveAck(raw: unknown) {
    if (typeof raw !== "string") return;
    try {
      const message = JSON.parse(raw) as { type?: string; sequence?: number; message?: string };
      if (message.type === "audio.error") {
        this.terminalError = true;
        this.callbacks.onConnectionState?.("degraded");
        this.callbacks.onError?.(new Error(message.message ?? "O provider de transcrição não está configurado."));
        return;
      }
      if (message.type === "audio.ack" && typeof message.sequence === "number")
        this.unacknowledged = this.unacknowledged.filter((frame) => frame.sequence > message.sequence!);
    } catch { /* eventos desconhecidos não afetam o áudio */ }
  }

  private scheduleReconnect() {
    this.callbacks.onConnectionState?.("degraded");
    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect().catch((error: Error) => { this.callbacks.onError?.(error); this.scheduleReconnect(); });
    }, 1_500);
  }

  async stop() {
    this.stopping = true;
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    if (this.leakTimer !== null) window.clearInterval(this.leakTimer);
    this.reconnectTimer = null; this.leakTimer = null;
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.close(1000, "capture finished");
    this.detachCall();
    this.worklet?.disconnect(); this.source?.disconnect(); this.micInput?.disconnect(); this.merger?.disconnect();
    this.stream?.getTracks().forEach((track) => track.stop());
    if (this.context && this.context.state !== "closed") await this.context.close();
    this.socket = null; this.worklet = null; this.source = null; this.stream = null; this.context = null;
    this.micInput = null; this.micAnalyser = null; this.merger = null;
    this.callbacks.onConnectionState?.("closed");
  }
}
