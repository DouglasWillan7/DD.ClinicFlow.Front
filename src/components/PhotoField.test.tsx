import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../api/client";
import { PhotoField } from "./PhotoField";

// A janela de captura tem os próprios testes; aqui ela só entrega uma foto pronta.
vi.mock("./PhotoDialog", () => ({
  PhotoDialog: ({
    title,
    initialOrigin,
    onConfirm,
    onClose,
  }: {
    title: string;
    initialOrigin: string;
    onConfirm(photo: Blob): Promise<void>;
    onClose(): void;
  }) => (
    <div role="dialog" aria-label={title} data-origin={initialOrigin}>
      <button type="button" onClick={() => void onConfirm(new Blob(["foto"], { type: "image/jpeg" }))}>
        Usar foto de teste
      </button>
      <button type="button" onClick={onClose}>
        Fechar janela
      </button>
    </div>
  ),
}));

const photoUrl = "data:image/jpeg;base64,Zm90bw==";

function renderField(props: Partial<React.ComponentProps<typeof PhotoField>> = {}) {
  return render(
    <PhotoField
      title="Foto do paciente"
      hint="Ajuda a equipe a reconhecer o paciente."
      name="Marina Oliveira"
      initials="MO"
      photoUrl={null}
      onSave={vi.fn(async () => undefined)}
      onRemove={vi.fn(async () => undefined)}
      {...props}
    />,
  );
}

test("sem foto mostra só as iniciais e as duas formas de incluir", () => {
  renderField();

  expect(screen.getByText("MO")).toBeVisible();
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Tirar foto" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Enviar arquivo" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Remover" })).not.toBeInTheDocument();
});

test("somente leitura mostra a foto sem nenhuma ação de troca", () => {
  renderField({ photoUrl, onSave: undefined, onRemove: undefined });

  expect(screen.getByRole("button", { name: "Ampliar a foto de Marina Oliveira" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Tirar foto" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Enviar arquivo" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Remover" })).not.toBeInTheDocument();
});

test("a foto amplia ao clicar", async () => {
  const user = userEvent.setup();
  renderField({ photoUrl });

  await user.click(screen.getByRole("button", { name: "Ampliar a foto de Marina Oliveira" }));

  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByRole("img", { name: "Foto de Marina Oliveira" })).toHaveAttribute(
    "src",
    photoUrl,
  );
});

test("cada botão abre a janela na origem escolhida e a foto confirmada é gravada", async () => {
  const user = userEvent.setup();
  const onSave = vi.fn<(photo: Blob) => Promise<void>>(async () => undefined);
  renderField({ onSave, dialogTitle: "Foto de Marina Oliveira" });

  await user.click(screen.getByRole("button", { name: "Enviar arquivo" }));
  expect(screen.getByRole("dialog", { name: "Foto de Marina Oliveira" })).toHaveAttribute(
    "data-origin",
    "file",
  );
  await user.click(screen.getByRole("button", { name: "Fechar janela" }));
  expect(onSave).not.toHaveBeenCalled();

  await user.click(screen.getByRole("button", { name: "Tirar foto" }));
  expect(screen.getByRole("dialog")).toHaveAttribute("data-origin", "camera");
  await user.click(screen.getByRole("button", { name: "Usar foto de teste" }));

  expect(await screen.findByRole("status")).toHaveTextContent("Foto atualizada.");
  expect(onSave).toHaveBeenCalledTimes(1);
  expect(onSave.mock.calls[0][0]).toBeInstanceOf(Blob);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("remover pede confirmação antes de apagar a foto gravada", async () => {
  const user = userEvent.setup();
  const onRemove = vi.fn(async () => undefined);
  renderField({
    photoUrl,
    onRemove,
    removeDescription: "A foto de Marina Oliveira deixa de aparecer no cadastro.",
  });

  await user.click(screen.getByRole("button", { name: "Remover" }));
  const confirmation = screen.getByRole("alertdialog", { name: "Remover a foto?" });
  expect(confirmation).toHaveTextContent("A foto de Marina Oliveira deixa de aparecer no cadastro.");
  expect(onRemove).not.toHaveBeenCalled();

  await user.click(within(confirmation).getByRole("button", { name: "Cancelar" }));
  expect(onRemove).not.toHaveBeenCalled();

  await user.click(screen.getByRole("button", { name: "Remover" }));
  await user.click(screen.getByRole("button", { name: "Remover foto" }));

  expect(await screen.findByRole("status")).toHaveTextContent("Foto removida.");
  expect(onRemove).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
});

test("foto que ainda não foi gravada sai sem confirmação", async () => {
  const user = userEvent.setup();
  const onRemove = vi.fn(async () => undefined);
  renderField({ photoUrl, onRemove });

  await user.click(screen.getByRole("button", { name: "Remover" }));

  expect(await screen.findByRole("status")).toHaveTextContent("Foto removida.");
  expect(onRemove).toHaveBeenCalledTimes(1);
});

test("falha ao remover mantém a confirmação aberta com o motivo", async () => {
  const user = userEvent.setup();
  const onRemove = vi.fn(async () => {
    throw new ApiError("Paciente não encontrado.", 404);
  });
  renderField({ photoUrl, onRemove, removeDescription: "A foto deixa de aparecer." });

  await user.click(screen.getByRole("button", { name: "Remover" }));
  await user.click(screen.getByRole("button", { name: "Remover foto" }));

  const confirmation = await screen.findByRole("alertdialog");
  expect(await within(confirmation).findByRole("alert")).toHaveTextContent("Paciente não encontrado.");
  expect(screen.queryByText("Foto removida.")).not.toBeInTheDocument();
});
