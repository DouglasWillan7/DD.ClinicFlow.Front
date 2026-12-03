import {
  clampPhotoCrop,
  initialPhotoCrop,
  PHOTO_MAX_FILE_BYTES,
  PHOTO_MAX_ZOOM,
  photoCropSize,
  validatePhotoFile,
  zoomPhotoCrop,
} from "./photoImage";

const landscape = { width: 1280, height: 720 };
const portrait = { width: 900, height: 1200 };

describe("validatePhotoFile", () => {
  test("aceita JPG e PNG até 5 MB", () => {
    expect(validatePhotoFile({ type: "image/jpeg", size: 300_000 })).toBeNull();
    expect(validatePhotoFile({ type: "image/png", size: PHOTO_MAX_FILE_BYTES })).toBeNull();
  });

  test("recusa outros formatos, inclusive os de celular que o navegador não recorta", () => {
    for (const type of ["application/pdf", "image/heic", "image/gif", ""]) {
      expect(validatePhotoFile({ type, size: 1000 })).toBe("Envie uma foto em JPG ou PNG.");
    }
  });

  test("recusa arquivo acima de 5 MB", () => {
    expect(validatePhotoFile({ type: "image/jpeg", size: PHOTO_MAX_FILE_BYTES + 1 })).toBe(
      "A foto tem mais de 5 MB. Escolha um arquivo menor.",
    );
  });
});

describe("recorte", () => {
  test("com zoom 1 a imagem cobre o quadrado pelo lado menor", () => {
    const wide = photoCropSize(landscape, 1);
    expect(wide.width).toBeCloseTo(1280 / 720);
    expect(wide.height).toBeCloseTo(1);
    const tall = photoCropSize(portrait, 1);
    expect(tall.width).toBeCloseTo(1);
    expect(tall.height).toBeCloseTo(1200 / 900);
    expect(photoCropSize(portrait, 2).width).toBeCloseTo(2);
  });

  test("o deslocamento nunca deixa o quadrado sem imagem", () => {
    // Paisagem com zoom 1: sobra só para os lados.
    const sideways = clampPhotoCrop(landscape, { zoom: 1, x: 5, y: 5 });
    expect(sideways.x).toBeCloseTo((1280 / 720 - 1) / 2);
    expect(sideways.y).toBeCloseTo(0);

    const opposite = clampPhotoCrop(portrait, { zoom: 1, x: -5, y: -5 });
    expect(opposite.x).toBeCloseTo(0);
    expect(opposite.y).toBeCloseTo(-(1200 / 900 - 1) / 2);
  });

  test("o zoom fica entre 1 e o máximo", () => {
    expect(clampPhotoCrop(landscape, { zoom: 0.2, x: 0, y: 0 }).zoom).toBe(1);
    expect(zoomPhotoCrop(landscape, initialPhotoCrop, 99).zoom).toBe(PHOTO_MAX_ZOOM);
  });

  test("aproximar mantém no centro o ponto que já estava no centro", () => {
    const start = { zoom: 1, x: 0.2, y: 0 };
    const zoomed = zoomPhotoCrop(landscape, start, 2);
    expect(zoomed.zoom).toBe(2);
    expect(zoomed.x).toBeCloseTo(0.4);
    expect(zoomed.y).toBeCloseTo(0);
    // Afastar de volta devolve o enquadramento inicial.
    const back = zoomPhotoCrop(landscape, zoomed, 1);
    expect(back.zoom).toBe(1);
    expect(back.x).toBeCloseTo(start.x);
  });

  test("afastar traz a imagem de volta para dentro do quadrado", () => {
    const corner = clampPhotoCrop(portrait, { zoom: 3, x: 1, y: 1 });
    const out = zoomPhotoCrop(portrait, corner, 1);
    expect(out.x).toBeCloseTo(0);
    expect(out.y).toBeLessThanOrEqual((1200 / 900 - 1) / 2);
  });
});
