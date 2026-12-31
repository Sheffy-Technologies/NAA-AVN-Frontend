import { useState } from "react";
import { Icon } from "@iconify/react";
import { SecondaryButton } from "@/features/safety/components/sqUi";
import { useFieldClass } from "@/features/safety/components/sqHelpers";
import { apiError } from "@/features/generators/generatorHelpers";
import { formatVmsDateTime } from "../vmsHelpers";
import { FormField } from "./formBits";
import { PhotoCapture } from "./PhotoCapture";
import { useLookupVisitorMutation, type RequiredField, type VisitorCategory } from "./receptionApi";
import type { VisitorForm } from "./visitorForm";

/** One visitor's details. Which fields are required comes from the visitor category. */
export const VisitorFields = ({
  visitor,
  category,
  savedLast4,
  onChange,
}: {
  visitor: VisitorForm;
  category: VisitorCategory | undefined;
  /** Last digits of the document number already in the VMS, when editing. */
  savedLast4?: string | null;
  onChange: (changes: Partial<VisitorForm>) => void;
}) => {
  const fieldClass = useFieldClass();
  const [lookup, { isLoading: looking }] = useLookupVisitorMutation();
  const [note, setNote] = useState<string | null>(null);
  const needs = (field: RequiredField) => category?.required_fields.includes(field) ?? false;
  const canLookUp = Boolean(visitor.id_document_type_id && visitor.id_document_number.trim().length >= 4);

  const findReturning = async () => {
    setNote(null);
    try {
      const found = await lookup({
        id_document_type_id: visitor.id_document_type_id,
        id_document_number: visitor.id_document_number.trim(),
      }).unwrap();
      if (!found) {
        setNote("No earlier visit with this document.");
        return;
      }
      onChange({
        full_name: found.full_name,
        organisation: found.organisation ?? visitor.organisation,
        phone: found.phone ?? visitor.phone,
        nationality: found.nationality ?? visitor.nationality,
      });
      setNote(`Filled in from their last visit${found.last_visit_at ? `, ${formatVmsDateTime(found.last_visit_at)}` : ""}. Check it with the visitor.`);
    } catch (err) {
      setNote(apiError(err, "Could not look up the visitor."));
    }
  };

  const text = (key: keyof VisitorForm, label: string, field: RequiredField, maxLength: number, type = "text") => (
    <FormField label={label} required={needs(field)}>
      <input
        type={type}
        value={visitor[key] ?? ""}
        maxLength={maxLength}
        onChange={(e) => onChange({ [key]: e.target.value })}
        className={fieldClass}
        autoComplete="off"
      />
    </FormField>
  );

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <FormField label="Identity document" required={needs("idDocumentType")}>
          <select
            value={visitor.id_document_type_id}
            onChange={(e) => onChange({ id_document_type_id: e.target.value })}
            className={fieldClass}
            disabled={!category}
          >
            <option value="">{category ? "Select…" : "Choose a category first"}</option>
            {category?.id_document_types.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Document number" required={needs("idDocumentNumber")}>
          <input
            type="text"
            value={visitor.id_document_number}
            maxLength={40}
            placeholder={savedLast4 ? `On record, ending ${savedLast4}` : undefined}
            onChange={(e) => onChange({ id_document_number: e.target.value })}
            className={fieldClass}
            autoComplete="off"
          />
        </FormField>
        <SecondaryButton icon={looking ? "mdi:loading" : "mdi:account-search-outline"} disabled={!canLookUp || looking} onClick={findReturning}>
          Find returning visitor
        </SecondaryButton>
      </div>
      {note && (
        <p className="flex items-center gap-1.5 text-[11px] opacity-80">
          <Icon icon="mdi:information-outline" className="h-3.5 w-3.5" />
          {note}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Full name" required>
          <input
            type="text"
            value={visitor.full_name}
            maxLength={120}
            onChange={(e) => onChange({ full_name: e.target.value })}
            className={fieldClass}
            autoComplete="off"
          />
        </FormField>
        {text("phone", "Phone", "phone", 20, "tel")}
        {text("organisation", "Organisation", "organisation", 120)}
        {text("nationality", "Nationality", "nationality", 60)}
        {text("vehicle_registration", "Vehicle registration", "vehicleRegistration", 20)}
      </div>
      <div className="text-xs">
        <span className="mb-1 block font-semibold">Photo {needs("photoRef") && <span className="text-red-500">*</span>}</span>
        <PhotoCapture value={visitor.photo_id} onChange={(photo_id) => onChange({ photo_id })} />
      </div>
    </div>
  );
};
