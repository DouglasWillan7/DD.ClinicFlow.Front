/* eslint-disable react-refresh/only-export-components */
import { TriangleAlert } from "lucide-react";
import {
  createContext,
  type PropsWithChildren,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "../components/Button";
import { Dialog } from "../components/Dialog";

/**
 * Pergunta própria para uma saída que interrompe algo sem descartar nada, como uma gravação em
 * curso. Sem ela vale a pergunta padrão, de descarte.
 */
export interface LeavePrompt {
  title: string;
  description: string;
  stayLabel: string;
  leaveLabel: string;
  icon?: ReactNode;
}

interface UnsavedChangesContextValue {
  /** Marca um formulário com alterações pendentes; devolve a função que desmarca. */
  track(prompt?: LeavePrompt): () => void;
  hasUnsavedChanges(): boolean;
  /** Executa a ação na hora ou, havendo alterações pendentes, só depois da confirmação. */
  confirmDiscard(action: () => void): void;
}

// Sem provider (testes de componente isolado) nada é bloqueado.
const UnsavedChangesContext = createContext<UnsavedChangesContextValue>({
  track: () => () => undefined,
  hasUnsavedChanges: () => false,
  confirmDiscard: (action) => action(),
});

/**
 * Regra geral do portal: sair de um formulário com alterações não salvas pede
 * confirmação. O formulário se declara com `useUnsavedChangesGuard(isDirty)`; os
 * links de `navigation.tsx` e as saídas explícitas (Cancelar, Sair, trocar de
 * clínica) passam por `confirmDiscard`. Navegação programática após salvar
 * (`useNavigate`) não é interceptada de propósito.
 */
export function UnsavedChangesProvider({ children }: PropsWithChildren) {
  const sources = useRef<Array<{ prompt?: LeavePrompt }>>([]);
  const [pending, setPending] = useState<{ action(): void; prompt?: LeavePrompt }>();

  const value = useMemo<UnsavedChangesContextValue>(
    () => ({
      track(prompt) {
        const source = { prompt };
        sources.current.push(source);
        return () => {
          sources.current = sources.current.filter((item) => item !== source);
        };
      },
      hasUnsavedChanges: () => sources.current.length > 0,
      confirmDiscard(action) {
        if (sources.current.length === 0) {
          action();
          return;
        }
        // Perder o que foi digitado pesa mais: com um formulário alterado na tela, a pergunta
        // é a de descarte, mesmo que outra origem tenha aviso próprio.
        const prompt = sources.current.every((source) => source.prompt)
          ? sources.current.at(-1)?.prompt
          : undefined;
        setPending({ action, prompt });
      },
    }),
    [],
  );

  const keep = () => setPending(undefined);
  const leave = () => {
    setPending(undefined);
    pending?.action();
  };

  return (
    <UnsavedChangesContext.Provider value={value}>
      {children}
      {pending?.prompt ? (
        <LeaveDialog prompt={pending.prompt} onStay={keep} onLeave={leave} />
      ) : pending ? (
        <DiscardChangesDialog onKeep={keep} onDiscard={leave} />
      ) : null}
    </UnsavedChangesContext.Provider>
  );
}

/**
 * Declara que o formulário atual tem alterações não salvas enquanto `dirty` for verdadeiro.
 * `prompt` troca a pergunta de descarte por um aviso próprio; passe sempre o mesmo objeto.
 */
export function useUnsavedChangesGuard(dirty: boolean, prompt?: LeavePrompt) {
  const { track } = useContext(UnsavedChangesContext);

  useEffect(() => {
    if (!dirty) return;
    const release = track(prompt);
    // Fechar a aba ou recarregar só pode ser confirmado pelo aviso nativo do navegador.
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => {
      release();
      window.removeEventListener("beforeunload", warnBeforeUnload);
    };
  }, [dirty, prompt, track]);
}

export function useConfirmDiscard() {
  return useContext(UnsavedChangesContext).confirmDiscard;
}

export function useHasUnsavedChanges() {
  return useContext(UnsavedChangesContext).hasUnsavedChanges;
}

function LeaveDialog({
  prompt,
  onStay,
  onLeave,
}: {
  prompt: LeavePrompt;
  onStay(): void;
  onLeave(): void;
}) {
  // Mesma regra do descarte: Esc e clique no fundo equivalem a ficar.
  return (
    <Dialog
      size="sm"
      tone="warning"
      role="alertdialog"
      icon={prompt.icon}
      title={prompt.title}
      description={prompt.description}
      closeLabel={null}
      onClose={onStay}
      footer={
        <>
          <Button type="button" variant="secondary" autoFocus onClick={onStay}>
            {prompt.stayLabel}
          </Button>
          <Button type="button" onClick={onLeave}>
            {prompt.leaveLabel}
          </Button>
        </>
      }
    />
  );
}

function DiscardChangesDialog({
  onKeep,
  onDiscard,
}: {
  onKeep(): void;
  onDiscard(): void;
}) {
  // Esc e clique no fundo equivalem a continuar editando; sem botão fechar, a
  // decisão fica explícita no rodapé.
  return (
    <Dialog
      size="sm"
      tone="danger"
      icon={<TriangleAlert size={20} />}
      title="Descartar alterações?"
      description="As informações preenchidas ainda não foram salvas e serão perdidas se você sair agora."
      closeLabel={null}
      onClose={onKeep}
      footer={
        <>
          <Button type="button" variant="secondary" autoFocus onClick={onKeep}>
            Continuar editando
          </Button>
          <Button type="button" variant="danger" onClick={onDiscard}>
            Descartar alterações
          </Button>
        </>
      }
    />
  );
}
