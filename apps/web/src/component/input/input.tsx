import {
  ChangeEventHandler,
  CSSProperties,
  HTMLInputTypeAttribute,
  useId,
} from "react";
import {
  Check,
  CircleAlert,
  CircleCheck,
  Info,
  LucideIcon,
} from "lucide-react";
import "./input.scss";

export type InputStatus = "success" | "error" | "info";

export default function Input({
  label,
  type = "text",
  status = "info",
  message,
  size = "s",
  logo: Icon,
  endLogo: EndIcon,
  value,
  defaultValue,
  min,
  max,
  placeholder,
  name,
  style,
  className,
  required,
  disabled,
  onChange,
}: {
  label: string;
  /** Type natif du <input> : text, email, tel, password, date, file, button… */
  type?: HTMLInputTypeAttribute;
  /** État visuel du champ (bordure, icône, message) */
  status?: InputStatus;
  size?: "s" | "m" | "l" | "xl";
  message?: string;
  logo?: LucideIcon;
  /** Icône décorative à droite du champ (ex : ShieldCheck sur l'IBAN) */
  endLogo?: LucideIcon;
  placeholder?: string;
  value?: string;
  defaultValue?: string;
  /** Bornes natives (date, number, range…), ex : "2026-11-27" */
  min?: string | number;
  max?: string | number;
  name?: string;
  style?: CSSProperties;
  className?: string;
  required?: boolean;
  disabled?: boolean;
  onChange?: ChangeEventHandler<HTMLInputElement>;
}) {
  const id = useId();

  return (
    <div
      className={`extranet-input${disabled ? " extranet-input__disabled" : ""}`}
    >
      <label htmlFor={id} className="extranet-input-label">
        {label}
        {required && <span className="extranet-input-label__required">*</span>}
      </label>

      <div className={`extranet-input-wrapper extranet-input-wrapper-${size}`}>
        <input
          id={id}
          value={value}
          defaultValue={defaultValue}
          min={min}
          max={max}
          name={name}
          placeholder={placeholder}
          style={style}
          onChange={onChange}
          required={required}
          disabled={disabled}
          type={type}
          className={`
            ${className ?? ""}
            extranet-input-wrapper-field
            extranet-input-wrapper-field-${status}
            ${Icon ? `extranet-input-wrapper-field-padding-${size}` : ""}
            ${EndIcon ? "extranet-input-wrapper-field-padding-end" : ""}
            extranet-input-wrapper-field-${size}
          `}
        />
        {(EndIcon || status === "success") && (
          <div className="extranet-input-end" aria-hidden>
            {EndIcon && (
              <EndIcon
                className="extranet-input-end-logo"
                size={size === "s" ? 18 : size === "m" || size === "l" ? 20 : 24}
              />
            )}
            {status === "success" && (
              <span className="extranet-input-logSuccess">
                <Check
                  className={`extranet-input-logSuccess-${status}`}
                  size="72%"
                />
              </span>
            )}
          </div>
        )}

        {Icon && (
          <div className={`extranet-input-logo extranet-input-logo-${size}`}>
            <Icon
              size={size === "s" ? 18 : size === "m" || size === "l" ? 20 : 24}
            />
          </div>
        )}
      </div>

      {message && (
        <p
          className={`extranet-input-message extranet-input-message-${status} extranet-input-message-${size}`}
        >
          {status === "success" ? (
            <CircleCheck size="1em" />
          ) : status === "error" ? (
            <CircleAlert size="1em" />
          ) : (
            <Info size="1em" />
          )}
          {message}
        </p>
      )}
    </div>
  );
}
