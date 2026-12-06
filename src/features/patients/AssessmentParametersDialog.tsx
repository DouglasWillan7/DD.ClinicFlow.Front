import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil, Plus, Trash2 } from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import { ApiError } from "../../api/client";
import type {
  AssessmentParameter,
  AssessmentParameterSet,
  SaveAssessmentParameterPayload,
} from "../../api/types";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { Field, SelectField } from "../../components/Field";
import { InfoTip } from "../../components/InfoTip";
import {
  allParameters,
  assessmentParametersKey,
  draftFromParameter,
  emptyParameterDraft,
  favorableOptions,
  isFormOnly,
  moveItem,
  originLabel,
  parameterColors,
  parameterLimits,
  parseParameterDraft,
  unitSuggestions,
  type ParameterDraft,
  type ParameterDraftErrors,
} from "./assessmentParameters";
import page from "./PatientAssessmentsPage.module.css";
import styles from "./AssessmentParametersDialog.module.css";

type View = { name: "list" } | { name: "form"; editing: AssessmentParameter | null };

/** Onde o foco deve cair depois que a lista é redesenhada com a resposta da API. */
type FocusTarget = { parameterId: string; action: string } | { create: true } | null;

const PATH = "/assessments/parameters";

/**
 * A lista de parâmetros do médico. Cada ação grava na hora e a API devolve a lista inteira,
 * que substitui a do cache: a tabela e o formulário atrás do diálogo já mudam junto.
 */
