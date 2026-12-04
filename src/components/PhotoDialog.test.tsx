import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../api/client";
import { PhotoDialog } from "./PhotoDialog";
import { capturePhotoFrame, exportPhoto, loadPhotoFile, type PhotoSource } from "./photoImage";

// O jsdom não decodifica imagem nem desenha em canvas: a leitura do arquivo, o quadro da
// câmera e a exportação entram simulados. As contas do recorte têm teste próprio.
vi.mock("./photoImage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./photoImage")>()),
  loadPhotoFile: vi.fn(),
  capturePhotoFrame: vi.fn(),
  exportPhoto: vi.fn(),
}));

const source: PhotoSource = { image: {} as CanvasImageSource, width: 1280, height: 720 };
const exported = new Blob(["recorte"], { type: "image/jpeg" });

function fakeCamera() {
  const track = { stop: vi.fn(), getSettings: () => ({ deviceId: "cam-1" }) };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
  return { track, stream };
}

function setMediaDevices(value: Partial<MediaDevices> | undefined) {
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value });
}

function renderDialog(props: Partial<React.ComponentProps<typeof PhotoDialog>> = {}) {
  const onClose = vi.fn();
  const onConfirm = vi.fn(async () => undefined);
  render(
    <PhotoDialog
      title="Foto de Marina Oliveira"
      initialOrigin="camera"
      onClose={onClose}
      onConfirm={onConfirm}
      {...props}
    />,
  );
  return { onClose, onConfirm };
}

function chooseFile(file: File) {
  // fireEvent em vez de user.upload: o envio precisa testar também arquivo fora do `accept`.
  fireEvent.change(screen.getByTestId("photo-file"), { target: { files: [file] } });
}

