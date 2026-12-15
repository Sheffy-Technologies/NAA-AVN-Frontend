import { SheetImportModal } from "@/shared/imports/SheetImportModal";
import { useGetStockIssueImportTemplateQuery, useImportStockIssueRowsMutation } from "../api";

/**
 * Issue vouchers from a spreadsheet: one row per item, to one unit or many.
 * Every row must match an inventory line of the sending unit with enough
 * stock; rows become draft vouchers grouped by receiving unit (backend
 * StockIssueImport). Mount it only while open.
 */
export const StockIssueImportModal = ({ onClose }: { onClose: (imported: boolean) => void }) => {
  const { data, error, isFetching } = useGetStockIssueImportTemplateQuery(undefined, { refetchOnMountOrArgChange: true });
  const [importRows, { isLoading }] = useImportStockIssueRowsMutation();

  return (
    <SheetImportModal
      label="Issue Vouchers"
      sampleName="issue-vouchers-import-sample"
      template={data}
      templateError={error}
      isFetching={isFetching}
      submit={(rows, dryRun) => importRows({ rows, dry_run: dryRun }).unwrap()}
      isSending={isLoading}
      intro={
        <p className="opacity-80">
          One row per item. Each row must match an item in the sending unit's inventory, by inventory_id
          (see the "Stock" sheet) or by part number or NSN, with enough in stock. Rows for the same
          receiving unit become one draft voucher; one file can send to several units.
        </p>
      }
      onClose={(result) => onClose(Boolean(result?.imported))}
    />
  );
};
