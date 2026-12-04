/**
 * Foto de identificação (paciente e equipe): validação do arquivo escolhido, a conta do
 * recorte quadrado e a exportação do que vai para a API.
 *
 * O arquivo original nunca é enviado. O navegador recorta, reduz e reescreve a imagem como
 * JPEG, o que também descarta os metadados da câmera (local e data da foto).
 */
export const PHOTO_MAX_FILE_BYTES = 5 * 1024 * 1024;
export const PHOTO_MIN_SIDE = 200;
/** Lado da foto enviada; a API aceita de 128 a 1024 px. */
export const PHOTO_OUTPUT_SIDE = 512;
export const PHOTO_MAX_ZOOM = 3;

export interface PhotoSource {
  image: CanvasImageSource;
  width: number;
  height: number;
}

/**
 * Enquadramento em unidades do lado do recorte (1 = o lado do quadrado), para não depender
 * do tamanho em que o recorte aparece na tela. `x` e `y` deslocam a imagem a partir do centro.
 */
export interface PhotoCrop {
  zoom: number;
  x: number;
  y: number;
}

export const initialPhotoCrop: PhotoCrop = { zoom: 1, x: 0, y: 0 };

export function validatePhotoFile(file: Pick<File, "type" | "size">): string | null {
  if (file.type !== "image/jpeg" && file.type !== "image/png") {
    return "Envie uma foto em JPG ou PNG.";
  }
  if (file.size > PHOTO_MAX_FILE_BYTES) {
    return "A foto tem mais de 5 MB. Escolha um arquivo menor.";
  }
  return null;
}

/** Tamanho da imagem no recorte: com zoom 1 ela cobre o quadrado inteiro. */
export function photoCropSize(source: Pick<PhotoSource, "width" | "height">, zoom: number) {
  const scale = Math.max(1 / source.width, 1 / source.height) * zoom;
  return { width: source.width * scale, height: source.height * scale };
}

/** Mantém o zoom na faixa e a imagem sempre cobrindo o quadrado. */
export function clampPhotoCrop(
  source: Pick<PhotoSource, "width" | "height">,
  crop: PhotoCrop,
): PhotoCrop {
  const zoom = Math.min(PHOTO_MAX_ZOOM, Math.max(1, crop.zoom));
  const { width, height } = photoCropSize(source, zoom);
  const maxX = (width - 1) / 2;
  const maxY = (height - 1) / 2;
  return {
    zoom,
    x: Math.min(maxX, Math.max(-maxX, crop.x)),
    y: Math.min(maxY, Math.max(-maxY, crop.y)),
  };
}

/** Muda o zoom mantendo no centro o ponto que já estava no centro. */
export function zoomPhotoCrop(
  source: Pick<PhotoSource, "width" | "height">,
  crop: PhotoCrop,
  zoom: number,
): PhotoCrop {
  const next = Math.min(PHOTO_MAX_ZOOM, Math.max(1, zoom));
  const ratio = next / crop.zoom;
  return clampPhotoCrop(source, { zoom: next, x: crop.x * ratio, y: crop.y * ratio });
}

export function drawPhotoCrop(
  context: CanvasRenderingContext2D,
  source: PhotoSource,
  crop: PhotoCrop,
  side: number,
) {
  const { width, height } = photoCropSize(source, crop.zoom);
  context.imageSmoothingQuality = "high";
  // Fundo branco: PNG com transparência viraria preto ao ser gravado como JPEG.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, side, side);
  context.drawImage(
    source.image,
    ((1 - width) / 2 + crop.x) * side,
    ((1 - height) / 2 + crop.y) * side,
    width * side,
    height * side,
  );
}

/** Lê o arquivo escolhido; rejeita com a mensagem a mostrar para a pessoa. */
export function loadPhotoFile(file: File): Promise<PhotoSource> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      if (Math.min(image.naturalWidth, image.naturalHeight) < PHOTO_MIN_SIDE) {
        reject(
          new Error(
            `A foto é pequena demais. Use uma imagem com pelo menos ${PHOTO_MIN_SIDE} px de lado.`,
          ),
        );
        return;
      }
      resolve({ image, width: image.naturalWidth, height: image.naturalHeight });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Não foi possível ler esta imagem. Escolha outro arquivo."));
    };
    image.src = url;
  });
}

/** Congela o quadro atual da câmera; nulo enquanto o vídeo ainda não tem imagem. */
export function capturePhotoFrame(video: HTMLVideoElement): PhotoSource | null {
  if (!video.videoWidth || !video.videoHeight) return null;
  const frame = document.createElement("canvas");
  frame.width = video.videoWidth;
  frame.height = video.videoHeight;
  const context = frame.getContext("2d");
  if (!context) return null;
  context.drawImage(video, 0, 0);
  return { image: frame, width: frame.width, height: frame.height };
}

/** O recorte como JPEG quadrado, pronto para enviar. */
export function exportPhoto(source: PhotoSource, crop: PhotoCrop): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const output = document.createElement("canvas");
    output.width = PHOTO_OUTPUT_SIDE;
    output.height = PHOTO_OUTPUT_SIDE;
    const context = output.getContext("2d");
    if (!context) {
      reject(new Error("Não foi possível preparar a foto."));
      return;
    }
    drawPhotoCrop(context, source, clampPhotoCrop(source, crop), PHOTO_OUTPUT_SIDE);
    output.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Não foi possível preparar a foto."))),
      "image/jpeg",
      0.9,
    );
  });
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Não foi possível ler a foto."));
    reader.readAsDataURL(blob);
  });
}
