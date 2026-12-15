import { SheetImportModal } from "@/shared/imports/SheetImportModal";
import {
  useGetFinanceImportTemplateQuery,
  useImportFinanceRowsMutation,
  type FinanceImportType,
} from "../api";

const LABELS: Record<FinanceImportType, string> = {
  expenses: "Expenses",
  "budget-incomes": "Budget Incomes",
  budgets: "Accounts",
};

/** Mount it only while open, so each opening fetches up-to-date IDs. */
export const FinanceImportModal = ({
  type,
  onClose,
}: {
  type: FinanceImportType;
  onClose: () => void;
}) => {
  const { data, error, isFetching } = useGetFinanceImportTemplateQuery(type, { refetchOnMountOrArgChange: true });
  const [importRows, { isLoading }] = useImportFinanceRowsMutation();

  return (
    <SheetImportModal
      label={LABELS[type]}
      sampleName={`${type}-import-sample`}
      template={data}
      templateError={error}
      isFetching={isFetching}
      submit={(rows, dryRun) => importRows({ type, rows, dry_run: dryRun }).unwrap()}
      isSending={isLoading}
      onClose={() => onClose()}
    />
  );
};
