import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ImageOff } from "lucide-react";
import { useState } from "react";
import { ApiError } from "../../api/client";
import type {
  ExistingPatientPreview,
  Patient,
  PatientDemographic,
  PatientDocumentLookup,
} from "../../api/types";
import { arrivalNotice } from "../../app/arrivalNotice";
import { useNavigate, useSearchParams } from "../../app/navigation";
import { useAuth } from "../../auth/AuthProvider";
import { documentTypesFor } from "../../auth/documentIdentity";
import { can } from "../../auth/permissions";
import { Button } from "../../components/Button";
import { ContextBar } from "../../components/ContextBar";
import { InlineError } from "../../components/Feedback";
import { FormActions, FormSection } from "../../components/FormSection";
import { patientPhotoPath, uploadPhoto } from "../../components/usePhoto";
import { ExistingPatientConfirmation } from "./ExistingPatientConfirmation";
import { PatientDocumentStep } from "./PatientDocumentStep";
import { PatientRegistrationForm } from "./PatientRegistrationForm";
import {
  emptyPatientDocument,
  emptyPatientForm,
  getSafeReturnTo,
  toPatientDocumentPayload,
  toPatientPayload,
  type PatientDocumentValue,
  type PatientFormValue,
} from "./patientForm";
import { formatPatientDocument } from "./patientFormatters";
import registrationStyles from "./PatientRegistrationForm.module.css";
import styles from "./PatientsPage.module.css";

/**
 * O cadastro começa pelo documento. A consulta decide o caminho: pessoa nova segue
 * o formulário completo; pessoa que já existe no ClinicFlow é só confirmada e
 * vinculada a esta clínica; quem já é paciente daqui não é cadastrado de novo.
 */
type Phase =
  | { kind: "document" }
  | { kind: "register"; document: PatientDocumentValue }
  | { kind: "confirm"; document: PatientDocumentValue; patient: ExistingPatientPreview }
  // O cadastro foi gravado e só a foto não chegou: a pessoa reenvia ou segue sem ela.
  | { kind: "photo-failed"; patient: Patient; photo: Blob };

function errorMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

function documentLabel(document: PatientDocumentValue) {
  const type =
    documentTypesFor(document.documentCountryCode).find(
      (item) => item.code === document.documentType,
    )?.label ?? document.documentType;
  return `${type} ${formatPatientDocument(
    document.documentCountryCode,
    document.documentType,
    document.document,
  )}`;
}

