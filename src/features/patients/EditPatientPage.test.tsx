import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ClinicRole, Patient } from "../../api/types";
import { EditPatientPage } from "./EditPatientPage";

let requestMock = vi.fn();
let requestBlobMock = vi.fn();
const { navigateMock } = vi.hoisted(() => ({ navigateMock: vi.fn() }));
let session: { userClinicId: string; clinicRole: ClinicRole; isAdmin: boolean };

const patient: Patient = {
  id: "patient-1",
  documentCountryCode: "BR",
  documentType: "CPF",
  document: "52998224725",
  medicalRecordNumber: 48213,
  bloodType: "OPositive",
  sexForClinicalUse: "Feminino",
  name: "Marina Oliveira",
  phone: "+5511999990000",
  email: "marina@example.test",
  birthDate: "1990-05-20",
  notes: "Prefere contato à tarde",
  isActive: true,
  createdAtUtc: "2026-08-07T12:00:00Z",
};

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({ request: requestMock, requestBlob: requestBlobMock, session }),
}));
// A janela de captura tem os próprios testes; aqui ela só entrega uma foto pronta.
vi.mock("../../components/PhotoDialog", () => ({
  PhotoDialog: ({ onConfirm }: { onConfirm(photo: Blob): Promise<void> }) => (
    <button type="button" onClick={() => void onConfirm(new Blob(["foto"], { type: "image/jpeg" }))}>
      Usar foto de teste
    </button>
  ),
}));
vi.mock("../../app/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../app/navigation")>();
  return { ...actual, useNavigate: () => navigateMock };
});
vi.mock("../patient-actions/DoctorAccessPanel", () => ({
  DoctorAccessPanel: () => null,
}));

// Mesmos padrões de cache da aplicação: é com eles que a edição poderia reabrir com dados velhos.
function newQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
  });
}

function renderAs(role: ClinicRole, data: Patient = patient, client = newQueryClient()) {
  session = { userClinicId: "membership-1", clinicRole: role, isAdmin: false };
  requestMock = vi.fn().mockResolvedValue(data);
  requestBlobMock = vi.fn().mockResolvedValue(new Blob(["foto gravada"], { type: "image/jpeg" }));
  navigateMock.mockReset();
  return render(
    <QueryClientProvider client={client}>
      <EditPatientPage patientId={data.id} />
    </QueryClientProvider>,
  );
}

