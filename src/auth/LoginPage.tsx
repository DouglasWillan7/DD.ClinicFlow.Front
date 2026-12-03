import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  FileText,
  KeyRound,
} from "lucide-react";
import { useEffect, useState, type ChangeEvent } from "react";
import { useForm, useWatch } from "react-hook-form";
import { ApiError } from "../api/client";
import type {
  AccountRecoveryOptions,
  AuthV2ClinicSelectionRequired,
} from "../api/types";
import { Link, useLocation, useNavigate } from "../app/navigation";
import { useAuth } from "./AuthProvider";
import { ClinicContextSelector } from "../features/clinic-context/ClinicContextSelector";
import {
  type DocumentCredentials,
  type RecoveryIdentity,
  documentCountries,
  documentCredentialsSchema,
  documentPlaceholder,
  documentTypesFor,
  formatDocumentInput,
  recoveryIdentitySchema,
} from "./documentIdentity";
import styles from "./LoginPage.module.css";

type PageMode = "login" | "recovery" | "recovery-success";

const identityDefaults = {
  countryCode: "BR",
  documentType: "CPF",
  document: "",
};

function firstMessage(errors: Record<string, { message?: string } | undefined>) {
  return Object.values(errors).find((error) => error?.message)?.message;
}

export function LoginPage() {
  const {
    getRecoveryOptions,
    loginWithDocument,
    requestRecoveryChallenge,
    selectClinic,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState<PageMode>("login");
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string>();
  const [selection, setSelection] = useState<AuthV2ClinicSelectionRequired>();
  const [rememberSelection, setRememberSelection] = useState(false);
  const [selectingClinicId, setSelectingClinicId] = useState<string>();
  const [recoveryOptions, setRecoveryOptions] = useState<AccountRecoveryOptions>();
  const [recoveryStatus, setRecoveryStatus] = useState<string>();
  const [sendingRecoveryTo, setSendingRecoveryTo] = useState<string>();

  const loginForm = useForm<DocumentCredentials>({
    resolver: zodResolver(documentCredentialsSchema),
    defaultValues: { ...identityDefaults, password: "", rememberConnection: true },
  });
  const recoveryForm = useForm<RecoveryIdentity>({
    resolver: zodResolver(recoveryIdentitySchema),
    defaultValues: identityDefaults,
  });

  const [countryCode, documentType, document, password] = useWatch({
    control: loginForm.control,
    name: ["countryCode", "documentType", "document", "password"],
  });
  const recoveryCountryCode = useWatch({
    control: recoveryForm.control,
    name: "countryCode",
  });
  const recoveryDocumentType = useWatch({
    control: recoveryForm.control,
    name: "documentType",
  });

  useEffect(() => {
    const types = documentTypesFor(countryCode);
    if (!types.some(({ code }) => code === documentType)) {
      loginForm.setValue("documentType", types[0].code);
    }
  }, [countryCode, documentType, loginForm]);

  useEffect(() => {
    const types = documentTypesFor(recoveryCountryCode);
    if (!types.some(({ code }) => code === recoveryDocumentType)) {
      recoveryForm.setValue("documentType", types[0].code);
    }
  }, [recoveryCountryCode, recoveryDocumentType, recoveryForm]);

  // Trocar o país ou o tipo refaz a máscara sobre o que já foi digitado (voltar para CPF
  // com um passaporte no campo, por exemplo).
  useEffect(() => {
    const current = loginForm.getValues("document");
    const formatted = formatDocumentInput(countryCode, documentType, current);
    if (formatted !== current) loginForm.setValue("document", formatted);
  }, [countryCode, documentType, loginForm]);

  useEffect(() => {
    const current = recoveryForm.getValues("document");
    const formatted = formatDocumentInput(recoveryCountryCode, recoveryDocumentType, current);
    if (formatted !== current) recoveryForm.setValue("document", formatted);
  }, [recoveryCountryCode, recoveryDocumentType, recoveryForm]);

  const destination = () => {
    const from = (location.state as { from?: string } | null)?.from;
    // "/app" resolve o início pelo vínculo (getAppStart): médico vai ao Início,
    // secretaria e enfermagem à Agenda.
    navigate(from ?? "/app", { replace: true });
  };

  const clearFeedback = () => {
    loginForm.clearErrors();
    setServerError(undefined);
  };

  // A máscara entra pelo setValue: o campo é do react-hook-form, que já leu o valor digitado
  // quando este onChange roda. O que vai para a API continua sendo o texto do campo.
  const maskLoginDocument = (event: ChangeEvent<HTMLInputElement>) => {
    loginForm.setValue(
      "document",
      formatDocumentInput(
        loginForm.getValues("countryCode"),
        loginForm.getValues("documentType"),
        event.target.value,
      ),
    );
    clearFeedback();
  };

  const maskRecoveryDocument = (event: ChangeEvent<HTMLInputElement>) => {
    recoveryForm.setValue(
      "document",
      formatDocumentInput(
        recoveryForm.getValues("countryCode"),
        recoveryForm.getValues("documentType"),
        event.target.value,
      ),
    );
    recoveryForm.clearErrors();
    setServerError(undefined);
  };

  const submitLogin = loginForm.handleSubmit(async (values) => {
    setServerError(undefined);
    try {
      const outcome = await loginWithDocument({
        ...values,
        document: values.document.trim(),
      });
      if (outcome.kind === "clinic_selection_required") {
        setRememberSelection(values.rememberConnection);
        setSelection(outcome);
        return;
      }
      destination();
    } catch (error) {
      setServerError(
        error instanceof ApiError && error.status === 401
          ? "Documento ou senha incorretos."
          : "Não foi possível entrar. Verifique sua conexão e tente novamente.",
      );
    }
  });

  const chooseClinic = async (userClinicId: string) => {
    if (!selection) return;
    setSelectingClinicId(userClinicId);
    setServerError(undefined);
    try {
      await selectClinic(selection.selectionToken, userClinicId, rememberSelection);
      destination();
    } catch (error) {
      setServerError(
        error instanceof ApiError && (error.status === 400 || error.status === 401)
          ? "A seleção expirou. Entre novamente para continuar."
          : "Não foi possível acessar esta clínica. Tente novamente.",
      );
    } finally {
      setSelectingClinicId(undefined);
    }
  };

  const openRecovery = () => {
    const currentDocument = loginForm.getValues("document");
    recoveryForm.reset({
      countryCode: loginForm.getValues("countryCode"),
      documentType: loginForm.getValues("documentType"),
      document: currentDocument,
    });
    setRecoveryOptions(undefined);
    setRecoveryStatus(undefined);
    setServerError(undefined);
    setMode("recovery");
  };

  const closeRecovery = () => {
    setMode("login");
    setRecoveryOptions(undefined);
    setRecoveryStatus(undefined);
    setServerError(undefined);
  };

  const submitRecovery = recoveryForm.handleSubmit(async (values) => {
    setServerError(undefined);
    setRecoveryStatus(undefined);
    try {
      const options = await getRecoveryOptions({
        ...values,
        document: values.document.trim(),
      });
      setRecoveryOptions(options);
      if (options.supportRequired || options.destinations.length === 0) {
        setRecoveryStatus(
          "Procure o administrador da sua clínica ou o suporte do ClinicFlow.",
        );
      }
    } catch {
      setServerError("Não foi possível continuar. Confira os dados e tente novamente.");
    }
  });

  const sendRecovery = async (opaqueSelection: string) => {
    setSendingRecoveryTo(opaqueSelection);
    setServerError(undefined);
    try {
      await requestRecoveryChallenge(opaqueSelection);
      setMode("recovery-success");
    } catch {
      setServerError("Não foi possível enviar as instruções. Tente novamente.");
    } finally {
      setSendingRecoveryTo(undefined);
    }
  };

  const loginValidationError = firstMessage(loginForm.formState.errors);
  const recoveryValidationError = firstMessage(recoveryForm.formState.errors);
  const hasEmptyLoginField = !document.trim() || !password;

  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <section className={styles.showcase} aria-label="Conheça o ClinicFlow">
          <div className={styles.glow} aria-hidden="true" />
          <img
            className={styles.logo}
            src="/clinicflow-logo.png"
            alt="ClinicFlow"
          />
          <h1>A rotina clínica da sua equipe, do agendamento ao laudo.</h1>

          <div className={styles.featureStack} aria-hidden="true">
            <div className={`${styles.featureCard} ${styles.patientCard}`}>
              <span className={styles.avatar}>JP</span>
              <span className={styles.featureText}>
                <strong>João Pedro Almeida</strong>
                <small>Consulta de retorno · 09:30</small>
              </span>
              <span className={styles.confirmed}>Confirmada</span>
            </div>

            <div className={`${styles.featureCard} ${styles.transcriptionCard}`}>
              <span className={styles.recordingDot} />
              <strong>Transcrevendo consulta</strong>
              <span className={styles.equalizer}>
                <i />
                <i />
                <i />
                <i />
              </span>
            </div>

            <div className={`${styles.featureCard} ${styles.reportCard}`}>
              <span className={styles.documentIcon}>
                <FileText size={22} strokeWidth={1.8} />
              </span>
              <span className={styles.featureText}>
                <strong>Laudo de endoscopia</strong>
                <small>Análise de documentos · laudo lido pela IA</small>
              </span>
              <div className={styles.chips}>
                <span>Sintoma</span>
                <span>Conduta</span>
                <span>Exame</span>
                <span>+5 pontos</span>
              </div>
            </div>

            <div className={`${styles.featureCard} ${styles.agendaCard}`}>
              <CalendarDays size={21} strokeWidth={1.8} />
              <strong>12</strong>
              <span>consultas na sua agenda de hoje</span>
            </div>
          </div>
        </section>

        <section className={styles.formPanel}>
          <div className={styles.mobileLogo}>
            <img src="/clinicflow-logo.png" alt="ClinicFlow" />
          </div>
          <div className={styles.formContent}>
            {selection ? (
              <>
                <header>
                  <p className={styles.stepLabel}>Acesso verificado</p>
                  <h2>Escolha onde entrar</h2>
                  <p>Você possui acesso a mais de uma clínica.</p>
                </header>

                {serverError ? <div className={styles.errorBanner} role="alert">{serverError}</div> : null}

                <div className={styles.contextSelector}>
                  <ClinicContextSelector
                    clinics={selection.clinics}
                    busyUserClinicId={selectingClinicId}
                    focusFirstOnMount
                    onSelect={(userClinicId) => void chooseClinic(userClinicId)}
                  />
                </div>

                <button
                  className={styles.backButton}
                  type="button"
                  onClick={() => {
                    setSelection(undefined);
                    setServerError(undefined);
                  }}
                >
                  <ArrowLeft aria-hidden="true" /> Voltar ao acesso
                </button>
              </>
            ) : mode === "recovery-success" ? (
              <div className={styles.successState}>
                <span className={styles.successIcon}><Check aria-hidden="true" /></span>
                <header>
                  <h2>Confira suas mensagens</h2>
                  <p>Se os dados estiverem corretos, você receberá as próximas instruções.</p>
                </header>
                <button className={styles.submit} type="button" onClick={closeRecovery}>
                  Voltar para o acesso
                </button>
              </div>
            ) : mode === "recovery" ? (
              <>
                <header>
                  <button className={styles.backButton} type="button" onClick={closeRecovery}>
                    <ArrowLeft aria-hidden="true" /> Voltar
                  </button>
                  <h2>Recuperar acesso</h2>
                  <p>Informe o mesmo documento usado para entrar.</p>
                </header>

                {serverError || recoveryValidationError ? (
                  <div className={styles.errorBanner} role="alert">
                    {serverError ?? recoveryValidationError}
                  </div>
                ) : null}

                {!recoveryOptions ? (
                  <form className={styles.form} onSubmit={submitRecovery} noValidate>
                    <div className={styles.identityGrid}>
                      <label className={styles.field} htmlFor="recovery-country">
                        <span>País</span>
                        <select id="recovery-country" {...recoveryForm.register("countryCode")}>
                          {documentCountries.map((country) => (
                            <option key={country.code} value={country.code}>{country.label}</option>
                          ))}
                        </select>
                      </label>
                      <label className={styles.field} htmlFor="recovery-document-type">
                        <span>Tipo de documento</span>
                        <select id="recovery-document-type" {...recoveryForm.register("documentType")}>
                          {documentTypesFor(recoveryCountryCode).map((type) => (
                            <option key={type.code} value={type.code}>{type.label}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label className={styles.field} htmlFor="recovery-document">
                      <span>Documento</span>
                      <input
                        id="recovery-document"
                        autoFocus
                        autoComplete="username"
                        inputMode={
                          recoveryCountryCode === "BR" && recoveryDocumentType === "CPF"
                            ? "numeric"
                            : "text"
                        }
                        placeholder={documentPlaceholder(recoveryCountryCode, recoveryDocumentType)}
                        aria-invalid={Boolean(recoveryForm.formState.errors.document)}
                        {...recoveryForm.register("document", { onChange: maskRecoveryDocument })}
                      />
                    </label>
                    <button className={styles.submit} type="submit" disabled={recoveryForm.formState.isSubmitting}>
                      {recoveryForm.formState.isSubmitting ? "Verificando…" : "Continuar"}
                    </button>
                  </form>
                ) : recoveryOptions.destinations.length > 0 ? (
                  <div className={styles.recoveryChoices}>
                    <p>Onde você quer receber as instruções?</p>
                    {recoveryOptions.destinations.map((destinationOption) => (
                      <button
                        key={destinationOption.selection}
                        type="button"
                        disabled={Boolean(sendingRecoveryTo)}
                        onClick={() => void sendRecovery(destinationOption.selection)}
                      >
                        <span className={styles.clinicIcon}><KeyRound aria-hidden="true" /></span>
                        <span>
                          <small>{destinationOption.kind === "sms" ? "Mensagem de texto" : "E-mail"}</small>
                          <strong>{destinationOption.masked}</strong>
                        </span>
                        <span className={styles.optionAction}>
                          {sendingRecoveryTo === destinationOption.selection ? "Enviando…" : "Enviar"}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}

                {recoveryStatus ? <p className={styles.supportMessage} role="status">{recoveryStatus}</p> : null}
              </>
            ) : (
              <>
                <header>
                  <h2>Acesse sua conta</h2>
                  <p>Use seu documento e senha. A clínica será definida em seguida, se necessário.</p>
                </header>

                <form className={styles.form} onSubmit={submitLogin} noValidate>
                  {serverError || loginValidationError ? (
                    <div className={styles.errorBanner} role="alert">
                      {serverError ?? loginValidationError}
                    </div>
                  ) : null}

                  <div className={styles.identityGrid}>
                    <label className={styles.field} htmlFor="login-country">
                      <span>País</span>
                      <select id="login-country" {...loginForm.register("countryCode", { onChange: clearFeedback })}>
                        {documentCountries.map((country) => (
                          <option key={country.code} value={country.code}>{country.label}</option>
                        ))}
                      </select>
                    </label>
                    <label className={styles.field} htmlFor="login-document-type">
                      <span>Tipo de documento</span>
                      <select id="login-document-type" {...loginForm.register("documentType", { onChange: clearFeedback })}>
                        {documentTypesFor(countryCode).map((type) => (
                          <option key={type.code} value={type.code}>{type.label}</option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <label className={styles.field} htmlFor="login-document">
                    <span>Documento</span>
                    <input
                      id="login-document"
                      autoComplete="username"
                      inputMode={countryCode === "BR" && documentType === "CPF" ? "numeric" : "text"}
                      placeholder={documentPlaceholder(countryCode, documentType)}
                      aria-invalid={Boolean(loginForm.formState.errors.document)}
                      {...loginForm.register("document", { onChange: maskLoginDocument })}
                    />
                  </label>

                  <div className={styles.passwordField}>
                    <div className={styles.fieldHeading}>
                      <label htmlFor="login-password">Senha</label>
                      <button type="button" onClick={openRecovery}>Esqueci minha senha</button>
                    </div>
                    <div className={styles.passwordInput}>
                      <input
                        id="login-password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        placeholder="••••••••"
                        aria-invalid={Boolean(loginForm.formState.errors.password)}
                        {...loginForm.register("password", { onChange: clearFeedback })}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((visible) => !visible)}
                        aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                        aria-pressed={showPassword}
                      >
                        {showPassword ? "Ocultar" : "Mostrar"}
                      </button>
                    </div>
                  </div>

                  <label className={styles.remember}>
                    <input type="checkbox" {...loginForm.register("rememberConnection")} />
                    <span className={styles.checkbox} aria-hidden="true"><Check /></span>
                    <span>Manter conectado neste computador</span>
                  </label>

                  <button
                    className={styles.submit}
                    type="submit"
                    disabled={loginForm.formState.isSubmitting}
                    data-incomplete={hasEmptyLoginField || undefined}
                  >
                    {loginForm.formState.isSubmitting ? "Entrando…" : "Entrar"}
                  </button>
                </form>

                <p className={styles.footer}>
                  Novo por aqui? <Link to="/cadastro">Criar conta</Link>
                  <span aria-hidden="true"> · </span>
                  ou peça acesso ao administrador da sua clínica.
                </p>
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
