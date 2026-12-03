import clsx from "clsx";
import { Check, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { documentCountries } from "../auth/documentIdentity";
import {
  adaptAddressToCountry,
  addressLimits,
  brazilianStates,
  formatPostalCodeInput,
  isBrazil,
  type AddressErrors,
  type AddressValues,
} from "./address";
import { lookupCep } from "./cepLookup";
import { Field, SelectField } from "./Field";
import { onlyDigits } from "./masks";
import styles from "./AddressFields.module.css";

// Depois disso a pessoa já desistiu de esperar: o formulário segue liberado para digitar.
const lookupTimeoutMs = 8000;

type LookupStatus = "idle" | "loading" | "found" | "found-partial" | "not-found" | "failed";

const lookupMessages: Record<Exclude<LookupStatus, "idle">, string> = {
  loading: "Buscando o endereço…",
  found: "Endereço preenchido pelo CEP. Confira e informe o número.",
  "found-partial": "Este CEP vale para a cidade toda. Informe o logradouro e o número.",
  "not-found": "CEP não encontrado. Confira o número ou preencha o endereço.",
  failed: "Não foi possível buscar o CEP agora. Preencha o endereço.",
};

interface AddressFieldsProps {
  legend: string;
  /** País do endereço: no Brasil o CEP ganha máscara e busca, e a UF vira lista. */
  countryCode: string;
  value: AddressValues;
  onChange: (value: AddressValues) => void;
  /** Quando informado, o país é escolhido aqui dentro; senão vem de fora (ex.: o do registro). */
  onCountryChange?: (countryCode: string) => void;
  errors?: AddressErrors;
  /** Prefixo dos ids e nomes dos campos. */
  name?: string;
  className?: string;
}

export function AddressFields({
  legend,
  countryCode,
  value,
  onChange,
  onCountryChange,
  errors = {},
  name = "address",
  className,
}: AddressFieldsProps) {
  const brazil = isBrazil(countryCode);
  const [status, setStatus] = useState<LookupStatus>("idle");
  const postalCodeRef = useRef<HTMLInputElement>(null);
  const streetRef = useRef<HTMLInputElement>(null);
  const numberRef = useRef<HTMLInputElement>(null);
  const pendingLookup = useRef<AbortController | null>(null);
  // A resposta do CEP chega depois: precisa do endereço como estiver naquele momento, não de
  // como estava quando a busca saiu.
  const latest = useRef({ value, onChange });
  useEffect(() => {
    latest.current = { value, onChange };
  });
  useEffect(() => () => pendingLookup.current?.abort(), []);

  const set = (field: keyof AddressValues, fieldValue: string) =>
    onChange({ ...value, [field]: fieldValue });

  const cancelLookup = () => {
    pendingLookup.current?.abort();
    pendingLookup.current = null;
  };

  const searchCep = async (cep: string) => {
    cancelLookup();
    const controller = new AbortController();
    pendingLookup.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), lookupTimeoutMs);
    setStatus("loading");
    try {
      const result = await lookupCep(cep, controller.signal);
      // Outra busca (ou a edição do CEP) tomou o lugar desta: a resposta já não interessa.
      if (pendingLookup.current !== controller) return;
      if (result.kind === "not-found") {
        setStatus("not-found");
        return;
      }
      const current = latest.current;
      current.onChange({
        ...current.value,
        // CEP geral de cidade vem sem rua e sem bairro: o que já foi digitado fica.
        street: result.address.street || current.value.street,
        neighborhood: result.address.neighborhood || current.value.neighborhood,
        city: result.address.city,
        state: result.address.state,
      });
      setStatus(result.address.street ? "found" : "found-partial");
      // Só leva o foco adiante se a pessoa ainda estiver no CEP; quem já foi para outro
      // campo não é puxado de volta.
      if (document.activeElement === postalCodeRef.current) {
        (result.address.street ? numberRef : streetRef).current?.focus();
      }
    } catch {
      if (pendingLookup.current === controller) setStatus("failed");
    } finally {
      window.clearTimeout(timeout);
      if (pendingLookup.current === controller) pendingLookup.current = null;
    }
  };

  const changePostalCode = (raw: string) => {
    const postalCode = formatPostalCodeInput(countryCode, raw);
    if (postalCode === value.postalCode) return;
    onChange({ ...value, postalCode });
    if (!brazil) return;
    if (onlyDigits(postalCode).length === 8) {
      void searchCep(postalCode);
    } else {
      cancelLookup();
      setStatus("idle");
    }
  };

  const changeCountry = (nextCountry: string) => {
    cancelLookup();
    setStatus("idle");
    onCountryChange?.(nextCountry);
    onChange(adaptAddressToCountry(nextCountry, value));
  };

  // A dica só faz sentido enquanto falta CEP: num endereço já carregado ela seria ruído.
  const statusMessage =
    status === "idle"
      ? brazil && onlyDigits(value.postalCode).length < 8
        ? "Digite o CEP para preencher o endereço."
        : null
      : lookupMessages[status];
  const warning = status === "not-found" || status === "failed";

  return (
    <fieldset className={clsx(styles.group, className)}>
      <legend>{legend}</legend>
      <div className={styles.fields}>
        {onCountryChange ? (
          <SelectField
            className={styles.country}
            label="País"
            id={`${name}-country`}
            name={`${name}.countryCode`}
            autoComplete="country"
            value={countryCode}
            onChange={(event) => changeCountry(event.target.value)}
          >
            {documentCountries.map((country) => (
              <option key={country.code} value={country.code}>
                {country.label}
              </option>
            ))}
          </SelectField>
        ) : null}
        <Field
          ref={postalCodeRef}
          className={styles.postalCode}
          label={brazil ? "CEP" : "Código postal"}
          id={`${name}-postal-code`}
          name={`${name}.postalCode`}
          autoComplete="postal-code"
          inputMode={brazil ? "numeric" : "text"}
          placeholder={brazil ? "00000-000" : undefined}
          maxLength={brazil ? 9 : addressLimits.postalCode}
          value={value.postalCode}
          error={errors.postalCode}
          onChange={(event) => changePostalCode(event.target.value)}
        />
        {/* Sempre montado: região viva só anuncia a troca de texto se já existia antes dela. */}
        <p
          className={clsx(
            styles.status,
            onCountryChange && styles.statusBesideCountry,
            warning && styles.statusWarning,
          )}
          role="status"
        >
          {status === "found" || status === "found-partial" ? (
            <Check size={16} aria-hidden="true" />
          ) : warning ? (
            <TriangleAlert size={16} aria-hidden="true" />
          ) : null}
          {statusMessage ? <span>{statusMessage}</span> : null}
        </p>
        <Field
          ref={streetRef}
          className={styles.street}
          label="Logradouro"
          id={`${name}-street`}
          name={`${name}.street`}
          autoComplete="address-line1"
          placeholder="Rua, avenida, praça…"
          maxLength={addressLimits.street}
          value={value.street}
          error={errors.street}
          onChange={(event) => set("street", event.target.value)}
        />
        <Field
          ref={numberRef}
          className={styles.number}
          label="Número"
          id={`${name}-number`}
          name={`${name}.number`}
          placeholder="Nº ou S/N"
          maxLength={addressLimits.number}
          value={value.number}
          error={errors.number}
          onChange={(event) => set("number", event.target.value)}
        />
        <Field
          className={styles.complement}
          label="Complemento"
          id={`${name}-complement`}
          name={`${name}.complement`}
          autoComplete="address-line2"
          placeholder="Sala, andar, bloco"
          maxLength={addressLimits.complement}
          value={value.complement}
          error={errors.complement}
          onChange={(event) => set("complement", event.target.value)}
        />
        <Field
          className={styles.neighborhood}
          label="Bairro"
          id={`${name}-neighborhood`}
          name={`${name}.neighborhood`}
          autoComplete="address-level3"
          maxLength={addressLimits.neighborhood}
          value={value.neighborhood}
          error={errors.neighborhood}
          onChange={(event) => set("neighborhood", event.target.value)}
        />
        <Field
          className={styles.city}
          label="Cidade"
          id={`${name}-city`}
          name={`${name}.city`}
          autoComplete="address-level2"
          maxLength={addressLimits.city}
          value={value.city}
          error={errors.city}
          onChange={(event) => set("city", event.target.value)}
        />
        {brazil ? (
          <SelectField
            className={styles.state}
            label="UF"
            id={`${name}-state`}
            name={`${name}.state`}
            autoComplete="address-level1"
            value={value.state}
            error={errors.state}
            onChange={(event) => set("state", event.target.value)}
          >
            <option value="">UF</option>
            {brazilianStates.map((state) => (
              <option key={state} value={state}>
                {state}
              </option>
            ))}
          </SelectField>
        ) : (
          <Field
            className={styles.state}
            label="Estado / região"
            id={`${name}-state`}
            name={`${name}.state`}
            autoComplete="address-level1"
            maxLength={addressLimits.state}
            value={value.state}
            error={errors.state}
            onChange={(event) => set("state", event.target.value)}
          />
        )}
      </div>
    </fieldset>
  );
}