describe("EditPatientPage", () => {
  it("sem foto mostra só as iniciais e grava a foto na hora, sem salvar o formulário", async () => {
    const user = userEvent.setup();
    renderAs("Secretary");
    requestMock.mockImplementation(async (path: string, init?: RequestInit) =>
      path === "/patients/patient-1/photo" && init?.method === "PUT"
        ? { photoUpdatedAtUtc: "2026-12-03T20:00:00Z" }
        : patient,
    );

    await screen.findByRole("heading", { name: "Editar cadastro" });
    expect(screen.getByText("MO")).toBeVisible();
    expect(screen.queryByRole("button", { name: /Ampliar a foto/ })).not.toBeInTheDocument();
    expect(requestBlobMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Tirar foto" }));
    await user.click(screen.getByRole("button", { name: "Usar foto de teste" }));

    expect(await screen.findByText("Foto atualizada.")).toBeVisible();
    const upload = requestMock.mock.calls.find(([path]) => path === "/patients/patient-1/photo");
    expect(upload?.[1]).toMatchObject({ method: "PUT" });
    expect((upload?.[1]?.body as FormData).get("file")).toBeInstanceOf(Blob);
    // A foto recém-enviada aparece sem ser baixada de volta, e o formulário segue aberto.
    expect(
      await screen.findByRole("button", { name: "Ampliar a foto de Marina Oliveira" }),
    ).toBeVisible();
    expect(requestBlobMock).not.toHaveBeenCalled();
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("carrega a foto do cadastro e a remove depois da confirmação", async () => {
    const user = userEvent.setup();
    renderAs("Secretary", { ...patient, photoUpdatedAtUtc: "2026-12-01T10:00:00Z" });

    expect(
      await screen.findByRole("button", { name: "Ampliar a foto de Marina Oliveira" }),
    ).toBeVisible();
    expect(requestBlobMock).toHaveBeenCalledWith("/patients/patient-1/photo");

    await user.click(screen.getByRole("button", { name: "Remover" }));
    expect(screen.getByRole("alertdialog", { name: "Remover a foto?" })).toHaveTextContent(
      "A foto de Marina Oliveira deixa de aparecer no cadastro",
    );
    await user.click(screen.getByRole("button", { name: "Remover foto" }));

    expect(await screen.findByText("Foto removida.")).toBeVisible();
    expect(requestMock).toHaveBeenCalledWith("/patients/patient-1/photo", { method: "DELETE" });
    expect(screen.getByText("MO")).toBeVisible();
  });

  it.each<ClinicRole>(["Secretary", "Nurse"])(
    "oferece agendar consulta para %s já com o paciente escolhido",
    async (role) => {
      renderAs(role);

      expect(
        await screen.findByRole("link", { name: "Agendar consulta" }),
      ).toHaveAttribute("href", "/app/agenda/nova?patientId=patient-1");
      expect(screen.getByRole("link", { name: "Receitas" })).toBeInTheDocument();
    },
  );

  it("não repete os atalhos para o médico, que agenda pela ficha do paciente", async () => {
    renderAs("Doctor");

    await screen.findByRole("heading", { name: "Editar cadastro" });
    expect(screen.queryByRole("link", { name: "Agendar consulta" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Receitas" })).not.toBeInTheDocument();
  });

  it("segue o formulário em seções de Editar vínculo e Editar perfil", async () => {
    renderAs("Doctor");

    expect(await screen.findByRole("heading", { level: 1, name: "Editar cadastro" })).toBeVisible();
    for (const section of ["Identificação", "Contato", "Dados para o atendimento"]) {
      expect(screen.getByRole("region", { name: section })).toBeVisible();
    }
    expect(screen.getByRole("button", { name: "Salvar alterações" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeVisible();
  });

  it("médico volta para a ficha do paciente, de onde abriu a edição", async () => {
    const user = userEvent.setup();
    renderAs("Doctor");

    expect(
      await screen.findByRole("link", { name: "Voltar para a ficha do paciente" }),
    ).toHaveAttribute("href", "/app/pacientes/patient-1");
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

    // Salvar leva o aviso de sucesso para a ficha.
    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith("/app/pacientes/patient-1", {
        state: { notice: "Cadastro atualizado." },
      }),
    );
  });

  it("médico que cancela a edição também volta para a ficha", async () => {
    const user = userEvent.setup();
    renderAs("Doctor");

    await user.click(await screen.findByRole("button", { name: "Cancelar" }));

    expect(navigateMock).toHaveBeenCalledWith("/app/pacientes/patient-1");
  });

  it("secretaria volta para a lista de pacientes ao salvar", async () => {
    const user = userEvent.setup();
    renderAs("Secretary");

    expect(
      await screen.findByRole("link", { name: "Voltar para a lista de pacientes" }),
    ).toHaveAttribute("href", "/app/pacientes");
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith("/app/pacientes", {
        state: { notice: "Cadastro atualizado." },
      }),
    );
  });

  it("não oferece agendar consulta para paciente inativo", async () => {
    renderAs("Secretary", { ...patient, isActive: false });

    expect(await screen.findByRole("link", { name: "Receitas" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Agendar consulta" })).not.toBeInTheDocument();
  });

  it("carrega o cadastro completo, e não a projeção operacional do paciente", async () => {
    renderAs("Secretary");

    expect(await screen.findByLabelText("E-mail")).toHaveValue("marina@example.test");
    expect(requestMock).toHaveBeenCalledWith("/patients/patient-1/registration");
    expect(screen.getByLabelText("Documento")).toHaveValue("529.982.247-25");
    expect(screen.getByLabelText("Tipo de documento")).toHaveValue("CPF");
    expect(screen.getByLabelText("Tipo sanguíneo")).toHaveValue("OPositive");
    expect(screen.getByLabelText("Observações")).toHaveValue("Prefere contato à tarde");
    expect(screen.queryByText("NaN")).not.toBeInTheDocument();
  });

  it("salva devolvendo os campos que a pessoa não alterou", async () => {
    const user = userEvent.setup();
    renderAs("Secretary");

    const name = await screen.findByLabelText("Nome completo");
    await user.clear(name);
    await user.type(name, "Marina Oliveira Prado");
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() =>
      expect(requestMock).toHaveBeenCalledWith(
        "/patients/patient-1",
        expect.objectContaining({ method: "PUT" }),
      ),
    );
    const [, init] = requestMock.mock.calls.find(([path]) => path === "/patients/patient-1")!;
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      name: "Marina Oliveira Prado",
      phone: "+5511999990000",
      documentCountryCode: "BR",
      documentType: "CPF",
      document: "52998224725",
      email: "marina@example.test",
      bloodType: "OPositive",
      sexForClinicalUse: "Feminino",
      birthDate: "1990-05-20",
      notes: "Prefere contato à tarde",
    });
  });

  it("reabrir a edição busca o cadastro de novo em vez de reaproveitar o que estava em cache", async () => {
    const client = newQueryClient();
    const first = renderAs("Secretary", patient, client);
    expect(await screen.findByLabelText("E-mail")).toHaveValue("marina@example.test");
    first.unmount();

    renderAs("Secretary", { ...patient, email: "novo@example.test" }, client);

    expect(await screen.findByLabelText("E-mail")).toHaveValue("novo@example.test");
  });
});
