import clsx from "clsx";
import { Camera, ImageUp, RefreshCw, Upload, VideoOff, ZoomIn, ZoomOut } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type DragEvent,
  type KeyboardEvent,
  type PointerEvent,
  type SetStateAction,
} from "react";
import { ApiError } from "../api/client";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { InlineError } from "./Feedback";
import { SelectField } from "./Field";
import {
  capturePhotoFrame,
  clampPhotoCrop,
  drawPhotoCrop,
  exportPhoto,
  initialPhotoCrop,
  loadPhotoFile,
  PHOTO_MAX_ZOOM,
  validatePhotoFile,
  zoomPhotoCrop,
  type PhotoCrop,
  type PhotoSource,
} from "./photoImage";
import styles from "./PhotoDialog.module.css";

export type PhotoOrigin = "camera" | "file";

type CameraStatus = "requesting" | "live" | "denied" | "missing" | "busy";

interface CameraResult {
  status: Exclude<CameraStatus, "requesting">;
  stream: MediaStream | null;
  devices: MediaDeviceInfo[];
  deviceId: string;
}

function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

async function openCamera(deviceId: string): Promise<CameraResult> {
  const failed = (status: CameraResult["status"]): CameraResult => ({
    status,
    stream: null,
    devices: [],
    deviceId,
  });
  // Sem a API (navegador antigo ou página fora de HTTPS) o caminho é o envio de arquivo.
  const media = typeof navigator === "undefined" ? undefined : navigator.mediaDevices;
  if (!media?.getUserMedia) return failed("missing");

  const size = { width: { ideal: 1280 }, height: { ideal: 720 } };
  try {
    const stream = await media.getUserMedia({
      audio: false,
      video: deviceId ? { deviceId: { exact: deviceId }, ...size } : { facingMode: "user", ...size },
    });
    let devices: MediaDeviceInfo[] = [];
    try {
      devices = (await media.enumerateDevices()).filter((device) => device.kind === "videoinput");
    } catch {
      devices = [];
    }
    return {
      status: "live",
      stream,
      devices,
      deviceId: stream.getVideoTracks()[0]?.getSettings().deviceId ?? deviceId,
    };
  } catch (error) {
    // Lê o nome sem `instanceof`: o erro da câmera é um DOMException, que nem todo ambiente
    // faz herdar de Error.
    const name =
      typeof error === "object" && error !== null && "name" in error ? String(error.name) : "";
    if (name === "NotAllowedError" || name === "SecurityError") return failed("denied");
    if (name === "NotFoundError" || name === "OverconstrainedError") return failed("missing");
    return failed("busy");
  }
}

/**
 * A câmera só fica ligada enquanto `active`: sair da captura (trocar de aba, capturar, fechar)
 * para as trilhas e apaga a luz da câmera. Quem religa chama `restart`, que também descarta o
 * resultado anterior para a tela voltar a "Abrindo a câmera…".
 */
function useCamera(active: boolean) {
  const [request, setRequest] = useState({ deviceId: "", attempt: 0 });
  const [result, setResult] = useState<(CameraResult & { attempt: number }) | null>(null);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    void openCamera(request.deviceId).then((opened) => {
      // A janela fechou ou mudou de aba enquanto o navegador pedia a permissão.
      if (cancelled) {
        stopStream(opened.stream);
        return;
      }
      stream = opened.stream;
      setResult({ ...opened, attempt: request.attempt });
    });
    return () => {
      cancelled = true;
      stopStream(stream);
    };
  }, [active, request]);

  const current = active && result?.attempt === request.attempt ? result : null;
  return {
    status: (current?.status ?? "requesting") as CameraStatus,
    stream: current?.stream ?? null,
    devices: current?.devices ?? [],
    deviceId: current?.deviceId ?? request.deviceId,
    restart: (deviceId = "") =>
      setRequest((previous) => ({ deviceId, attempt: previous.attempt + 1 })),
  };
}

const cameraProblems: Record<
  Exclude<CameraStatus, "requesting" | "live">,
  { title: string; text: string }
> = {
  denied: {
    title: "O navegador bloqueou a câmera",
    text: "Libere o acesso no ícone ao lado do endereço do site e tente de novo, ou envie um arquivo.",
  },
  missing: {
    title: "Nenhuma câmera encontrada",
    text: "Conecte uma câmera e tente de novo, ou envie um arquivo.",
  },
  busy: {
    title: "Não foi possível abrir a câmera",
    text: "Ela pode estar em uso por outro aplicativo. Feche-o e tente de novo, ou envie um arquivo.",
  },
};

