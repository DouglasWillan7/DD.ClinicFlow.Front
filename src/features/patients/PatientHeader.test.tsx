import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PatientDemographic } from "../../api/types";
import { PatientHeader } from "./PatientHeader";

const { requestBlobMock } = vi.hoisted(() => ({ requestBlobMock: vi.fn() }));

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({ requestBlob: requestBlobMock }),
}));
vi.mock("../../app/navigation", () => ({
  useNavigate: () => vi.fn(),
  Link: ({
    to,
    children,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

const patient: PatientDemographic = {
  id: "patient-1",
  name: "Marina Oliveira",
  phone: "+5511999990000",
  birthDate: "1990-05-20",
  isActive: true,
};

function renderHeader(data: PatientDemographic) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PatientHeader patient={data} activeSection="overview" />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  requestBlobMock.mockReset();
  requestBlobMock.mockResolvedValue(new Blob(["foto"], { type: "image/jpeg" }));
});

test("paciente sem foto aparece só com as iniciais, sem pedir imagem à API", () => {
  renderHeader(patient);

  expect(screen.getByText("MO")).toBeVisible();
  expect(screen.queryByRole("button", { name: /Ampliar a foto/ })).not.toBeInTheDocument();
  expect(requestBlobMock).not.toHaveBeenCalled();
});

test("paciente com foto mostra a foto no lugar das iniciais e amplia ao clicar", async () => {
  const user = userEvent.setup();
  renderHeader({ ...patient, photoUpdatedAtUtc: "2026-12-01T10:00:00Z" });

  const avatar = await screen.findByRole("button", { name: "Ampliar a foto de Marina Oliveira" });
  expect(requestBlobMock).toHaveBeenCalledWith("/patients/patient-1/photo");
  expect(screen.queryByText("MO")).not.toBeInTheDocument();

  await user.click(avatar);

  expect(
    within(screen.getByRole("dialog")).getByRole("img", { name: "Foto de Marina Oliveira" }),
  ).toBeVisible();
});

test("se a foto não carregar, ficam as iniciais", async () => {
  requestBlobMock.mockRejectedValue(new Error("falha de rede"));
  renderHeader({ ...patient, photoUpdatedAtUtc: "2026-12-01T10:00:00Z" });

  await vi.waitFor(() => expect(requestBlobMock).toHaveBeenCalled());
  expect(screen.getByText("MO")).toBeVisible();
  expect(screen.queryByRole("button", { name: /Ampliar a foto/ })).not.toBeInTheDocument();
});
