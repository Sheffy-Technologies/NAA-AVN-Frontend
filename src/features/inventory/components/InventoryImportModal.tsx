import { SheetImportModal } from "@/shared/imports/SheetImportModal";
import { useGetInventoryImportTemplateQuery, useImportInventoryRowsMutation } from "../api";

/**
 * Inventory lines from a spreadsheet, with the Add Inventory form's fields
 * (backend InventoryImport). A part number already held in the same store
 * and unit has its quantity received into that line. Mount it only while open.
 */
export const InventoryImportModal = ({ onClose }: { onClose: (imported: boolean) => void }) => {
  const { data, error, isFetching } = useGetInventoryImportTemplateQuery(undefined, { refetchOnMountOrArgChange: true });
  const [importRows, { isLoading }] = useImportInventoryRowsMutation();

  return (
    <SheetImportModal
      label="Inventory"
      sampleName="inventory-import-sample"
      template={data}
      templateError={error}
      isFetching={isFetching}
      submit={(rows, dryRun) => importRows({ rows, dry_run: dryRun }).unwrap()}
      isSending={isLoading}
      intro={
        <p className="opacity-80">
          A part number already held in the same store and unit is not added twice: its quantity is
          received into the existing line.
        </p>
      }
      onClose={(result) => onClose(Boolean(result?.imported))}
    />
  );
};
