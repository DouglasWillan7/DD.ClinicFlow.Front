import {
  Activity,
  ChevronRight,
  FileQuestion,
  FileText,
  FileUp,
  FlaskConical,
  HeartPulse,
  Image,
  LoaderCircle,
  Search,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import type {
  ExamCategory,
  ExamListFilters,
  PatientExamCapabilities,
  PatientExamPage,
  PatientExamSummary,
} from "../../../api/types";
import { Button } from "../../../components/Button";
import { FilterChips } from "../../../components/FilterChips";
import { fallbackTimeZone } from "../../clinic/clinicTimeZone";
import { examDocumentUnavailableMessage } from "./examDocument";
import { examStatusScopes, flattenExamPages, statusScopeOf, statusesForScope } from "./examList";
import { ExamStatusBadge } from "./ExamStatusBadge";
import styles from "./ExamListPanel.module.css";

const categoryOptions: ExamCategory[] = [
  "Não classificado", "Laboratório", "Imagem", "Endoscopia", "Cardiologia",
];
const categoryIcons: Record<ExamCategory, LucideIcon> = {
  "Não classificado": FileQuestion,
  Laboratório: FlaskConical,
  Imagem: Image,
  Endoscopia: Activity,
  Cardiologia: HeartPulse,
};

export interface ExamListPanelProps {
  pages: PatientExamPage[];
  capabilities: PatientExamCapabilities;
  filters: ExamListFilters;
  isLoading: boolean;
  error: Error | null;
  isFetchingNextPage: boolean;
  hasNextPage: boolean;
  onFiltersChange(filters: ExamListFilters): void;
  onSelect(examId: string): void;
  onLoadMore(): void;
  onRetry(): void;
  onAttach(): void;
  /**
   * Abre o PDF do exame direto da lista. O documento existe em qualquer estado, inclusive quando a
   * análise por IA falhou ou nem foi pedida, e não deve depender de entrar no detalhe.
   */
  onOpenDocument?(examId: string): Promise<void>;
  /** Fuso da clínica; as datas de atualização vêm em UTC. */
  timeZone?: string;
}

function ExamRow({
  exam,
  timeZone,
  openingDocument,
  onSelect,
  onOpenDocument,
}: {
  timeZone: string;
  exam: PatientExamSummary;
  openingDocument: boolean;
  onSelect(): void;
  onOpenDocument?(): void;
}) {
  const CategoryIcon = categoryIcons[exam.category];
  const date = new Intl.DateTimeFormat("pt-BR", { timeZone }).format(new Date(exam.updatedAtUtc));
  const nameId = `exam-row-name-${exam.id}`;
  return (
    // O clique em qualquer ponto da linha abre o exame; teclado e leitor de tela usam o botão do nome.
    <tr className={styles.row} onClick={onSelect}>
      <th scope="row" className={styles.nameCell}>
        <button type="button" id={nameId} className={styles.nameButton}>
          {exam.name}
        </button>
      </th>
      <td className={styles.categoryCell}>
        <span className={styles.category}>
          <CategoryIcon size={16} aria-hidden="true" />
          {exam.category}
        </span>
      </td>
      <td className={styles.dateCell}>{date}</td>
      <td className={styles.statusCell}>
        <ExamStatusBadge status={exam.status} />
      </td>
      <td className={styles.documentCell}>
        {exam.hasDocument && onOpenDocument ? (
          // O nome do exame entra como descrição, para o rótulo curto bastar em cada linha.
          <button
            type="button"
            className={styles.documentButton}
            aria-label="Abrir PDF"
            aria-describedby={nameId}
            aria-busy={openingDocument}
            title="Abrir PDF"
            disabled={openingDocument}
            onClick={(event) => {
              event.stopPropagation();
              onOpenDocument();
            }}
          >
            {openingDocument
              ? <LoaderCircle className={styles.spinning} size={16} aria-hidden="true" />
              : <FileText size={16} aria-hidden="true" />}
            <span>PDF</span>
          </button>
        ) : (
          <span className="srOnly">Sem documento</span>
        )}
      </td>
      <td className={styles.openCell} aria-hidden="true">
        <span className={styles.openHint}>
          Abrir
          <ChevronRight size={16} />
        </span>
      </td>
    </tr>
  );
}

function countLabel(count: number, filtered: boolean) {
  const label = `${count} ${count === 1 ? "laudo" : "laudos"}`;
  return filtered ? `${label} neste filtro` : label;
}

export function ExamListPanel(props: ExamListPanelProps) {
  const [openingDocumentId, setOpeningDocumentId] = useState<string | null>(null);
  const [documentError, setDocumentError] = useState<string | null>(null);
  const { onOpenDocument } = props;

  async function openDocument(examId: string) {
    if (!onOpenDocument || openingDocumentId) return;
    setDocumentError(null);
    setOpeningDocumentId(examId);
    try {
      await onOpenDocument(examId);
    } catch {
      setDocumentError(examDocumentUnavailableMessage);
    } finally {
      setOpeningDocumentId(null);
    }
  }

  const items = flattenExamPages(props.pages);
  const filtered = Boolean(
    props.filters.search.trim() ||
    props.filters.statuses.length ||
    props.filters.categories.length ||
    props.filters.includeCancelled,
  );
  // A API pagina sem total: a contagem só é dita quando tudo já foi carregado.
  const allLoaded = !props.isLoading && !props.error && !props.hasNextPage && items.length > 0;

  return (
    <section className={styles.panel} aria-labelledby="exam-list-title">
      <header className={styles.header}>
        <div className={styles.heading}>
          <h2 id="exam-list-title">Exames</h2>
          <p>{allLoaded ? countLabel(items.length, filtered) : "Laudos e revisões do paciente."}</p>
        </div>
        {props.capabilities.canAttachDocument ? (
          <Button type="button" onClick={props.onAttach}>
            <FileUp size={17} aria-hidden="true" />
            Anexar laudo
          </Button>
        ) : null}
      </header>

      <div className={styles.toolbar} role="group" aria-label="Filtros de exames">
        <div className={styles.searchWrap}>
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            aria-label="Buscar exames"
            placeholder="Buscar por nome"
            value={props.filters.search}
            onChange={(event) => props.onFiltersChange({ ...props.filters, search: event.target.value })}
          />
        </div>
        <FilterChips
          label="Filtrar por estado"
          options={examStatusScopes}
          value={statusScopeOf(props.filters.statuses)}
          onChange={(scope) => props.onFiltersChange({ ...props.filters, statuses: statusesForScope(scope) })}
        />
        <label className={styles.categoryFilter}>
          <span>Categoria</span>
          <select
            value={props.filters.categories[0] ?? ""}
            onChange={(event) => props.onFiltersChange({
              ...props.filters,
              categories: event.target.value ? [event.target.value as ExamCategory] : [],
            })}
          >
            <option value="">Todas</option>
            {categoryOptions.map((category) => <option key={category}>{category}</option>)}
          </select>
        </label>
        <label className={styles.cancelledToggle}>
          <input
            type="checkbox"
            checked={props.filters.includeCancelled}
            onChange={(event) => props.onFiltersChange({
              ...props.filters,
              includeCancelled: event.target.checked,
            })}
          />
          Incluir cancelados
        </label>
      </div>

      {props.isLoading && items.length === 0 ? (
        <div className={styles.skeleton} role="status">Carregando exames…</div>
      ) : props.error && items.length === 0 ? (
        <div className={styles.error} role="alert">
          <span>Não foi possível carregar os exames.</span>
          <button type="button" onClick={props.onRetry}>Tentar novamente</button>
        </div>
      ) : items.length === 0 ? (
        <div className={styles.empty} role={!filtered ? "region" : undefined} aria-label={!filtered ? "Começar histórico de exames" : undefined}>
          <p><strong>{filtered ? "Nenhum exame corresponde aos filtros." : "Nenhum exame registrado."}</strong></p>
          {filtered ? (
            <button type="button" onClick={() => props.onFiltersChange({ search: "", statuses: [], categories: [], includeCancelled: false })}>
              Limpar filtros
            </button>
          ) : (
            <p>{props.capabilities.canAttachDocument
              ? "Comece anexando um laudo em PDF ao histórico deste paciente em “Anexar laudo”."
              : "Os exames aparecerão aqui quando um laudo for anexado."}</p>
          )}
        </div>
      ) : (
        <div className={styles.results}>
          {props.error ? (
            <div className={styles.error} role="alert">
              <span>Não foi possível atualizar a lista.</span>
              <button type="button" onClick={props.onRetry}>Tentar novamente</button>
            </div>
          ) : null}
          {documentError ? (
            <div className={styles.error} role="alert">
              <span>{documentError}</span>
              <button type="button" onClick={() => setDocumentError(null)}>Fechar aviso</button>
            </div>
          ) : null}
          <div className={styles.tableWrap}>
            <table className={styles.table} aria-labelledby="exam-list-title">
              <thead>
                <tr>
                  <th scope="col">Exame</th>
                  <th scope="col">Categoria</th>
                  <th scope="col">Atualizado em</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Documento</th>
                  <td aria-hidden="true" />
                </tr>
              </thead>
              <tbody>
                {items.map((exam) => (
                  <ExamRow
                    key={exam.id}
                    exam={exam}
                    timeZone={props.timeZone ?? fallbackTimeZone}
                    openingDocument={openingDocumentId === exam.id}
                    onSelect={() => props.onSelect(exam.id)}
                    onOpenDocument={onOpenDocument ? () => void openDocument(exam.id) : undefined}
                  />
                ))}
              </tbody>
            </table>
          </div>
          {props.hasNextPage ? (
            <button
              type="button"
              className={styles.loadMore}
              disabled={props.isFetchingNextPage}
              onClick={props.onLoadMore}
            >
              {props.isFetchingNextPage ? "Carregando mais exames…" : "Carregar mais"}
            </button>
          ) : null}
        </div>
      )}
    </section>
  );
}