export function NewPatientPage() {
  const { request, session } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const returnTo = getSafeReturnTo(params.get("returnTo"));
  // A busca global manda o termo digitado em `?nome=` quando não achou ninguém.
  const suggestedName = (params.get("nome") ?? "").trim().slice(0, 120);
  const [phase, setPhase] = useState<Phase>({ kind: "document" });
  const [lastDocument, setLastDocument] = useState<PatientDocumentValue>(emptyPatientDocument);
  const [alreadyLinkedId, setAlreadyLinkedId] = useState<string | null>(null);

  /**
   * Mesmo destino para o cadastro novo e para o vínculo de um paciente existente. De volta à
   * lista, leva o aviso de sucesso, como "Integrante adicionado." em Equipe; o agendamento
   * que pediu o cadastro já mostra o paciente escolhido.
   */
  function finish(patientId: string, notice = "Paciente cadastrado.") {
    void queryClient.invalidateQueries({ queryKey: ["patients"] });
    if (returnTo === "/app/pacientes") {
      navigate(returnTo, arrivalNotice(notice));
      return;
    }
    const separator = returnTo.indexOf("?");
    const pathname = separator < 0 ? returnTo : returnTo.slice(0, separator);
    const returnParams = new URLSearchParams(
      separator < 0 ? "" : returnTo.slice(separator + 1),
    );
    returnParams.set("patientId", patientId);
    navigate(`${pathname}?${returnParams.toString()}`);
  }

  const lookup = useMutation({
    mutationFn: (document: PatientDocumentValue) =>
      request<PatientDocumentLookup>("/patients/lookup", {
        method: "POST",
        body: JSON.stringify(toPatientDocumentPayload(document)),
      }),
    onSuccess: (result, document) => {
      setLastDocument(document);
      if (result.status === "Found" && result.patient) {
        setAlreadyLinkedId(null);
        setPhase({ kind: "confirm", document, patient: result.patient });
        return;
      }
      if (result.status === "AlreadyLinked" && result.patientId) {
        setAlreadyLinkedId(result.patientId);
        setPhase({ kind: "document" });
        return;
      }
      setAlreadyLinkedId(null);
      setPhase({ kind: "register", document });
    },
  });

  const create = useMutation({
    mutationFn: async ({ values, photo }: { values: PatientFormValue; photo?: Blob }) => {
      const patient = await request<Patient>("/patients", {
        method: "POST",
        body: JSON.stringify(toPatientPayload(values)),
      });
      if (!photo) return { patient, photoSaved: true };
      // A foto vai depois do cadastro, que é o que dá a ela um paciente. Se ela falhar o
      // cadastro continua válido: repetir o envio inteiro criaria um documento duplicado.
      try {
        await uploadPhoto(request, patientPhotoPath(patient.id), photo);
        return { patient, photoSaved: true };
      } catch {
        return { patient, photoSaved: false };
      }
    },
    onSuccess: ({ patient, photoSaved }, { photo }) => {
      if (photoSaved || !photo) {
        finish(patient.id);
        return;
      }
      void queryClient.invalidateQueries({ queryKey: ["patients"] });
      setPhase({ kind: "photo-failed", patient, photo });
    },
    onError: (error, { values }) => {
      // Alguém cadastrou o mesmo documento entre a consulta e o envio: consultar de
      // novo leva à confirmação do cadastro que agora existe.
      if (error instanceof ApiError && error.status === 409) {
        lookup.mutate({
          documentCountryCode: values.documentCountryCode,
          documentType: values.documentType,
          document: values.document,
        });
      }
    },
  });

  const link = useMutation({
    mutationFn: (document: PatientDocumentValue) =>
      request<PatientDemographic>("/patients/clinic-link", {
        method: "POST",
        body: JSON.stringify(toPatientDocumentPayload(document)),
      }),
    onSuccess: (patient) => finish(patient.id, "Paciente vinculado a esta clínica."),
  });

  const retryPhoto = useMutation({
    mutationFn: ({ patient, photo }: { patient: Patient; photo: Blob }) =>
      uploadPhoto(request, patientPhotoPath(patient.id), photo),
    onSuccess: (_, { patient }) => finish(patient.id),
  });

  function backToDocument() {
    lookup.reset();
    create.reset();
    link.reset();
    setAlreadyLinkedId(null);
    setPhase({ kind: "document" });
  }

  function openLinkedPatient(patientId: string) {
    if (returnTo !== "/app/pacientes") {
      finish(patientId);
      return;
    }
    // Só quem lê o prontuário tem a ficha como destino; os demais vão ao cadastro.
    navigate(
      `/app/pacientes/${encodeURIComponent(patientId)}${
        can(session, "ReadClinicalRecord") ? "" : "/editar"
      }`,
    );
  }

  // Mesmo molde de "Novo integrante" e das telas de edição: o título na linha de contexto, o
  // formulário em seções e as ações presas ao pé da tela. A consulta do documento vem antes
  // porque é ela que decide entre cadastrar, vincular ou abrir quem já é paciente daqui.
  return (
    <div className={styles.editContent}>
      <ContextBar
        currentAs="h1"
        back={{ label: "Voltar sem cadastrar", onClick: () => navigate(returnTo) }}
        crumbs={[{ label: "Pacientes", to: "/app/pacientes" }, { label: "Novo paciente" }]}
      />
      {phase.kind === "document" ? (
        <PatientDocumentStep
          initialValue={lastDocument}
          onSubmit={(document) => lookup.mutate(document)}
          onCancel={() => navigate(returnTo)}
          onChange={() => {
            if (alreadyLinkedId) setAlreadyLinkedId(null);
            if (lookup.isError) lookup.reset();
          }}
          pending={lookup.isPending}
          serverError={
            lookup.isError
              ? errorMessage(lookup.error, "Não foi possível consultar o documento.")
              : null
          }
          notice={
            alreadyLinkedId ? (
              <div className={registrationStyles.lockedDocument} role="status">
                <p className={registrationStyles.note}>
                  Este documento já é de um paciente desta clínica. Não é preciso cadastrar de novo.
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => openLinkedPatient(alreadyLinkedId)}
                >
                  {returnTo === "/app/pacientes" ? "Abrir cadastro" : "Usar este paciente"}
                </Button>
              </div>
            ) : null
          }
        />
      ) : null}

      {phase.kind === "register" ? (
        <PatientRegistrationForm
          initialValue={{ ...emptyPatientForm, ...phase.document, name: suggestedName }}
          onSubmit={(values, photo) => create.mutate({ values, photo })}
          onCancel={() => navigate(returnTo)}
          onResetServerError={create.reset}
          pending={create.isPending || lookup.isPending}
          serverError={
            create.isError
              ? errorMessage(create.error, "Não foi possível cadastrar o paciente.")
              : null
          }
          documentLocked
          onChangeDocument={backToDocument}
        />
      ) : null}

      {phase.kind === "photo-failed" ? (
        <div className={styles.sectionedForm}>
          <FormSection
            id="photo-failed"
            marker={<ImageOff />}
            title="Paciente cadastrado, mas a foto não foi salva"
            description={`O cadastro de ${phase.patient.name} está gravado. Só a foto não chegou: envie de novo agora ou siga sem ela e inclua depois, em Editar cadastro.`}
          />
          {retryPhoto.isError ? (
            <InlineError>
              {errorMessage(retryPhoto.error, "Não foi possível enviar a foto.")}
            </InlineError>
          ) : null}
          <FormActions>
            <Button
              type="button"
              variant="secondary"
              disabled={retryPhoto.isPending}
              onClick={() => finish(phase.patient.id)}
            >
              Continuar sem a foto
            </Button>
            <Button
              type="button"
              loading={retryPhoto.isPending}
              loadingLabel="Enviando a foto…"
              onClick={() => retryPhoto.mutate({ patient: phase.patient, photo: phase.photo })}
            >
              Enviar a foto de novo
            </Button>
          </FormActions>
        </div>
      ) : null}

      {phase.kind === "confirm" ? (
        <ExistingPatientConfirmation
          patient={phase.patient}
          documentLabel={documentLabel(phase.document)}
          onConfirm={() => link.mutate(phase.document)}
          onBack={backToDocument}
          onCancel={() => navigate(returnTo)}
          pending={link.isPending}
          serverError={
            link.isError
              ? errorMessage(link.error, "Não foi possível vincular o paciente.")
              : null
          }
        />
      ) : null}
    </div>
  );
}