beforeEach(() => {
  vi.mocked(loadPhotoFile).mockReset().mockResolvedValue(source);
  vi.mocked(capturePhotoFrame).mockReset().mockReturnValue(source);
  vi.mocked(exportPhoto).mockReset().mockResolvedValue(exported);
  // Silencia o aviso de canvas não implementado do jsdom.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  setMediaDevices(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

test("sem câmera no navegador explica e oferece o envio de arquivo", async () => {
  const user = userEvent.setup();
  renderDialog();

  expect(await screen.findByRole("alert")).toHaveTextContent("Nenhuma câmera encontrada");
  expect(screen.queryByRole("button", { name: "Capturar foto" })).not.toBeInTheDocument();

  // O alerta traz o próprio atalho para o envio de arquivo.
  await user.click(screen.getAllByRole("button", { name: "Enviar arquivo" })[1]);

  expect(screen.getByText("Arraste a foto para cá")).toBeVisible();
  expect(screen.getByText("JPG ou PNG, até 5 MB.")).toBeVisible();
});

test("câmera bloqueada diz como liberar e deixa tentar de novo", async () => {
  const user = userEvent.setup();
  const getUserMedia = vi
    .fn()
    .mockRejectedValue(new DOMException("bloqueada", "NotAllowedError"));
  setMediaDevices({ getUserMedia });
  renderDialog();

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("O navegador bloqueou a câmera");
  expect(alert).toHaveTextContent("Libere o acesso no ícone ao lado do endereço do site");

  await user.click(screen.getByRole("button", { name: "Tentar de novo" }));

  await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
  expect(getUserMedia).toHaveBeenLastCalledWith(
    expect.objectContaining({ audio: false }),
  );
});

test("câmera em uso por outro aplicativo tem a própria explicação", async () => {
  setMediaDevices({
    getUserMedia: vi.fn().mockRejectedValue(new DOMException("ocupada", "NotReadableError")),
  });
  renderDialog();

  expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível abrir a câmera");
});

test("captura, enquadra e entrega a foto recortada, com a câmera desligada ao sair da captura", async () => {
  const user = userEvent.setup();
  const { track, stream } = fakeCamera();
  setMediaDevices({
    getUserMedia: vi.fn().mockResolvedValue(stream),
    enumerateDevices: vi.fn().mockResolvedValue([]),
  });
  const { onConfirm } = renderDialog();

  const video = await screen.findByLabelText("Imagem da câmera");
  const capture = screen.getByRole("button", { name: "Capturar foto" });
  // Antes de a câmera entregar imagem não há o que capturar.
  expect(capture).toBeDisabled();
  fireEvent.loadedMetadata(video);
  expect(capture).toBeEnabled();

  await user.click(capture);

  expect(await screen.findByRole("group", { name: /Enquadramento da foto/ })).toBeVisible();
  expect(screen.getByRole("slider", { name: "Aproximar a foto" })).toHaveValue("1");
  expect(screen.getByRole("button", { name: "Tirar outra" })).toBeVisible();
  await waitFor(() => expect(track.stop).toHaveBeenCalled());

  fireEvent.change(screen.getByRole("slider", { name: "Aproximar a foto" }), {
    target: { value: "2" },
  });
  await user.click(screen.getByRole("button", { name: "Usar esta foto" }));

  await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(exported));
  expect(exportPhoto).toHaveBeenCalledWith(source, expect.objectContaining({ zoom: 2 }));
});

test("tirar outra religa a câmera", async () => {
  const user = userEvent.setup();
  const { stream } = fakeCamera();
  const getUserMedia = vi.fn().mockResolvedValue(stream);
  setMediaDevices({ getUserMedia, enumerateDevices: vi.fn().mockResolvedValue([]) });
  renderDialog();

  fireEvent.loadedMetadata(await screen.findByLabelText("Imagem da câmera"));
  await user.click(screen.getByRole("button", { name: "Capturar foto" }));
  await user.click(await screen.findByRole("button", { name: "Tirar outra" }));

  expect(await screen.findByLabelText("Imagem da câmera")).toBeVisible();
  expect(getUserMedia).toHaveBeenCalledTimes(2);
});

test("trocar para o envio de arquivo e fechar a janela desligam a câmera", async () => {
  const user = userEvent.setup();
  const first = fakeCamera();
  const second = fakeCamera();
  setMediaDevices({
    getUserMedia: vi.fn().mockResolvedValueOnce(first.stream).mockResolvedValueOnce(second.stream),
    enumerateDevices: vi.fn().mockResolvedValue([]),
  });
  const { unmount } = render(
    <PhotoDialog title="Sua foto" initialOrigin="camera" onClose={vi.fn()} onConfirm={vi.fn()} />,
  );

  await screen.findByLabelText("Imagem da câmera");
  await user.click(screen.getByRole("button", { name: "Enviar arquivo" }));
  await waitFor(() => expect(first.track.stop).toHaveBeenCalled());

  await user.click(screen.getByRole("button", { name: "Tirar foto" }));
  await screen.findByLabelText("Imagem da câmera");
  unmount();
  expect(second.track.stop).toHaveBeenCalled();
});

test("com mais de uma câmera deixa escolher qual usar", async () => {
  const { stream } = fakeCamera();
  const getUserMedia = vi.fn().mockResolvedValue(stream);
  setMediaDevices({
    getUserMedia,
    enumerateDevices: vi.fn().mockResolvedValue([
      { kind: "videoinput", deviceId: "cam-1", label: "Câmera do notebook" },
      { kind: "videoinput", deviceId: "cam-2", label: "Webcam USB" },
      { kind: "audioinput", deviceId: "mic-1", label: "Microfone" },
    ]),
  });
  renderDialog();

  const picker = await screen.findByLabelText("Câmera");
  expect(picker).toHaveValue("cam-1");
  await userEvent.setup().selectOptions(picker, "Webcam USB");

  await waitFor(() =>
    expect(getUserMedia).toHaveBeenLastCalledWith(
      expect.objectContaining({
        video: expect.objectContaining({ deviceId: { exact: "cam-2" } }),
      }),
    ),
  );
});

test("recusa arquivo que não é JPG ou PNG e arquivo grande demais", async () => {
  renderDialog({ initialOrigin: "file" });

  chooseFile(new File(["%PDF"], "laudo.pdf", { type: "application/pdf" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Envie uma foto em JPG ou PNG.");

  chooseFile(new File([new Uint8Array(5 * 1024 * 1024 + 1)], "grande.jpg", { type: "image/jpeg" }));
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent("A foto tem mais de 5 MB."),
  );
  expect(loadPhotoFile).not.toHaveBeenCalled();
});

test("arquivo que o navegador não consegue ler mostra o motivo", async () => {
  vi.mocked(loadPhotoFile).mockRejectedValue(
    new Error("Não foi possível ler esta imagem. Escolha outro arquivo."),
  );
  renderDialog({ initialOrigin: "file" });

  chooseFile(new File(["x"], "quebrada.png", { type: "image/png" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível ler esta imagem.");
  expect(screen.queryByRole("button", { name: "Usar esta foto" })).not.toBeInTheDocument();
});

test("arquivo válido vai para o enquadramento sem pedir a câmera", async () => {
  const user = userEvent.setup();
  const getUserMedia = vi.fn();
  setMediaDevices({ getUserMedia });
  const { onConfirm } = renderDialog({ initialOrigin: "file" });

  chooseFile(new File(["foto"], "rosto.jpg", { type: "image/jpeg" }));

  expect(await screen.findByRole("button", { name: "Escolher outro arquivo" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Usar esta foto" }));

  await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(exported));
  expect(getUserMedia).not.toHaveBeenCalled();
});

test("falha ao salvar mantém a janela aberta, com o motivo, para tentar de novo", async () => {
  const user = userEvent.setup();
  const onConfirm = vi
    .fn()
    .mockRejectedValueOnce(new ApiError("A foto deve ter entre 128 e 1024 pixels de lado.", 400))
    .mockResolvedValueOnce(undefined);
  renderDialog({ initialOrigin: "file", onConfirm });
  chooseFile(new File(["foto"], "rosto.jpg", { type: "image/jpeg" }));

  await user.click(await screen.findByRole("button", { name: "Usar esta foto" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "A foto deve ter entre 128 e 1024 pixels de lado.",
  );
  const retry = screen.getByRole("button", { name: "Usar esta foto" });
  expect(retry).toBeEnabled();

  await user.click(retry);
  await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(2));
});

test("cancelar pede o fechamento sem entregar foto", async () => {
  const user = userEvent.setup();
  const { onClose, onConfirm } = renderDialog({ initialOrigin: "file" });

  await user.click(screen.getByRole("button", { name: "Cancelar" }));

  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onConfirm).not.toHaveBeenCalled();
});