export function AssessmentParametersDialog({
  set,
  onClose,
}: {
  set: AssessmentParameterSet;
  onClose(): void;
}) {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>({ name: "list" });
  const listRef = useRef<HTMLDivElement>(null);
  const focusAfter = useRef<FocusTarget>(null);

  const save = useMutation({
    mutationFn: (call: { path: string; method: "PUT" | "POST" | "DELETE"; body?: unknown }) =>
      request<AssessmentParameterSet>(call.path, {
        method: call.method,
        body: call.body === undefined ? undefined : JSON.stringify(call.body),
      }),
    onSuccess: (next) => {
      queryClient.setQueryData(assessmentParametersKey, next);
    },
  });

  // O botão acionado muda de lugar (ou some) quando a lista volta; o foco o acompanha.
  useEffect(() => {
    const target = focusAfter.current;
    const root = listRef.current;
    if (!target || !root || view.name !== "list") return;
    focusAfter.current = null;
    const element =
      "create" in target
        ? root.querySelector<HTMLElement>("[data-create]")
        : (root.querySelector<HTMLElement>(
            `[data-parameter="${target.parameterId}"][data-action="${target.action}"]:not(:disabled)`,
          ) ?? root.querySelector<HTMLElement>(`[data-parameter="${target.parameterId}"]:not(:disabled)`));
    (element ?? root.querySelector<HTMLElement>("[data-create]"))?.focus();
  }, [set, view]);

  const colors = useMemo(() => parameterColors(allParameters(set)), [set]);
  const groups = useMemo(() => {
    const byGroup = new Map<string, AssessmentParameter[]>();
    for (const parameter of set.suggestions) {
      const name = parameter.group ?? "Outras";
      byGroup.set(name, [...(byGroup.get(name) ?? []), parameter]);
    }
    return [...byGroup.entries()];
  }, [set.suggestions]);

  function replace(inUse: AssessmentParameter[], hidden: AssessmentParameter[], focus: FocusTarget) {
    if (save.isPending) return;
    focusAfter.current = focus;
    save.mutate({
      path: PATH,
      method: "PUT",
      body: { inUse: inUse.map((p) => p.id), hidden: hidden.map((p) => p.id) },
    });
  }

  function without(list: AssessmentParameter[], parameter: AssessmentParameter) {
    return list.filter((item) => item.id !== parameter.id);
  }

  function remove(parameter: AssessmentParameter) {
    if (parameter.origin === "Custom") {
      if (save.isPending) return;
      focusAfter.current = { create: true };
      save.mutate({ path: `${PATH}/${parameter.id}`, method: "DELETE" });
      return;
    }
    // Sugestão não é apagada: sai da lista e volta a aparecer em "Adicionar".
    replace(without(set.inUse, parameter), without(set.hidden, parameter), { create: true });
  }

  if (view.name === "form") {
    return (
      <ParameterForm
        key={view.editing?.id ?? "novo"}
        editing={view.editing}
        taken={[...set.inUse, ...set.hidden, ...set.suggestions]
          .filter((parameter) => parameter.id !== view.editing?.id)
          .map((parameter) => parameter.name)}
        pending={save.isPending}
        serverError={save.isError ? errorMessage(save.error) : null}
        onCancel={() => {
          save.reset();
          focusAfter.current = view.editing
            ? { parameterId: view.editing.id, action: "edit" }
            : { create: true };
          setView({ name: "list" });
        }}
        onSubmit={(payload) => {
          const editing = view.editing;
          focusAfter.current = editing ? { parameterId: editing.id, action: "edit" } : { create: true };
          save.mutate(
            editing
              ? { path: `${PATH}/${editing.id}`, method: "PUT", body: payload }
              : { path: PATH, method: "POST", body: payload },
            { onSuccess: () => setView({ name: "list" }) },
          );
        }}
      />
    );
  }

  function row(parameter: AssessmentParameter, index: number, isHidden: boolean) {
    const removable = parameter.origin !== "Default" && !parameter.hasMeasurements;
    const removeLabel = parameter.origin === "Custom" ? "Excluir" : "Remover da lista";
    const dotStyle = {
      "--metric-color": isHidden ? "var(--color-text-disabled)" : colors.get(parameter.id),
    } as CSSProperties;

    return (
      <li key={parameter.id} className={styles.row}>
        {isHidden ? null : (
          <span className={styles.move}>
            <IconButton
              label={`Subir ${parameter.name}`}
              parameterId={parameter.id}
              action="up"
              disabled={index === 0}
              onClick={() =>
                replace(moveItem(set.inUse, index, -1), set.hidden, {
                  parameterId: parameter.id,
                  action: "up",
                })
              }
            >
              <ArrowUp size={16} aria-hidden="true" />
            </IconButton>
            <IconButton
              label={`Descer ${parameter.name}`}
              parameterId={parameter.id}
              action="down"
              disabled={index === set.inUse.length - 1}
              onClick={() =>
                replace(moveItem(set.inUse, index, 1), set.hidden, {
                  parameterId: parameter.id,
                  action: "down",
                })
              }
            >
              <ArrowDown size={16} aria-hidden="true" />
            </IconButton>
          </span>
        )}

        <span className={styles.info}>
          <span className={styles.dot} style={dotStyle} aria-hidden="true" />
          <span className={styles.name}>
            <b>
              {parameter.name}
              {parameter.unit ? <small>{parameter.unit}</small> : null}
            </b>
            <small>
              {originLabel(parameter)}
              {isHidden && parameter.hasMeasurements && !isFormOnly(parameter)
                ? " · tem medições guardadas"
                : ""}
            </small>
          </span>
        </span>

        <span className={styles.actions}>
          {parameter.origin === "Custom" ? (
            <IconButton
              label={`Editar ${parameter.name}`}
              parameterId={parameter.id}
              action="edit"
              onClick={() => {
                save.reset();
                setView({ name: "form", editing: parameter });
              }}
            >
              <Pencil size={16} aria-hidden="true" />
            </IconButton>
          ) : null}
          {removable ? (
            <IconButton
              label={`${removeLabel} ${parameter.name}`}
              parameterId={parameter.id}
              action="remove"
              danger
              onClick={() => remove(parameter)}
            >
              <Trash2 size={16} aria-hidden="true" />
            </IconButton>
          ) : null}
          {isHidden ? (
            <IconButton
              label={`Voltar a usar ${parameter.name}`}
              parameterId={parameter.id}
              action="show"
              onClick={() =>
                replace([...set.inUse, parameter], without(set.hidden, parameter), {
                  parameterId: parameter.id,
                  action: "hide",
                })
              }
            >
              <Eye size={16} aria-hidden="true" />
            </IconButton>
          ) : (
            <IconButton
              label={`Ocultar ${parameter.name}`}
              parameterId={parameter.id}
              action="hide"
              onClick={() =>
                replace(without(set.inUse, parameter), [...set.hidden, parameter], {
                  parameterId: parameter.id,
                  action: "show",
                })
              }
            >
              <EyeOff size={16} aria-hidden="true" />
            </IconButton>
          )}
        </span>
      </li>
    );
  }

  return (
    <Dialog
      size="lg"
      title="Parâmetros da avaliação"
      description="Escolha o que você acompanha. A ordem daqui é a das colunas e dos campos, e vale para todos os seus pacientes nesta clínica."
      closeLabel="Fechar parâmetros"
      onClose={onClose}
      footer={
        <Button type="button" onClick={onClose}>
          Concluir
        </Button>
      }
    >
      <div ref={listRef} className={styles.sections} aria-busy={save.isPending}>
        {save.isError ? (
          <p className={page.formError} role="alert">
            {errorMessage(save.error)}
          </p>
        ) : null}

        <section className={styles.section} aria-labelledby="parametros-em-uso">
          <h3 id="parametros-em-uso" className={styles.sectionTitle}>
            Em uso <span>{set.inUse.length}</span>
          </h3>
          <ul className={styles.list}>
            {set.inUse.map((parameter, index) => row(parameter, index, false))}
          </ul>
        </section>

        {set.hidden.length > 0 ? (
          <section className={styles.section} aria-labelledby="parametros-ocultos">
            <h3 id="parametros-ocultos" className={styles.sectionTitle}>
              Ocultos <span>{set.hidden.length}</span>
            </h3>
            <p className={styles.sectionHint}>
              Saem do formulário e da tabela. As medições já registradas continuam guardadas.
            </p>
            <ul className={styles.list}>
              {set.hidden.map((parameter, index) => row(parameter, index, true))}
            </ul>
          </section>
        ) : null}

        <section className={styles.section} aria-labelledby="parametros-adicionar">
          <h3 id="parametros-adicionar" className={styles.sectionTitle}>
            Adicionar
          </h3>
          {groups.map(([group, parameters]) => (
            <div key={group} className={styles.group}>
              <p className={styles.groupLabel}>{group}</p>
              <div className={page.chips}>
                {parameters.map((parameter) => (
                  <button
                    key={parameter.id}
                    type="button"
                    className={clsx(page.chip, styles.suggestion)}
                    data-parameter={parameter.id}
                    data-action="add"
                    aria-label={`Adicionar ${parameter.name}`}
                    onClick={() =>
                      replace([...set.inUse, parameter], set.hidden, {
                        parameterId: parameter.id,
                        action: "hide",
                      })
                    }
                  >
                    <Plus size={15} aria-hidden="true" />
                    {parameter.name}
                    {parameter.unit ? <small>{parameter.unit}</small> : null}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div>
            <Button
              type="button"
              variant="secondary"
              data-create
              onClick={() => {
                save.reset();
                setView({ name: "form", editing: null });
              }}
            >
              <Plus size={17} aria-hidden="true" />
              Criar parâmetro
            </Button>
          </div>
        </section>
      </div>
    </Dialog>
  );
}

function errorMessage(error: unknown) {
  return error instanceof ApiError
    ? error.message
    : "Não foi possível salvar os parâmetros. Tente de novo.";
}

function IconButton({
  label,
  parameterId,
  action,
  danger = false,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  parameterId: string;
  action: string;
  danger?: boolean;
  disabled?: boolean;
  onClick(): void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className={clsx(styles.iconButton, danger && styles.danger)}
      aria-label={label}
      title={label}
      data-parameter={parameterId}
      data-action={action}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

const decimalOptions = [
  { value: 0, label: "Nenhuma (120)" },
  { value: 1, label: "Uma (84,5)" },
  { value: 2, label: "Duas (3,25)" },
];

function ParameterForm({
  editing,
  taken,
  pending,
  serverError,
  onCancel,
  onSubmit,
}: {
  editing: AssessmentParameter | null;
  /** Nomes que já estão na lista do médico, fora o do parâmetro em edição. */
  taken: string[];
  pending: boolean;
  serverError: string | null;
  onCancel(): void;
  onSubmit(payload: SaveAssessmentParameterPayload): void;
}) {
  const formId = useId();
  const unitListId = useId();
  const favorableId = useId();
  const [draft, setDraft] = useState<ParameterDraft>(() =>
    editing ? draftFromParameter(editing) : emptyParameterDraft,
  );
  const [errors, setErrors] = useState<ParameterDraftErrors>({});
  // Com medição registrada, trocar unidade ou casas mudaria o sentido dos valores antigos.
  const locked = Boolean(editing?.hasMeasurements);
  const lockedHint = locked
    ? "Este parâmetro já tem medições. Trocar a unidade ou as casas decimais mudaria o sentido dos valores antigos; se precisar, crie um novo parâmetro."
    : undefined;

  function change<K extends keyof ParameterDraft>(field: K, value: ParameterDraft[K]) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const result = parseParameterDraft(draft, taken);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    onSubmit(result.payload);
  }

  return (
    <Dialog
      size="lg"
      title={editing ? "Editar parâmetro" : "Novo parâmetro"}
      description={
        editing
          ? "O nome muda em todo o histórico."
          : "Entra no fim da lista em uso; depois é só reordenar."
      }
      closeLabel="Voltar para a lista de parâmetros"
      onClose={onCancel}
      dismissible={!pending}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onCancel} disabled={pending}>
            Cancelar
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            Salvar parâmetro
          </Button>
        </>
      }
    >
      <form id={formId} className={styles.form} onSubmit={handleSubmit} noValidate>
        <Field
          className={styles.wide}
          label="Nome"
          name="parametro-nome"
          autoFocus
          autoComplete="off"
          maxLength={parameterLimits.name}
          placeholder="Ex.: Pressão sistólica"
          value={draft.name}
          error={errors.name}
          onChange={(event) => change("name", event.target.value)}
        />
        <Field
          label="Unidade"
          name="parametro-unidade"
          autoComplete="off"
          maxLength={parameterLimits.unit}
          list={unitListId}
          placeholder="Ex.: mmHg"
          value={draft.unit}
          disabled={locked}
          error={errors.unit}
          hint={lockedHint}
          hintAs="tooltip"
          onChange={(event) => change("unit", event.target.value)}
        />
        <datalist id={unitListId}>
          {unitSuggestions.map((unit) => (
            <option key={unit} value={unit} />
          ))}
        </datalist>
        <SelectField
          label="Casas decimais"
          name="parametro-casas"
          value={draft.decimals}
          disabled={locked}
          onChange={(event) => change("decimals", Number(event.target.value))}
        >
          {decimalOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </SelectField>
        <Field
          label="Valor mínimo aceito"
          name="parametro-minimo"
          inputMode="decimal"
          autoComplete="off"
          placeholder="Opcional"
          value={draft.min}
          aria-invalid={Boolean(errors.range)}
          hint="Opcional. Só barra erro de digitação, como 380 no lugar de 38. Não é faixa de referência clínica."
          hintAs="tooltip"
          onChange={(event) => change("min", event.target.value)}
        />
        <Field
          label="Valor máximo aceito"
          name="parametro-maximo"
          inputMode="decimal"
          autoComplete="off"
          placeholder="Opcional"
          value={draft.max}
          error={errors.range}
          onChange={(event) => change("max", event.target.value)}
        />

        <div className={clsx(styles.wide, styles.favorable)}>
          <div className={styles.favorableLabel}>
            <span id={favorableId}>Variação favorável</span>
            <InfoTip id={`${favorableId}-dica`} label="Sobre a variação favorável">
              Define a cor da diferença para a avaliação anterior: verde quando evolui no sentido
              escolhido, vermelho no contrário. Em “Não indicar” ela fica cinza.
            </InfoTip>
          </div>
          <div className={clsx(page.segmented, styles.favorableOptions)} role="group" aria-labelledby={favorableId}>
            {favorableOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                className={clsx(page.segment, draft.favorable === option.value && page.segmentOn)}
                aria-pressed={draft.favorable === option.value}
                onClick={() => change("favorable", option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {serverError ? (
          <p className={clsx(page.formError, styles.wide)} role="alert">
            {serverError}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}
