import clsx from "clsx";
import {
  AsYouType,
  getCountries,
  getCountryCallingCode,
  parseDigits,
  parseIncompletePhoneNumber,
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js";
import { ChevronDown } from "lucide-react";
import { forwardRef, useEffect, useRef, useState } from "react";
import { InfoTip } from "./InfoTip";
import styles from "./InternationalPhoneField.module.css";

export interface InternationalPhoneFieldProps {
  name: string;
  value: string;
  label: string;
  countrySelectLabel: string;
  hint: string;
  /** "tooltip" põe a dica num balão ao lado do rótulo, como nos campos de `Field`. */
  hintAs?: "text" | "tooltip";
  onChange: (value: string) => void;
  onBlur?: () => void;
  error?: string;
  className?: string;
  id?: string;
  autoComplete?: string;
}

interface PhoneCountry {
  code: CountryCode;
  name: string;
  callingCode: string;
  flag: string;
}

const defaultCountry: CountryCode = "BR";
const regionNames = new Intl.DisplayNames(["pt-BR"], { type: "region" });

function countryFlag(country: CountryCode) {
  return [...country]
    .map((letter) => String.fromCodePoint(127397 + letter.charCodeAt(0)))
    .join("");
}

const countries: PhoneCountry[] = getCountries()
  .map((code) => ({
    code,
    name: regionNames.of(code) ?? code,
    callingCode: getCountryCallingCode(code),
    flag: countryFlag(code),
  }))
  .sort((first, second) => {
    if (first.code === defaultCountry) return -1;
    if (second.code === defaultCountry) return 1;
    return first.name.localeCompare(second.name, "pt-BR");
  });

function getInitialPhone(value: string) {
  const digits = parseDigits(value);
  if (!digits) {
    return { country: defaultCountry, nationalValue: "" };
  }

  if (!value.trim().startsWith("+")) {
    const defaultPhone = parsePhoneNumberFromString(digits, defaultCountry);
    if (defaultPhone?.isPossible()) {
      return {
        country: defaultCountry,
        nationalValue: defaultPhone.formatNational(),
      };
    }
  }

  const internationalValue = value.trim().startsWith("+")
    ? value
    : `+${digits}`;
  const parsed = parsePhoneNumberFromString(internationalValue);
  if (parsed?.country) {
    return {
      country: parsed.country,
      nationalValue: parsed.formatNational(),
    };
  }

  return {
    country: defaultCountry,
    nationalValue: new AsYouType(defaultCountry).input(digits),
  };
}

export const InternationalPhoneField = forwardRef<
  HTMLInputElement,
  InternationalPhoneFieldProps
>(
  (
    {
      name,
      value,
      label,
      countrySelectLabel,
      hint,
      hintAs,
      onChange,
      onBlur,
      error,
      className,
      id,
      autoComplete = "tel",
    },
    ref,
  ) => {
    const initialPhone = getInitialPhone(value);
    const [country, setCountry] = useState<CountryCode>(initialPhone.country);
    const [nationalValue, setNationalValue] = useState(
      initialPhone.nationalValue,
    );
    const lastEmittedValue = useRef<string | null>(null);
    const selectedCountry =
      countries.find((option) => option.code === country) ?? countries[0];
    const inputId = id ?? name;
    const errorId = `${inputId}-error`;
    const hintId = `${inputId}-hint`;

    useEffect(() => {
      if (value === lastEmittedValue.current) {
        lastEmittedValue.current = null;
        return;
      }

      lastEmittedValue.current = null;
      const nextPhone = getInitialPhone(value);
      setCountry(nextPhone.country);
      setNationalValue(nextPhone.nationalValue);
    }, [value]);

    function emitChange(nextValue: string) {
      lastEmittedValue.current = nextValue;
      onChange(nextValue);
    }

    function updateNationalValue(nextValue: string, nextCountry = country) {
      const digits = parseDigits(nextValue);
      const formatter = new AsYouType(nextCountry);
      const formatted = formatter.input(digits);
      setNationalValue(formatted);
      emitChange(formatter.getNumberValue() ?? "");
    }

    function updateInput(rawValue: string) {
      const incomplete = parseIncompletePhoneNumber(rawValue);
      if (incomplete.startsWith("+")) {
        const formatter = new AsYouType();
        formatter.input(incomplete);
        const detectedCountry = formatter.getCountry();
        const number = formatter.getNumber();
        if (detectedCountry && number) {
          setCountry(detectedCountry);
          setNationalValue(number.formatNational());
          emitChange(formatter.getNumberValue() ?? "");
          return;
        }
      }

      updateNationalValue(rawValue);
    }

    function updateCountry(nextCountry: CountryCode) {
      setCountry(nextCountry);
      updateNationalValue(nationalValue, nextCountry);
    }

    return (
      <div className={clsx(styles.field, className)}>
        {hintAs === "tooltip" ? (
          <div className={styles.labelWithInfo}>
            <label htmlFor={inputId}>{label}</label>
            <InfoTip id={hintId} label={`Sobre ${label}`} focusable={false}>
              {hint}
            </InfoTip>
          </div>
        ) : (
          <label htmlFor={inputId}>{label}</label>
        )}
        <div
          className={clsx(styles.control, error && styles.invalid)}
          data-phone-control
        >
          <span className={styles.countryPicker}>
            <span className={styles.countryValue} aria-hidden="true">
              <span className={styles.flag}>{selectedCountry.flag}</span>
              <span>+{selectedCountry.callingCode}</span>
              <ChevronDown size={15} />
            </span>
            <select
              aria-label={countrySelectLabel}
              value={country}
              onChange={(event) =>
                updateCountry(event.target.value as CountryCode)
              }
              data-phone-country
            >
              {countries.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.flag} {option.name} (+{option.callingCode})
                </option>
              ))}
            </select>
          </span>
          <span className={styles.divider} aria-hidden="true" />
          <input
            ref={ref}
            id={inputId}
            name={name}
            type="tel"
            inputMode="tel"
            autoComplete={autoComplete}
            placeholder="Número com DDD"
            maxLength={24}
            value={nationalValue}
            onChange={(event) => updateInput(event.target.value)}
            onBlur={onBlur}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : hintId}
            data-phone-input
          />
        </div>
        {error ? (
          <small id={errorId} className={styles.error}>
            {error}
          </small>
        ) : hintAs === "tooltip" ? null : (
          <small id={hintId}>{hint}</small>
        )}
      </div>
    );
  },
);

InternationalPhoneField.displayName = "InternationalPhoneField";
