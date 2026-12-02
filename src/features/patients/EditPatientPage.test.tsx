import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import type { ClinicRole, Patient } from "../../api/types";
import { EditPatientPage } from "./EditPatientPage";

let requestMock = vi.fn();
let session: { userClinicId: string; clinicRole: ClinicRole; isAdmin: boolean };

const patient: Patient = {
  id: "patient-1",
  documentCountryCode: "BR",
  documentType: "CPF",
  document: "52998224725",
  medicalRecordNumber: 48213,
  bloodType: null,
  sexForClinicalUse: null,
  name: "Marina Oliveira",
  phone: "+5511999990000",
  email: "marina@example.test",
  birthDate: null,
  notes: null,
  isActive: true,
  createdAtUtc: "2026-08-07T12:00:00Z",
};

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({ request: requestMock, session }),
}));
vi.mock("../../app/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../app/navigation")>();
  return { ...actual, useNavigate: () => vi.fn() };
});
vi.mock("../patient-actions/DoctorAccessPanel", () => ({
  DoctorAccessPanel: () => null,
}));

function Harness({ children }: PropsWithChildren) {
  return (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {children}
    </QueryClientProvider>
  );
}

function renderAs(role: ClinicRole, data: Patient = patient) {
  session = { userClinicId: "membership-1", clinicRole: role, isAdmin: false };
  requestMock = vi.fn().mockResolvedValue(data);
  render(<EditPatientPage patientId={data.id} />, { wrapper: Harness });
}

describe("EditPatientPage", () => {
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

  it("não oferece agendar consulta para paciente inativo", async () => {
    renderAs("Secretary", { ...patient, isActive: false });

    expect(await screen.findByRole("link", { name: "Receitas" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Agendar consulta" })).not.toBeInTheDocument();
  });
});
