import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { LockKeyhole, Pencil, Plus, Trash2, UsersRound } from "lucide-react";
import { useId, useState } from "react";
import type {
  ConsultationNote,
  ConsultationNoteVisibility,
  SaveConsultationNoteRequest,
} from "../../../api/types";
import { useAuth } from "../../../auth/AuthProvider";
import { Button } from "../../../components/Button";
import { InlineError } from "../../../components/Feedback";
import { StatusBadge } from "../../../components/StatusBadge";
import { formatDateTimeInZone, useClinicTimeZone } from "../../clinic/clinicTimeZone";
import {
  consultationKeys,
  noteVisibilityHints,
  noteVisibilityLabels,
} from "./consultationQueries";
import styles from "./ConsultationNotesPanel.module.css";

const visibilityOptions: ConsultationNoteVisibility[] = ["Public", "Private"];

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function VisibilityChoice({
  value,
  onChange,
}: {
  value: ConsultationNoteVisibility;
  onChange(value: ConsultationNoteVisibility): void;
}) {
  const name = useId();
  return (
    <fieldset className={styles.visibility}>
      <legend className="srOnly">Quem pode ver a nota</legend>
      {visibilityOptions.map((option) => {
        const Icon = option === "Public" ? UsersRound : LockKeyhole;
        return (
          <label key={option} className={styles.visibilityOption}>
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
            />
            <Icon size={17} aria-hidden="true" />
            <span>
              <strong>{noteVisibilityLabels[option]}</strong>
              <small>{noteVisibilityHints[option]}</small>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

export function NoteVisibilityBadge({ visibility }: { visibility: ConsultationNoteVisibility }) {
  return visibility === "Public" ? (
    <StatusBadge tone="info" icon={UsersRound}>{noteVisibilityLabels.Public}</StatusBadge>
  ) : (
    <StatusBadge tone="neutral" icon={LockKeyhole}>{noteVisibilityLabels.Private}</StatusBadge>
  );
}

export interface ConsultationNotesPanelProps {
  appointmentId: string;
  notes: ConsultationNote[];
  canAddNotes: boolean;
  /** Atendimento finalizado: a nota nova fica marcada como acrescentada depois e não muda mais. */
  completed: boolean;
  /** Nome do autor quando a nota é de outro médico; nas próprias, fica de fora. */
  authorLabel?: string | null;
  /** No atendimento a nota mais nova vem primeiro; no histórico, a ordem em que foram escritas. */
  order: "newest" | "oldest";
  /** No atendimento o campo de nova nota fica sempre aberto; no histórico, atrás de um botão. */
  composer: "open" | "collapsed";
  headingLevel?: "h2" | "h3";
  className?: string;
}

/**
 * Notas e observações de um atendimento. Pública entra no prontuário e outros médicos com acesso
 * ao paciente leem; privada só quem escreveu vê. O servidor já entrega só as notas que a pessoa
 * pode ler e diz, em `canEdit`, quais ela ainda pode alterar.
 */
export function ConsultationNotesPanel({
  appointmentId,
  notes,
  canAddNotes,
  completed,
  authorLabel,
  order,
  composer,
  headingLevel = "h2",
  className,
}: ConsultationNotesPanelProps) {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const timeZone = useClinicTimeZone();
  const headingId = useId();
  const draftId = useId();
  const Heading = headingLevel;
  const [composerOpen, setComposerOpen] = useState(composer === "open");
  const [draft, setDraft] = useState<SaveConsultationNoteRequest>({ text: "", visibility: "Public" });
  const [editing, setEditing] = useState<{ id: string; value: SaveConsultationNoteRequest } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: consultationKeys.record(appointmentId) });

  const add = useMutation({
    mutationFn: (body: SaveConsultationNoteRequest) =>
      request<ConsultationNote>(`/consultations/${appointmentId}/notes`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: async () => {
      // A visibilidade escolhida fica para a próxima nota: quem escreve várias privadas seguidas
      // não precisa trocar a opção a cada uma.
      setDraft((current) => ({ text: "", visibility: current.visibility }));
      if (composer === "collapsed") setComposerOpen(false);
      await refresh();
    },
  });

  const update = useMutation({
    mutationFn: ({ id, value }: { id: string; value: SaveConsultationNoteRequest }) =>
      request<ConsultationNote>(`/consultations/${appointmentId}/notes/${id}`, {
        method: "PUT",
        body: JSON.stringify(value),
      }),
    onSuccess: async () => {
      setEditing(null);
      await refresh();
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) =>
      request<void>(`/consultations/${appointmentId}/notes/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      setDeletingId(null);
      await refresh();
    },
  });

  const ordered = [...notes].sort((left, right) => {
    const difference = new Date(left.createdAtUtc).getTime() - new Date(right.createdAtUtc).getTime();
    return order === "newest" ? -difference : difference;
  });

  function noteTime(note: ConsultationNote) {
    if (note.addedAfterCompletion) {
      const when = formatDateTimeInZone(note.createdAtUtc, timeZone, { dateStyle: "short", timeStyle: "short" });
      return when ? `Acrescentada em ${when.replace(", ", " às ")}` : "Acrescentada depois do atendimento";
    }
    return formatDateTimeInZone(note.createdAtUtc, timeZone, { timeStyle: "short" }) ?? "";
  }

  const composerBlock = canAddNotes ? (
    composerOpen ? (
      <form
        className={styles.composer}
        onSubmit={(event) => {
          event.preventDefault();
          if (!draft.text.trim() || add.isPending) return;
          add.mutate({ text: draft.text.trim(), visibility: draft.visibility });
        }}
      >
        <div className={styles.field}>
          <label htmlFor={draftId}>Nova nota</label>
          <textarea
            id={draftId}
            rows={3}
            value={draft.text}
            placeholder="Escreva uma nota ou observação"
            onChange={(event) => setDraft((current) => ({ ...current, text: event.target.value }))}
          />
        </div>
        <VisibilityChoice
          value={draft.visibility}
          onChange={(visibility) => setDraft((current) => ({ ...current, visibility }))}
        />
        {completed ? (
          <p className={styles.hint}>
            O atendimento já foi finalizado: a nota nova fica com data e hora e não pode ser
            editada depois.
          </p>
        ) : null}
        {add.isError ? (
          <InlineError>{errorMessage(add.error, "Não foi possível adicionar a nota.")}</InlineError>
        ) : null}
        <div className={styles.composerActions}>
          {composer === "collapsed" ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setComposerOpen(false);
                add.reset();
              }}
            >
              Cancelar
            </Button>
          ) : null}
          <Button type="submit" disabled={!draft.text.trim()} loading={add.isPending}>
            <Plus size={17} aria-hidden="true" />
            Adicionar nota
          </Button>
        </div>
      </form>
    ) : (
      <div>
        <Button type="button" variant="secondary" onClick={() => setComposerOpen(true)}>
          <Plus size={17} aria-hidden="true" />
          Adicionar nota
        </Button>
      </div>
    )
  ) : null;

  return (
    <section className={clsx(styles.panel, className)} aria-labelledby={headingId}>
      <div className={styles.heading}>
        <Heading id={headingId}>Notas e observações</Heading>
        <span className={styles.count}>{notes.length}</span>
      </div>

      {composer === "open" ? composerBlock : null}

      {ordered.length === 0 ? (
        <p className={styles.empty}>
          {composer === "open"
            ? "As notas que você adicionar aparecem aqui, com o horário."
            : canAddNotes || !authorLabel
              ? "Nenhuma nota neste atendimento."
              : "Nenhuma nota pública neste atendimento."}
        </p>
      ) : (
        <ul className={styles.notes} aria-label="Notas do atendimento">
          {ordered.map((note) => {
            const isEditing = editing?.id === note.id;
            return (
              <li key={note.id} className={styles.note}>
                {isEditing && editing ? (
                  <form
                    className={styles.composer}
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (!editing.value.text.trim() || update.isPending) return;
                      update.mutate({ id: note.id, value: { ...editing.value, text: editing.value.text.trim() } });
                    }}
                  >
                    <div className={styles.field}>
                      <label htmlFor={`${draftId}-edit`}>Editar nota</label>
                      <textarea
                        id={`${draftId}-edit`}
                        rows={3}
                        value={editing.value.text}
                        onChange={(event) =>
                          setEditing({ id: note.id, value: { ...editing.value, text: event.target.value } })}
                      />
                    </div>
                    <VisibilityChoice
                      value={editing.value.visibility}
                      onChange={(visibility) =>
                        setEditing({ id: note.id, value: { ...editing.value, visibility } })}
                    />
                    {update.isError ? (
                      <InlineError>{errorMessage(update.error, "Não foi possível salvar a nota.")}</InlineError>
                    ) : null}
                    <div className={styles.composerActions}>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          setEditing(null);
                          update.reset();
                        }}
                      >
                        Cancelar
                      </Button>
                      <Button type="submit" disabled={!editing.value.text.trim()} loading={update.isPending}>
                        Salvar nota
                      </Button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className={styles.meta}>
                      <NoteVisibilityBadge visibility={note.visibility} />
                      <span>
                        {noteTime(note)}
                        {note.updatedAtUtc ? " · editada" : ""}
                        {authorLabel ? ` · ${authorLabel}` : ""}
                      </span>
                    </div>
                    <p className={styles.text}>{note.text}</p>
                    {note.canEdit ? (
                      deletingId === note.id ? (
                        <div className={styles.confirm} role="alert">
                          <span>Excluir esta nota?</span>
                          <Button type="button" variant="ghost" onClick={() => { setDeletingId(null); remove.reset(); }}>
                            Cancelar
                          </Button>
                          <Button
                            type="button"
                            variant="danger"
                            loading={remove.isPending}
                            onClick={() => remove.mutate(note.id)}
                          >
                            Excluir
                          </Button>
                          {remove.isError ? (
                            <InlineError>{errorMessage(remove.error, "Não foi possível excluir a nota.")}</InlineError>
                          ) : null}
                        </div>
                      ) : (
                        <div className={styles.noteActions}>
                          <Button
                            type="button"
                            variant="ghost"
                            aria-label="Editar nota"
                            onClick={() => {
                              setDeletingId(null);
                              update.reset();
                              setEditing({ id: note.id, value: { text: note.text, visibility: note.visibility } });
                            }}
                          >
                            <Pencil size={15} aria-hidden="true" />
                            Editar
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            aria-label="Excluir nota"
                            onClick={() => {
                              setEditing(null);
                              remove.reset();
                              setDeletingId(note.id);
                            }}
                          >
                            <Trash2 size={15} aria-hidden="true" />
                            Excluir
                          </Button>
                        </div>
                      )
                    ) : null}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {composer === "collapsed" ? composerBlock : null}
    </section>
  );
}