function PhotoCropper({
  source,
  crop,
  onChange,
  disabled,
}: {
  source: PhotoSource;
  crop: PhotoCrop;
  onChange: Dispatch<SetStateAction<PhotoCrop>>;
  disabled: boolean;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; crop: PhotoCrop } | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    if (!box || !canvas) return;
    const side = Math.round((box.clientWidth || 320) * (window.devicePixelRatio || 1));
    if (canvas.width !== side) {
      canvas.width = side;
      canvas.height = side;
    }
    const context = canvas.getContext("2d");
    if (context) drawPhotoCrop(context, source, crop, side);
  }, [source, crop]);

  // A foto nova leva o foco para o recorte: as setas e o + e - já funcionam.
  useEffect(() => {
    boxRef.current?.focus();
  }, [source]);

  // O onWheel do React é passivo: sem preventDefault a roda do mouse rolaria o diálogo junto.
  useEffect(() => {
    const box = boxRef.current;
    if (!box || disabled) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      onChange((current) => zoomPhotoCrop(source, current, current.zoom - event.deltaY * 0.002));
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => box.removeEventListener("wheel", onWheel);
  }, [source, disabled, onChange]);

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled) return;
    drag.current = { x: event.clientX, y: event.clientY, crop };
    // jsdom não implementa a captura de ponteiro.
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start) return;
    const view = event.currentTarget.clientWidth || 320;
    onChange(
      clampPhotoCrop(source, {
        zoom: start.crop.zoom,
        x: start.crop.x + (event.clientX - start.x) / view,
        y: start.crop.y + (event.clientY - start.y) / view,
      }),
    );
  }

  function endDrag() {
    drag.current = null;
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    const step = event.shiftKey ? 0.075 : 0.025;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      onChange((current) =>
        clampPhotoCrop(source, { ...current, x: current.x + move[0], y: current.y + move[1] }),
      );
      return;
    }
    if (event.key === "+" || event.key === "=" || event.key === "-") {
      event.preventDefault();
      const change = event.key === "-" ? -0.1 : 0.1;
      onChange((current) => zoomPhotoCrop(source, current, current.zoom + change));
    }
  }

  return (
    <>
      <div
        ref={boxRef}
        className={clsx(styles.stage, styles.cropper)}
        tabIndex={0}
        role="group"
        aria-label="Enquadramento da foto. Arraste para posicionar; no teclado, use as setas para mover e + ou - para aproximar."
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={handleKeyDown}
      >
        <canvas ref={canvasRef} />
        <span className={styles.guide} />
      </div>
      <div className={styles.zoom}>
        <ZoomOut size={18} aria-hidden="true" />
        <input
          type="range"
          min={1}
          max={PHOTO_MAX_ZOOM}
          step={0.01}
          value={crop.zoom}
          disabled={disabled}
          aria-label="Aproximar a foto"
          onChange={(event) => {
            const zoom = Number(event.target.value);
            onChange((current) => zoomPhotoCrop(source, current, zoom));
          }}
        />
        <ZoomIn size={18} aria-hidden="true" />
      </div>
      <p className={styles.hint}>Arraste a foto para deixar o rosto dentro do círculo.</p>
    </>
  );
}

/**
 * Tirar a foto pela câmera ou enviar um arquivo, e enquadrar o rosto num recorte quadrado.
 * `onConfirm` recebe o JPEG já recortado e reduzido; quando a promessa resolve, quem controla
 * desmonta a janela. Se rejeitar, o motivo aparece aqui e a pessoa tenta de novo.
 */
