import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { ApiError } from "../../api/client";
import type {
  ConsultationFees,
  ConsultationFeesApplyResult,
  HealthcarePlan,
  UserClinicHealthcarePlans,
} from "../../api/types";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { ErrorBlock, InlineError, LoadingBlock, SuccessNote } from "../../components/Feedback";
import { Field, SelectField } from "../../components/Field";
import {
  doctorHealthcarePlansKey,
  healthcarePlanCatalogKey,
} from "../clinic/healthcarePlanQueries";
import {
  type ConsultationFeesForm,
  consultationFeesKey,
  consultationFeesSchema,
  feePlanFields,
  feesFormDefaults,
  feesRequest,
  hasAnyFee,
} from "./consultationFees";
import styles from "./ConsultationFeesDialog.module.css";

/** Médico cuja tabela pode ser editada: o próprio, ou os da clínica para a administração. */
export interface FeeDoctorOption {
  userId: string;
  userClinicId: string;
  name: string;
}

function consultations(count: number) {
  return `${count} ${count === 1 ? "consulta" : "consultas"}`;
}

function messageOf(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

/**
 * Tabela de valores de um médico: a consulta particular e um valor por convênio.
 * O valor é copiado para a consulta na conclusão; "Aplicar" leva a tabela atual às
 * consultas realizadas que ficaram sem valor (as anteriores à tabela, por exemplo).
 */
export function ConsultationFeesDialog({
  doctors,
  initialDoctorId,
  onClose,
}: {
  doctors: FeeDoctorOption[];
  /** Médico já escolhido na tela; sem ele a administração escolhe aqui. */
  initialDoctorId?: string;
  onClose(): void;
}) {
  const { request, session } = useAuth();
  const queryClient = useQueryClient();
  const formId = useId();
  const [doctorId, setDoctorId] = useState(
    () => initialDoctorId ?? (doctors.length === 1 ? doctors[0].userId : ""),
  );
  const [note, setNote] = useState<
    { kind: "saved" } | { kind: "applied"; applied: number; remaining: number } | null
  >(null);
  const doctor = doctors.find((option) => option.userId === doctorId);

  const fees = useQuery({
    queryKey: consultationFeesKey(doctorId),
    enabled: Boolean(doctor),
    queryFn: () => request<ConsultationFees>(`/doctors/${doctorId}/consultation-fees`),
  });
  const accepted = useQuery({
    queryKey: doctorHealthcarePlansKey(doctor?.userClinicId ?? ""),
    enabled: Boolean(doctor),
    queryFn: () =>
      request<UserClinicHealthcarePlans>(
        `/clinics/${session?.clinicId}/members/${doctor!.userClinicId}/healthcare-plans`,
      ),
  });
  const catalog = useQuery({
    queryKey: healthcarePlanCatalogKey,
    queryFn: () => request<HealthcarePlan[]>("/healthcare-plans"),
  });

  const fields = useMemo(
    () =>
      fees.data && accepted.data && catalog.data
        ? feePlanFields(accepted.data.healthcarePlanIds, fees.data, catalog.data)
        : null,
    [accepted.data, catalog.data, fees.data],
  );
  // `values` reinicia o formulário quando chegam os dados do médico escolhido ou
  // a tabela recém-salva; a referência só muda junto com eles.
  const values = useMemo(
    () => (fees.data && fields ? feesFormDefaults(fees.data, fields) : undefined),
    [fees.data, fields],
  );
  const form = useForm<ConsultationFeesForm>({
    resolver: zodResolver(consultationFeesSchema),
    defaultValues: { privateAmount: "", plans: {} },
    values,
  });
  const { errors, isDirty } = form.formState;

  const save = useMutation({
    mutationFn: (payload: ConsultationFeesForm) =>
      request<ConsultationFees>(`/doctors/${doctorId}/consultation-fees`, {
        method: "PUT",
        body: JSON.stringify(feesRequest(payload)),
      }),
    onMutate: () => setNote(null),
    onSuccess: (saved) => {
      queryClient.setQueryData(consultationFeesKey(doctorId), saved);
      // Mudar a tabela não mexe no que já tem valor, mas a contagem de "sem valor"
      // e os estados vazios da tela dependem dela.
      void queryClient.invalidateQueries({ queryKey: ["indicators"] });
      setNote({ kind: "saved" });
    },
  });
  const apply = useMutation({
    mutationFn: () =>
      request<ConsultationFeesApplyResult>(`/doctors/${doctorId}/consultation-fees/apply`, {
        method: "POST",
      }),
    onMutate: () => setNote(null),
    onSuccess: (result) => {
      queryClient.setQueryData<ConsultationFees>(consultationFeesKey(doctorId), (current) =>
        current ? { ...current, unpricedCompleted: result.unpricedCompleted } : current,
      );
      void queryClient.invalidateQueries({ queryKey: ["indicators"] });
      setNote({ kind: "applied", applied: result.applied, remaining: result.unpricedCompleted });
    },
  });

  const busy = save.isPending || apply.isPending;
  const loading = Boolean(doctor) && (fees.isLoading || accepted.isLoading || catalog.isLoading);
  const failed = fees.isError || accepted.isError || catalog.isError;
  const ready = Boolean(doctor && fees.data && fields && !failed);
  const unpriced = fees.data?.unpricedCompleted ?? 0;

  function chooseDoctor(nextId: string) {
    setDoctorId(nextId);
    setNote(null);
    save.reset();
    apply.reset();
  }

  return (
    <Dialog
      title="Valores da consulta"
      description="O valor é copiado para a consulta quando ela é concluída. Mudar a tabela não altera consultas que já têm valor."
      size="md"
      // O rodapé já tem "Fechar": dois botões com o mesmo nome confundem o leitor de tela.
      closeLabel={null}
      dismissible={!busy}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
            Fechar
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={!ready || apply.isPending}
            loading={save.isPending}
            loadingLabel="Salvando…"
          >
            Salvar valores
          </Button>
        </>
      }
    >
      <div className={styles.body}>
        {doctors.length > 1 ? (
          <SelectField
            label="Médico"
            name="fee-doctor"
            value={doctorId}
            disabled={busy}
            onChange={(event) => chooseDoctor(event.target.value)}
          >
            <option value="">Escolha um médico</option>
            {doctors.map((option) => (
              <option key={option.userId} value={option.userId}>
                {option.name}
              </option>
            ))}
          </SelectField>
        ) : null}

        {!doctor ? (
          <p className={styles.hint}>Escolha um médico para ver e definir os valores dele.</p>
        ) : loading ? (
          <LoadingBlock label="Carregando os valores…" />
        ) : !ready ? (
          <ErrorBlock
            message="Não foi possível carregar os valores deste médico."
            retry={() => {
              void fees.refetch();
              void accepted.refetch();
              void catalog.refetch();
            }}
          />
        ) : (
          <form
            id={formId}
            className={styles.form}
            noValidate
            onSubmit={form.handleSubmit((payload) => save.mutate(payload))}
          >
            <Field
              label="Consulta particular (R$)"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              error={errors.privateAmount?.message}
              {...form.register("privateAmount")}
            />

            {fields!.length ? (
              <fieldset className={styles.plans}>
                <legend>Convênios (R$ por consulta)</legend>
                {fields!.map((field) => (
                  <Field
                    key={field.id}
                    label={field.name}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0,00"
                    error={errors.plans?.[field.id]?.message}
                    {...form.register(`plans.${field.id}`)}
                  />
                ))}
              </fieldset>
            ) : (
              <p className={styles.hint}>Este médico não atende convênios nesta clínica.</p>
            )}

            {save.isError ? (
              <InlineError>
                {messageOf(save.error, "Não foi possível salvar os valores.")}
              </InlineError>
            ) : null}
            {note?.kind === "saved" ? (
              <SuccessNote>Valores salvos. Valem para as consultas concluídas a partir de agora.</SuccessNote>
            ) : null}

            {unpriced > 0 ? (
              <div className={styles.apply}>
                <p>
                  <strong>
                    {unpriced === 1
                      ? "1 consulta realizada está sem valor."
                      : `${unpriced} consultas realizadas estão sem valor.`}
                  </strong>{" "}
                  Aplicar grava nelas o valor desta tabela.
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isDirty || !hasAnyFee(fees.data!) || save.isPending}
                  loading={apply.isPending}
                  loadingLabel="Aplicando…"
                  onClick={() => apply.mutate()}
                >
                  {unpriced === 1
                    ? "Aplicar à consulta sem valor"
                    : `Aplicar às ${unpriced} consultas sem valor`}
                </Button>
                {isDirty ? <small>Salve os valores antes de aplicar.</small> : null}
              </div>
            ) : null}

            {apply.isError ? (
              <InlineError>
                {messageOf(apply.error, "Não foi possível aplicar os valores.")}
              </InlineError>
            ) : null}
            {note?.kind === "applied" ? (
              <SuccessNote>
                {note.applied === 0
                  ? "Nenhuma consulta recebeu valor: a tabela não tem o valor da origem delas."
                  : `Valor aplicado a ${consultations(note.applied)}.` +
                    (note.remaining > 0
                      ? ` ${consultations(note.remaining)} ${note.remaining === 1 ? "continua" : "continuam"} sem valor: a tabela não tem o valor da origem delas.`
                      : "")}
              </SuccessNote>
            ) : null}
          </form>
        )}
      </div>
    </Dialog>
  );
}
