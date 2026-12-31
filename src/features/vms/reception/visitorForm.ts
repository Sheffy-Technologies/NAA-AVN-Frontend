import type { RequiredField, VisitorCategory, VisitorPayload } from "./receptionApi";

export type VisitorForm = {
  full_name: string;
  id_document_type_id: string;
  id_document_number: string;
  phone: string;
  organisation: string;
  nationality: string;
  vehicle_registration: string;
  photo_id: string | null;
};

export const emptyVisitor = (): VisitorForm => ({
  full_name: "",
  id_document_type_id: "",
  id_document_number: "",
  phone: "",
  organisation: "",
  nationality: "",
  vehicle_registration: "",
  photo_id: null,
});

export const visitorPayload = (visitor: VisitorForm): VisitorPayload =>
  Object.fromEntries(Object.entries(visitor).map(([key, value]) => [key, value?.trim() || null]));

const VISITOR_FIELDS: Partial<Record<RequiredField, [keyof VisitorForm, string]>> = {
  idDocumentType: ["id_document_type_id", "the identity document"],
  idDocumentNumber: ["id_document_number", "the document number"],
  phone: ["phone", "a phone number"],
  organisation: ["organisation", "the organisation"],
  nationality: ["nationality", "the nationality"],
  vehicleRegistration: ["vehicle_registration", "the vehicle registration"],
  photoRef: ["photo_id", "a photo"],
};

/** The first thing the category still needs from a visitor, or null. */
export const missingFromVisitor = (visitor: VisitorForm, category: VisitorCategory, hasSavedDocument = false): string | null => {
  for (const field of category.required_fields) {
    const entry = VISITOR_FIELDS[field];
    if (!entry || visitor[entry[0]]?.trim()) continue;
    if (field === "idDocumentNumber" && hasSavedDocument) continue;
    return `${category.name} visitors need ${entry[1]}.`;
  }
  return null;
};

/** The first thing the category still needs about the visit itself, or null. */
export const missingFromVisit = (
  visit: { purpose: string; category_detail: string; zone_ids: string[] },
  category: VisitorCategory,
): string | null => {
  const needs = (field: RequiredField) => category.required_fields.includes(field);
  if (needs("purpose") && !visit.purpose.trim()) return `${category.name} visits need a purpose.`;
  if (needs("categoryDetail") && !visit.category_detail.trim()) return `${category.name} visits need the category details.`;
  if (needs("zones") && !visit.zone_ids.length) return `${category.name} visits need at least one zone.`;
  return null;
};