export function PhotoDialog({
  title,
  initialOrigin,
  onClose,
  onConfirm,
}: {
  title: string;
  initialOrigin: PhotoOrigin;
  onClose(): void;
  onConfirm(photo: Blob): Promise<void>;
}) {
  const [origin, setOrigin] = useState<PhotoOrigin>(initialOrigin);
  const [picture, setPicture] = useState<{ source: PhotoSource; origin: PhotoOrigin } | null>(null);
  const [crop, setCrop] = useState<PhotoCrop>(initialPhotoCrop);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [readyStream, setReadyStream] = useState<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const camera = useCamera(origin === "camera" && !picture);
  const { stream } = camera;
  const videoReady = stream !== null && readyStream === stream;

  useEffect(() => {
    if (videoRef.current && stream) videoRef.current.srcObject = stream;
  }, [stream]);

  function showOrigin(next: PhotoOrigin) {
    if (next === origin) return;
    setOrigin(next);
    setFileError(null);
    if (next === "camera") camera.restart();
  }

  function showPicture(source: PhotoSource, from: PhotoOrigin) {
    setPicture({ source, origin: from });
    setCrop(initialPhotoCrop);
    setFileError(null);
    setSaveError(null);
  }

  function capture() {
    const source = videoRef.current ? capturePhotoFrame(videoRef.current) : null;
    if (source) showPicture(source, "camera");
  }

  async function chooseFile(file: File | undefined) {
    if (!file) return;
    const invalid = validatePhotoFile(file);
    if (invalid) {
      setFileError(invalid);
      return;
    }
    try {
      showPicture(await loadPhotoFile(file), "file");
    } catch (error) {
      setFileError(
        error instanceof Error ? error.message : "Não foi possível ler esta imagem. Escolha outro arquivo.",
      );
    }
  }

  function retake() {
    if (picture?.origin === "camera") {
      setPicture(null);
      setSaveError(null);
      setOrigin("camera");
      camera.restart();
      return;
    }
    // Escolher outro arquivo não sai do recorte: se a pessoa desistir, a foto atual continua.
    fileInputRef.current?.click();
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDropping(false);
    void chooseFile(event.dataTransfer.files[0]);
  }

  async function confirm() {
    if (!picture) return;
    setSaving(true);
    setSaveError(null);
    try {
      await onConfirm(await exportPhoto(picture.source, crop));
    } catch (error) {
      setSaveError(
        error instanceof ApiError ? error.message : "Não foi possível salvar a foto. Tente de novo.",
      );
      setSaving(false);
    }
  }

  const cancel = (
    <Button type="button" variant="secondary" disabled={saving} onClick={onClose}>
      Cancelar
    </Button>
  );
  const footer = picture ? (
    <>
      <Button
        type="button"
        variant="ghost"
        className={styles.retake}
        disabled={saving}
        onClick={retake}
      >
        <RefreshCw size={17} aria-hidden="true" />
        {picture.origin === "camera" ? "Tirar outra" : "Escolher outro arquivo"}
      </Button>
      {cancel}
      <Button type="button" loading={saving} loadingLabel="Salvando…" onClick={() => void confirm()}>
        Usar esta foto
      </Button>
    </>
  ) : (
    <>
      {cancel}
      {origin === "camera" && camera.status === "live" ? (
        <Button type="button" disabled={!videoReady} onClick={capture}>
          <Camera size={17} aria-hidden="true" />
          Capturar foto
        </Button>
      ) : null}
    </>
  );

  const problem =
    camera.status === "requesting" || camera.status === "live" ? null : cameraProblems[camera.status];

  return (
    <Dialog
      size="md"
      title={title}
      description="Tire uma foto agora ou envie um arquivo JPG ou PNG."
      dismissible={!saving}
      onClose={onClose}
      footer={footer}
    >
      <div className={styles.body}>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png"
          hidden
          data-testid="photo-file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Limpa o campo para a mesma foto poder ser escolhida de novo.
            event.target.value = "";
            void chooseFile(file);
          }}
        />

        {picture ? (
          <PhotoCropper source={picture.source} crop={crop} onChange={setCrop} disabled={saving} />
        ) : (
          <>
            <div className={styles.origins} role="group" aria-label="Origem da foto">
              <button
                type="button"
                className={styles.origin}
                aria-pressed={origin === "camera"}
                onClick={() => showOrigin("camera")}
              >
                <Camera size={17} aria-hidden="true" />
                Tirar foto
              </button>
              <button
                type="button"
                className={styles.origin}
                aria-pressed={origin === "file"}
                onClick={() => showOrigin("file")}
              >
                <Upload size={17} aria-hidden="true" />
                Enviar arquivo
              </button>
            </div>

            {origin === "file" ? (
              <div
                className={clsx(styles.dropzone, dropping && styles.dropzoneOver)}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDropping(true);
                }}
                onDragLeave={() => setDropping(false)}
                onDrop={handleDrop}
              >
                <ImageUp size={30} strokeWidth={1.6} aria-hidden="true" />
                <strong>Arraste a foto para cá</strong>
                <span>ou</span>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Escolher arquivo
                </Button>
                <small>JPG ou PNG, até 5 MB.</small>
              </div>
            ) : camera.status === "live" ? (
              <>
                <div className={styles.stage}>
                  <video
                    ref={videoRef}
                    autoPlay
                    muted
                    playsInline
                    aria-label="Imagem da câmera"
                    onLoadedMetadata={() => setReadyStream(stream)}
                  />
                  <span className={styles.guide} />
                </div>
                {camera.devices.length > 1 ? (
                  <SelectField
                    className={styles.cameraPicker}
                    label="Câmera"
                    value={camera.deviceId}
                    onChange={(event) => camera.restart(event.target.value)}
                  >
                    {camera.devices.map((device, index) => (
                      <option key={device.deviceId} value={device.deviceId}>
                        {device.label || `Câmera ${index + 1}`}
                      </option>
                    ))}
                  </SelectField>
                ) : null}
                <p className={styles.hint}>Centralize o rosto no círculo e olhe para a câmera.</p>
              </>
            ) : problem ? (
              <div className={styles.message} role="alert">
                <VideoOff size={30} strokeWidth={1.6} aria-hidden="true" />
                <strong>{problem.title}</strong>
                <p>{problem.text}</p>
                <div className={styles.messageActions}>
                  <Button type="button" variant="secondary" onClick={() => camera.restart()}>
                    Tentar de novo
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => showOrigin("file")}>
                    <Upload size={17} aria-hidden="true" />
                    Enviar arquivo
                  </Button>
                </div>
              </div>
            ) : (
              <div className={styles.message} role="status">
                <span className={styles.spinner} aria-hidden="true" />
                <strong>Abrindo a câmera…</strong>
                <p>O navegador pode pedir permissão para usar a câmera.</p>
              </div>
            )}
          </>
        )}

        {fileError ? <InlineError>{fileError}</InlineError> : null}
        {saveError ? <InlineError>{saveError}</InlineError> : null}
      </div>
    </Dialog>
  );
}
