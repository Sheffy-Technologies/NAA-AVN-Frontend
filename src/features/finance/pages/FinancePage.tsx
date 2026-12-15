import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Icon } from "@/shared/icons/Icon";
import { cn } from "@/shared/utils/cn";
import { onInteractiveRowClick, onInteractiveRowKeyDown } from "@/shared/utils/onInteractiveRowClick";
import { FloatingActionMenu } from "@/shared/ui/menu/FloatingActionMenu";
import { downloadElementAsPdf } from "@/shared/utils/downloadPdf";
import { BackButton } from "@/shared/ui/button/BackButton";
import { InfoTip } from "@/shared/ui/tooltip/InfoTip";
import {
  useGetFinanceDashboardQuery,
  useGetExpensesQuery,
  useGetBudgetsQuery,
  useGetBudgetIncomesQuery,
  useGetExpenseCategoriesQuery,
  useDeleteExpenseMutation,
  useDeleteBudgetMutation,
  type FinanceExpense,
  type FinanceImportType,
  type FinanceBudget,
  type FinanceExpenseCategory,
  type ExpensePaymentStatus,
  PAYMENT_STATUS_LABEL,
} from "@/features/finance/api";
import { exportFinanceList, type FinanceExportFormat } from "@/features/finance/financeExport";
import { expenseExport, accountExport } from "@/features/finance/financeExports";
import { useAppDispatch } from "@/app/store";
import { useAppSelector } from "@/shared/hooks/redux";
import { showToast } from "@/shared/store/toastSlice";
import { useClickOutside } from "@/shared/hooks/useClickOutside";
import { useGetUnitsQuery, type Unit } from "@/shared/api/units";
import { SearchableSelect } from "@/shared/ui/select/SearchableSelect";
import { FinanceImportModal } from "@/features/finance/components/FinanceImportModal";

type FinanceTabKey = "expenses" | "budgets";
type FinanceViewMode = "table" | "grid";
type PeriodFilterKey = "all" | "month" | "quarter" | "year";

type ExpenseRow = {
  id: number;
  expenseId: string;
  date: string;
  createdAt: string;
  category: string;
  categoryId: number;
  partName: string;
  partNumber: string;
  quantity: number;
  unit: string;
  unitId: number;
  expenseType: string;
  currencySymbol: string;
  unitCost: number;
  totalCost: number;
  budgetId: number;
  budgetName: string;
  paymentStatus: ExpensePaymentStatus | null;
  paidAt: string | null;
};

type BudgetRow = {
  id: number;
  name: string;
  category: string;
  categoryId: number;
  aircraft: string;
  unit: string;
  unitId: number;
  currencySymbol: string;
  /** Opening balance plus all income received. */
  allocated: number;
  /** Allocated minus total expense. */
  remaining: number;
  period: string;
  startDate: string;
  endDate: string;
  createdAt: string;
};

type SummaryCard = {
  id: string;
  label: string;
  value: string;
  icon: string;
  /** Explains, behind the card's "i" icon, where the value comes from. */
  info: string;
  formula?: string;
};

/**
 * Account figures. `amount` is the opening balance; money received later is
 * recorded as income. The API may send decimals as strings.
 */
const getAccountFigures = (budget: FinanceBudget) => {
  const opening = Number(budget.amount ?? 0);
  const expense = Number(budget.total_expense ?? 0);
  const allocated = opening + Number(budget.total_income ?? 0);
  return { opening, expense, allocated, available: allocated - expense };
};

const PaymentBadge = ({ status }: { status: ExpensePaymentStatus | null }) =>
  status ? (
    <span
      className={cn(
        "inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold",
        status === "paid"
          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
          : "bg-amber-500/15 text-amber-700 dark:text-amber-400",
      )}
    >
      {PAYMENT_STATUS_LABEL[status]}
    </span>
  ) : (
    <span className="text-gray-500" title="Recorded before payment status was tracked">
      -
    </span>
  );

const EXPORT_FORMATS: ReadonlyArray<readonly [FinanceExportFormat, string, string]> = [
  ["xlsx", "Excel (.xlsx)", "mdi:microsoft-excel"],
  ["csv", "CSV", "mdi:file-delimited-outline"],
  ["pdf", "PDF", "mdi:file-pdf-box"],
];

const formatMoney = (symbol: string, value: number) =>
  `${symbol}${value.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const IMPORT_OPTIONS: ReadonlyArray<readonly [FinanceImportType, string]> = [
  ["expenses", "Import Expenses"],
  ["budget-incomes", "Import Budget Incomes"],
  ["budgets", "Import Accounts"],
];

export const FinancePage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useAppDispatch();
  const [activeTab, setActiveTab] = useState<FinanceTabKey>("expenses");

  const {
    data: dashboard,
    isLoading: isDashboardLoading,
    isError: isDashboardError,
  } = useGetFinanceDashboardQuery();
  const {
    data: expensesData,
    isLoading: isExpensesLoading,
    isError: isExpensesError,
  } = useGetExpensesQuery();
  // Always load budgets so the Account selector works on either tab.
  const {
    data: budgetsData,
    isLoading: isBudgetsLoading,
    isError: isBudgetsError,
  } = useGetBudgetsQuery();
  const { data: expenseCategoriesData } = useGetExpenseCategoriesQuery();
  const { data: unitsData } = useGetUnitsQuery();
  const [importType, setImportType] = useState<FinanceImportType | null>(null);
  const [importMenuOpen, setImportMenuOpen] = useState(false);
  // Whoever may add a kind of record may import it; the API checks the same.
  const permissions = useAppSelector((state) => state.auth.user?.permissions);
  const importOptions = IMPORT_OPTIONS.filter(([type]) =>
    permissions?.includes(`${type}.create`),
  );
  const importButtonRef = useRef<HTMLButtonElement | null>(null);
  const exportButtonRef = useRef<HTMLButtonElement | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<FinanceExportFormat | null>(null);

  const [selectedAccountId, setSelectedAccountId] = useState<
    number | null | "default"
  >("default");
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  const resolvedSelectedAccountId =
    selectedAccountId === "default" ? (budgetsData?.[0]?.id ?? null) : selectedAccountId;

  // currentData, not data: never show the previous account's credit while the
  // newly selected account's incomes load.
  const {
    currentData: accountIncomes,
    isFetching: isIncomesFetching,
    isError: isIncomesError,
  } = useGetBudgetIncomesQuery(
    { budget_id: resolvedSelectedAccountId ?? undefined },
    { skip: resolvedSelectedAccountId == null },
  );

  // Latest received date wins; for several on one day, the last one entered.
  const recentCredit = useMemo(
    () =>
      [...(accountIncomes ?? [])].sort(
        (a, b) =>
          b.received_at.localeCompare(a.received_at) || b.id - a.id,
      )[0],
    [accountIncomes],
  );

  const [expensesViewMode, setExpensesViewMode] =
    useState<FinanceViewMode>("table");
  const [budgetsViewMode, setBudgetsViewMode] =
    useState<FinanceViewMode>("table");
  const [filterCategoryId, setFilterCategoryId] = useState<number | "">("");
  const [filterUnitId, setFilterUnitId] = useState<number | "">("");
  const [filterBudgetId, setFilterBudgetId] = useState<number | "">("");
  const [filterPeriod, setFilterPeriod] = useState<PeriodFilterKey>("all");
  const [openExpenseDetailId, setOpenExpenseDetailId] = useState<number | null>(
    null,
  );
  const [activeExpenseId, setActiveExpenseId] = useState<number | null>(null);
  const [isExportingExpensePdf, setIsExportingExpensePdf] = useState(false);
  const [openBudgetActionId, setOpenBudgetActionId] = useState<number | null>(
    null,
  );
  const expensesTableRef = useRef<HTMLDivElement>(null);
  const budgetsTableRef = useRef<HTMLDivElement>(null);
  const expenseActionButtonRef = useRef<HTMLButtonElement | null>(null);
  const budgetActionButtonRef = useRef<HTMLButtonElement | null>(null);
  const expenseSliderRef = useRef<HTMLDivElement>(null);

  const summaryCards = useMemo((): SummaryCard[] => {
    const selected =
      resolvedSelectedAccountId != null
        ? (budgetsData ?? []).find((b) => b.id === resolvedSelectedAccountId)
        : undefined;

    const symbol =
      selected?.currency?.symbol || selected?.currency?.code || "₦";

    const fmtCurrency = (value: number | string | undefined | null) => {
      const n = typeof value === "string" ? Number(value) : (value ?? null);
      if (n == null || Number.isNaN(n)) return `${symbol}—`;
      return formatMoney(symbol, n);
    };

    if (selected) {
      const { opening, allocated, expense, available } =
        getAccountFigures(selected);

      return [
        {
          id: "opening",
          label: "Opening Balance",
          value: fmtCurrency(opening),
          icon: "mdi:wallet-outline",
          info: "The amount entered when this account was created, before any income or expense.",
        },
        {
          id: "allocated",
          label: "Total Allocated Amount",
          value: fmtCurrency(allocated),
          icon: "mdi:cash-plus",
          info: "All the money put into this account: its opening balance plus every income recorded on it.",
          formula: "Opening Balance + Total Income",
        },
        {
          id: "expense",
          label: "Total Expense",
          value: fmtCurrency(expense),
          icon: "mdi:cash-minus",
          info: "The total cost of every expense charged to this account.",
        },
        {
          id: "available",
          label: "Available",
          value: fmtCurrency(available),
          icon: "mdi:scale-balance",
          info: "What is left to spend on this account. The total allocated amount already includes the opening balance.",
          formula: "Total Allocated Amount − Total Expense",
        },
      ];
    }

    return [
      {
        id: "total_expense",
        label: "Total Expense",
        value: fmtCurrency(dashboard?.total_expense),
        icon: "mdi:credit-card-outline",
        info: "The total cost of every expense on all accounts. Amounts in different currencies are added together without conversion.",
      },
      {
        id: "monthly",
        label: "Monthly",
        value: fmtCurrency(dashboard?.current_month_expense),
        icon: "mdi:calendar-month-outline",
        info: "The total cost of expenses entered into the system this calendar month, on all accounts. It goes by the day the expense was entered, not the expense date. Currencies are not converted.",
      },
      {
        id: "quarterly",
        label: "Quarterly",
        value: fmtCurrency(dashboard?.current_quarter_expense),
        icon: "mdi:calendar-blank-outline",
        info: "The total cost of expenses entered into the system this calendar quarter, on all accounts. It goes by the day the expense was entered, not the expense date. Currencies are not converted.",
      },
      {
        id: "accounts",
        label: "Accounts",
        value: fmtCurrency(dashboard?.budget),
        icon: "mdi:bank-outline",
        info: "The opening balances of all accounts added together. Income and expenses are not included, and currencies are not converted.",
      },
    ];
  }, [dashboard, resolvedSelectedAccountId, budgetsData]);

  const expenses: ExpenseRow[] = useMemo(() => {
    if (!expensesData) return [];

    return expensesData.map((expense: FinanceExpense) => {
      const expenseDateSource = expense.date || expense.created_at;

      return {
        id: expense.id,
        expenseId: `EXP-${expense.id.toString().padStart(5, "0")}`,
        date: new Date(expenseDateSource).toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }),
        createdAt: expenseDateSource,
        category: expense.expense_category?.name ?? "-",
        categoryId: expense.expense_category_id ?? 0,
        partName: expense.part_name,
        partNumber: expense.part_number,
        quantity: expense.quantity,
        unit: expense.unit?.name ?? "-",
        unitId: expense.unit_id,
        expenseType: expense.expense_type?.name ?? "-",
        currencySymbol:
          expense.budget?.currency?.symbol ?? expense.budget?.currency?.code ?? "₦",
        unitCost: expense.unit_cost,
        totalCost: expense.total_cost,
        budgetId: expense.budget_id,
        budgetName: expense.budget?.name ?? "-",
        paymentStatus: expense.payment_status ?? null,
        paidAt: expense.paid_at ?? null,
      };
    });
  }, [expensesData]);

  useEffect(() => {
    const routeState = location.state as
      | {
          activeTab?: FinanceTabKey;
          expenseId?: number;
        }
      | undefined;

    if (!routeState) return;

    if (routeState.activeTab === "expenses" || routeState.activeTab === "budgets") {
      setActiveTab(routeState.activeTab);
    }

    if (typeof routeState.expenseId === "number") {
      setActiveExpenseId(routeState.expenseId);
      setOpenExpenseDetailId(null);
    }

    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, location.state, navigate]);

  const budgets: BudgetRow[] = useMemo(() => {
    if (!budgetsData) return [];

    return budgetsData.map((budget: FinanceBudget) => {
      const { allocated, available } = getAccountFigures(budget);

      return {
        id: budget.id,
        name: budget.name,
        category: budget.budget_category?.name ?? budget.expense_category?.name ?? "-",
        categoryId: budget.budget_category_id ?? budget.expense_category_id ?? 0,
        aircraft: budget.asset?.name ?? "-",
        unit: budget.unit?.name ?? "-",
        unitId: budget.unit_id,
        currencySymbol: budget.currency?.symbol || budget.currency?.code || "₦",
        allocated,
        remaining: available,
        period: `${budget.start_date ?? ""} - ${budget.end_date ?? ""}`,
        startDate: budget.start_date,
        endDate: budget.end_date,
        createdAt: budget.created_at,
      };
    });
  }, [budgetsData]);

  const expenseCategories = (expenseCategoriesData ?? []) as
    | FinanceExpenseCategory[]
    | [];

  const unitOptions = (unitsData ?? []) as Unit[];

  const filteredExpenses = useMemo(() => {
    const now = new Date();
    const nowMonth = now.getMonth();
    const nowYear = now.getFullYear();
    const nowQuarter = Math.floor(nowMonth / 3);

    return expenses.filter((row) => {
      if (filterCategoryId !== "" && row.categoryId !== filterCategoryId) {
        return false;
      }

      if (filterUnitId !== "" && row.unitId !== filterUnitId) {
        return false;
      }

      if (filterBudgetId !== "" && row.budgetId !== filterBudgetId) {
        return false;
      }

      if (filterPeriod !== "all") {
        const rowDate = new Date(row.createdAt);
        const rowMonth = rowDate.getMonth();
        const rowYear = rowDate.getFullYear();
        const rowQuarter = Math.floor(rowMonth / 3);

        if (filterPeriod === "month") {
          if (rowYear !== nowYear || rowMonth !== nowMonth) return false;
        } else if (filterPeriod === "quarter") {
          if (rowYear !== nowYear || rowQuarter !== nowQuarter) return false;
        } else if (filterPeriod === "year") {
          if (rowYear !== nowYear) return false;
        }
      }

      return true;
    });
  }, [expenses, filterBudgetId, filterCategoryId, filterPeriod, filterUnitId]);

  const hasExpenseFilters =
    filterCategoryId !== "" ||
    filterUnitId !== "" ||
    filterBudgetId !== "" ||
    filterPeriod !== "all";

  const filteredBudgets = useMemo(() => {
    const now = new Date();
    const nowMonth = now.getMonth();
    const nowYear = now.getFullYear();
    const nowQuarter = Math.floor(nowMonth / 3);

    return budgets.filter((row) => {
      if (filterCategoryId !== "" && row.categoryId !== filterCategoryId) {
        return false;
      }

      if (filterUnitId !== "" && row.unitId !== filterUnitId) {
        return false;
      }

      if (filterPeriod !== "all") {
        const rowDate = new Date(row.startDate);
        const rowMonth = rowDate.getMonth();
        const rowYear = rowDate.getFullYear();
        const rowQuarter = Math.floor(rowMonth / 3);

        if (filterPeriod === "month") {
          if (rowYear !== nowYear || rowMonth !== nowMonth) return false;
        } else if (filterPeriod === "quarter") {
          if (rowYear !== nowYear || rowQuarter !== nowQuarter) return false;
        } else if (filterPeriod === "year") {
          if (rowYear !== nowYear) return false;
        }
      }

      return true;
    });
  }, [budgets, filterCategoryId, filterPeriod, filterUnitId]);

  const hasBudgetFilters =
    filterCategoryId !== "" || filterUnitId !== "" || filterPeriod !== "all";

  const isSummaryError = isDashboardError;

  const handleOpenPrimaryAction = () => {
    if (activeTab === "budgets") {
      navigate("/dashboard/finance/budgets/add");
    } else {
      navigate("/dashboard/finance/add");
    }
  };

  const [deleteExpense] = useDeleteExpenseMutation();
  const [deleteBudget] = useDeleteBudgetMutation();

  const handleDeleteExpense = async (id: number) => {
    if (!window.confirm("Delete this expense? This action cannot be undone.")) return;
    try {
      await deleteExpense(id).unwrap();
      dispatch(showToast({ message: "Expense deleted successfully", type: "success" }));
      setOpenExpenseDetailId(null);
    } catch {
      dispatch(showToast({ message: "Failed to delete expense", type: "error" }));
    }
  };

  const handleDeleteBudget = async (id: number) => {
    if (!window.confirm("Delete this budget? This action cannot be undone.")) return;
    try {
      await deleteBudget(id).unwrap();
      dispatch(showToast({ message: "Budget deleted successfully", type: "success" }));
      setOpenBudgetActionId(null);
    } catch {
      dispatch(showToast({ message: "Failed to delete budget", type: "error" }));
    }
  };

  useClickOutside(accountMenuRef, () => setAccountMenuOpen(false), accountMenuOpen);

  const selectedAccount = useMemo(
    () =>
      resolvedSelectedAccountId != null
        ? (budgetsData ?? []).find((b) => b.id === resolvedSelectedAccountId) ?? null
        : null,
    [resolvedSelectedAccountId, budgetsData],
  );

  const activeExpense = useMemo(
    () => (expensesData ?? []).find((expense) => expense.id === activeExpenseId),
    [activeExpenseId, expensesData],
  );

  const activeExpenseRow = useMemo(
    () => expenses.find((expense) => expense.id === activeExpenseId),
    [activeExpenseId, expenses],
  );

  const openExpenseDetail = useMemo(
    () =>
      openExpenseDetailId != null
        ? (filteredExpenses.find((e) => e.id === openExpenseDetailId) ?? null)
        : null,
    [filteredExpenses, openExpenseDetailId],
  );

  const openBudgetAction = useMemo(
    () =>
      openBudgetActionId != null
        ? (filteredBudgets.find((b) => b.id === openBudgetActionId) ?? null)
        : null,
    [filteredBudgets, openBudgetActionId],
  );

  const handleGenerateReport = () => {
    if (resolvedSelectedAccountId == null) {
      dispatch(
        showToast({
          message: "Select an account to generate its statement",
          type: "info",
        }),
      );
      return;
    }
    navigate(`/dashboard/finance/budgets/${resolvedSelectedAccountId}/statement`, {
      state: { from: "/dashboard/finance", fromLabel: "Finance" },
    });
  };

  const handleViewBudget = (id: number) => {
    navigate(`/dashboard/finance/budgets/${id}`, {
      state: { from: "/dashboard/finance", fromLabel: "Finance" },
    });
  };

  const handleViewExpense = (id: number) => {
    setActiveExpenseId(id);
    setOpenExpenseDetailId(null);
  };

  const handleEditExpense = (id: number) => {
    const expenseToEdit = (expensesData ?? []).find((expense) => expense.id === id);

    if (!expenseToEdit) {
      dispatch(showToast({ message: "Expense record not found", type: "error" }));
      return;
    }

    setOpenExpenseDetailId(null);
    setActiveExpenseId(null);

    navigate("/dashboard/finance/add", {
      state: {
        mode: "edit",
        expense: expenseToEdit,
      },
    });
  };

  /** Exports the list on screen (filters applied), with amounts and totals. */
  const handleExport = async (format: FinanceExportFormat) => {
    setExportMenuOpen(false);
    setExportingFormat(format);
    const filters = [
      filterPeriod !== "all" ? `Period: this ${filterPeriod}` : null,
      filterCategoryId !== "" ? `Category: ${expenseCategories.find((c) => c.id === filterCategoryId)?.name ?? filterCategoryId}` : null,
      filterUnitId !== "" ? `Unit: ${unitOptions.find((u) => u.id === filterUnitId)?.name ?? filterUnitId}` : null,
      activeTab === "expenses" && filterBudgetId !== ""
        ? `Account: ${budgetsData?.find((b) => b.id === filterBudgetId)?.name ?? filterBudgetId}`
        : null,
    ].filter(Boolean);
    const subtitle = filters.length ? filters.join(" · ") : undefined;

    try {
      if (activeTab === "expenses") {
        const ids = new Set(filteredExpenses.map((row) => row.id));
        await exportFinanceList(format, expenseExport((expensesData ?? []).filter((e) => ids.has(e.id)), subtitle));
      } else {
        const ids = new Set(filteredBudgets.map((row) => row.id));
        await exportFinanceList(
          format,
          accountExport((budgetsData ?? []).filter((b) => ids.has(b.id)), expensesData ?? [], subtitle),
        );
      }
    } catch {
      dispatch(showToast({ message: "The export could not be created.", type: "error" }));
    } finally {
      setExportingFormat(null);
    }
  };

  const handleDownloadExpensePdf = async () => {
    if (!activeExpenseRow || !expenseSliderRef.current) return;

    try {
      setIsExportingExpensePdf(true);
      await downloadElementAsPdf({
        element: expenseSliderRef.current,
        fileName: `expense-${activeExpenseRow.expenseId}`,
      });
      dispatch(showToast({ message: "Expense PDF exported", type: "success" }));
    } catch {
      dispatch(showToast({ message: "Failed to export expense PDF", type: "error" }));
    } finally {
      setIsExportingExpensePdf(false);
    }
  };

  return (
    <div className="px-2 sm:px-0 space-y-4">
      {location.state?.from && (
        <div className="flex items-center">
          <BackButton fallbackUrl="/dashboard" />
        </div>
      )}
      {/* Account selector + report */}
      <section className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2" ref={accountMenuRef}>
          <span className="text-[11px] sm:text-xs uppercase tracking-wide text-gray-400">
            Account:
          </span>
          <div className="relative">
            <button
              type="button"
              onClick={() => setAccountMenuOpen((v) => !v)}
              className="inline-flex items-center gap-2 rounded-md border border-[#0A4D66]/50 bg-[#001219] px-3 py-1.5 text-xs sm:text-sm text-white hover:bg-[#0A4D66]/20"
            >
              <Icon icon="mdi:bank-outline" className="w-4 h-4 text-[#7FD5FF]" />
              <span>
                {selectedAccount
                  ? `${selectedAccount.name}${selectedAccount.currency?.code ? ` (${selectedAccount.currency.code})` : ""}`
                  : "All Accounts"}
              </span>
              <Icon icon="mdi:chevron-down" className="w-4 h-4 text-gray-400" />
            </button>

            {accountMenuOpen && (
              <div className="absolute left-0 top-full z-30 mt-1 w-72 rounded-md border border-[#0A4D66]/50 bg-[#001219] shadow-xl max-h-80 overflow-y-auto">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAccountId(null);
                    setAccountMenuOpen(false);
                  }}
                  className={cn(
                    "w-full px-3 py-2 text-left text-xs sm:text-sm hover:bg-[#0A4D66]/30",
                    resolvedSelectedAccountId == null
                      ? "text-[#7FD5FF]"
                      : "text-gray-200",
                  )}
                >
                  All Accounts (overview)
                </button>
                {isBudgetsLoading && (budgetsData ?? []).length === 0 ? (
                  <div className="px-3 py-2 text-xs text-gray-400">Loading...</div>
                ) : (budgetsData ?? []).length === 0 ? (
                  <div className="px-3 py-2 text-xs text-gray-400">
                    No accounts yet.
                  </div>
                ) : (
                  (budgetsData ?? []).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setSelectedAccountId(b.id);
                        setAccountMenuOpen(false);
                      }}
                      className={cn(
                        "w-full px-3 py-2 text-left text-xs sm:text-sm hover:bg-[#0A4D66]/30 flex items-center justify-between gap-2",
                        resolvedSelectedAccountId === b.id
                          ? "text-[#7FD5FF]"
                          : "text-gray-200",
                      )}
                    >
                      <span className="truncate">{b.name}</span>
                      <span className="shrink-0 text-[11px] text-gray-400">
                        {b.currency?.code ?? ""}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleGenerateReport}
            disabled={resolvedSelectedAccountId == null}
            className={cn(
              "inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-xs sm:text-sm font-semibold transition-colors",
              resolvedSelectedAccountId == null
                ? "bg-[#0A4D66]/30 text-gray-400 cursor-not-allowed"
                : "bg-emerald-600 text-white hover:bg-emerald-700",
            )}
            title={
              resolvedSelectedAccountId == null
                ? "Select an account to generate a statement"
                : "Generate account statement"
            }
          >
            <Icon icon="mdi:file-document-outline" className="w-4 h-4" />
            <span>Generate Report</span>
          </button>

          <button
            type="button"
            ref={exportButtonRef}
            onClick={() => setExportMenuOpen((open) => !open)}
            disabled={exportingFormat !== null}
            aria-haspopup="menu"
            aria-expanded={exportMenuOpen}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/60 hover:text-slate-900 dark:hover:text-white shadow-sm transition-colors whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-[#0284C7] disabled:opacity-60"
          >
            <Icon icon="mdi:download" className="w-4 h-4 text-slate-700 dark:text-slate-300" />
            <span className="text-slate-700 dark:text-slate-200 font-semibold">
              {exportingFormat ? "Exporting..." : activeTab === "budgets" ? "Export Accounts" : "Export Expenses"}
            </span>
            <Icon icon="mdi:chevron-down" className="w-4 h-4 text-slate-700 dark:text-slate-300" />
          </button>

          {importOptions.length > 0 && (
            <button
              type="button"
              ref={importButtonRef}
              onClick={() => setImportMenuOpen((open) => !open)}
              aria-haspopup="menu"
              aria-expanded={importMenuOpen}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/60 hover:text-slate-900 dark:hover:text-white shadow-sm transition-colors whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
            >
              <Icon icon="mdi:upload" className="w-4 h-4 text-slate-700 dark:text-slate-300" />
              <span className="text-slate-700 dark:text-slate-200 font-semibold">Import</span>
              <Icon icon="mdi:chevron-down" className="w-4 h-4 text-slate-700 dark:text-slate-300" />
            </button>
          )}

          <button
            type="button"
            className="inline-flex items-center gap-2 px-3 sm:px-4 py-1.5 rounded bg-[#0369A1] text-white text-xs sm:text-sm font-medium hover:bg-[#0369A1]/90 transition-colors"
            onClick={handleOpenPrimaryAction}
          >
            <Icon icon="mdi:plus" className="w-4 h-4" />
            <span>
              {activeTab === "budgets" ? "Add Account" : "Add Expense"}
            </span>
          </button>
        </div>
      </section>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-4">
        {isDashboardLoading
          ? summaryCards.map((card) => (
              <div
                key={card.id}
                className="h-24 sm:h-28 bg-[#001219] border border-[#0A4D66]/40 rounded-xl flex items-center justify-between px-4"
              >
                <div className="space-y-2 flex-1">
                  <div className="h-3 w-24 bg-[#001219] rounded-full animate-pulse" />
                  <div className="h-6 w-20 bg-[#001219] rounded-full animate-pulse" />
                </div>
                <div className="w-10 h-10 rounded bg-[#001219] animate-pulse" />
              </div>
            ))
          : summaryCards.map((card) => (
              <div
                key={card.id}
                className={cn(
                  "min-h-24 sm:min-h-28 min-w-0 rounded-xl flex items-center justify-between gap-2 px-4 py-3 border border-[#0A4D66]/40",
                  "bg-[#001219]",
                )}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] sm:text-xs uppercase tracking-wide text-gray-400">
                    {card.label}
                    <InfoTip title={card.label} formula={card.formula}>
                      {card.info}
                    </InfoTip>
                  </p>
                  <p
                    className="text-lg sm:text-xl xl:text-2xl 2xl:text-3xl font-semibold text-white mt-1 tabular-nums break-all leading-tight"
                    title={isSummaryError ? undefined : card.value}
                  >
                    {isSummaryError ? "₦—" : card.value}
                  </p>
                </div>
                <div className="shrink-0 w-10 h-10 rounded bg-[#001219] flex items-center justify-center">
                  <Icon icon={card.icon} className="w-5 h-5 text-white" />
                </div>
              </div>
            ))}
      </section>

      {selectedAccount && (
        <p className="mb-4 text-xs sm:text-sm text-gray-400">
          Recent Credit:{" "}
          {accountIncomes ? (
            recentCredit ? (
              <>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {formatMoney(
                    selectedAccount.currency?.symbol ||
                      selectedAccount.currency?.code ||
                      "₦",
                    Number(recentCredit.amount),
                  )}
                </span>
                {` from ${recentCredit.source} on ${new Date(
                  recentCredit.received_at,
                ).toLocaleDateString("en-GB", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                })}`}
              </>
            ) : (
              "No income recorded yet"
            )
          ) : isIncomesFetching ? (
            "Loading..."
          ) : isIncomesError ? (
            "Could not be loaded"
          ) : (
            "—"
          )}
        </p>
      )}

      <section className="bg-[#001219] border border-[#0A4D66]/40 rounded-xl overflow-visible min-h-90">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-[#0A4D66]/40 bg-[#001219]">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setActiveTab("expenses")}
                className={cn(
                  "px-3 py-1.5 text-xs sm:text-sm rounded-md border border-transparent",
                  activeTab === "expenses"
                    ? "bg-[#0A4D66] text-white border-[#0A4D66]"
                    : "text-gray-300",
                )}
              >
                Expenses
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("budgets")}
                className={cn(
                  "px-3 py-1.5 text-xs sm:text-sm rounded-md border border-transparent",
                  activeTab === "budgets"
                    ? "bg-[#0A4D66] text-white border-[#0A4D66]"
                    : "text-gray-300",
                )}
              >
                Accounts
              </button>
            </div>
            <div className="hidden sm:flex items-center gap-1 rounded-md border border-[#0A4D66]/40 bg-[#001219] p-1">
              <button
                type="button"
                onClick={() =>
                  activeTab === "expenses"
                    ? setExpensesViewMode("table")
                    : setBudgetsViewMode("table")
                }
                className={cn(
                  "inline-flex items-center justify-center w-7 h-7 rounded text-gray-300",
                  (activeTab === "expenses"
                    ? expensesViewMode === "table"
                    : budgetsViewMode === "table") && "bg-[#0A4D66] text-white",
                )}
              >
                <Icon icon="mdi:view-list-outline" className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  activeTab === "expenses"
                    ? setExpensesViewMode("grid")
                    : setBudgetsViewMode("grid")
                }
                className={cn(
                  "inline-flex items-center justify-center w-7 h-7 rounded text-gray-300",
                  (activeTab === "expenses"
                    ? expensesViewMode === "grid"
                    : budgetsViewMode === "grid") && "bg-[#0A4D66] text-white",
                )}
              >
                <Icon icon="mdi:view-grid-outline" className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="px-3 py-1.5 rounded border border-[#0A4D66]/40 bg-[#001219] text-xs text-gray-200"
            >
              {activeTab === "expenses"
                ? filteredExpenses.length
                : filteredBudgets.length}
            </button>

            {activeTab === "expenses" && (
              <div className="hidden lg:flex flex-wrap items-center gap-2">
                <SearchableSelect
                  placeholder="All Category"
                  searchPlaceholder="Search category..."
                  buttonClassName="h-8 py-0 text-xs"
                  className="w-36"
                  options={expenseCategories.map((category) => ({
                    value: category.id,
                    label: category.name,
                  }))}
                  value={filterCategoryId === "" ? null : filterCategoryId}
                  onChange={(value) =>
                    setFilterCategoryId(value === null ? "" : Number(value))
                  }
                />

                <SearchableSelect
                  placeholder="All Units"
                  searchPlaceholder="Search unit..."
                  buttonClassName="h-8 py-0 text-xs"
                  className="w-36"
                  options={unitOptions.map((unit) => ({
                    value: unit.id,
                    label: unit.name,
                  }))}
                  value={filterUnitId === "" ? null : filterUnitId}
                  onChange={(value) =>
                    setFilterUnitId(value === null ? "" : Number(value))
                  }
                />

                <SearchableSelect
                  placeholder="All Budget"
                  searchPlaceholder="Search budget..."
                  buttonClassName="h-8 py-0 text-xs"
                  className="w-36"
                  options={budgets.map((budget) => ({
                    value: budget.id,
                    label: budget.name,
                  }))}
                  value={filterBudgetId === "" ? null : filterBudgetId}
                  onChange={(value) =>
                    setFilterBudgetId(value === null ? "" : Number(value))
                  }
                />

                <div className="relative">
                  <select
                    value={filterPeriod}
                    onChange={(e) =>
                      setFilterPeriod(e.target.value as PeriodFilterKey)
                    }
                    className="h-8 pl-3 pr-8 rounded border border-[#0A4D66]/40 bg-[#001219] text-xs text-gray-200 outline-none appearance-none"
                  >
                    <option value="all">Period</option>
                    <option value="month">This Month</option>
                    <option value="quarter">This Quarter</option>
                    <option value="year">This Year</option>
                  </select>
                  <Icon
                    icon="mdi:chevron-down"
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none"
                  />
                </div>
              </div>
            )}

            {activeTab === "budgets" && (
              <div className="hidden lg:flex flex-wrap items-center gap-2">
                <SearchableSelect
                  placeholder="All Category"
                  searchPlaceholder="Search category..."
                  buttonClassName="h-8 py-0 text-xs"
                  className="w-36"
                  options={expenseCategories.map((category) => ({
                    value: category.id,
                    label: category.name,
                  }))}
                  value={filterCategoryId === "" ? null : filterCategoryId}
                  onChange={(value) =>
                    setFilterCategoryId(value === null ? "" : Number(value))
                  }
                />

                <SearchableSelect
                  placeholder="All Units"
                  searchPlaceholder="Search unit..."
                  buttonClassName="h-8 py-0 text-xs"
                  className="w-36"
                  options={unitOptions.map((unit) => ({
                    value: unit.id,
                    label: unit.name,
                  }))}
                  value={filterUnitId === "" ? null : filterUnitId}
                  onChange={(value) =>
                    setFilterUnitId(value === null ? "" : Number(value))
                  }
                />

                <div className="relative">
                  <select
                    value={filterPeriod}
                    onChange={(e) =>
                      setFilterPeriod(e.target.value as PeriodFilterKey)
                    }
                    className="h-8 pl-3 pr-8 rounded border border-[#0A4D66]/40 bg-[#001219] text-xs text-gray-200 outline-none appearance-none"
                  >
                    <option value="all">Period</option>
                    <option value="month">This Month</option>
                    <option value="quarter">This Quarter</option>
                    <option value="year">This Year</option>
                  </select>
                  <Icon
                    icon="mdi:chevron-down"
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none"
                  />
                </div>
              </div>
            )}

          </div>
        </div>

        {activeTab === "expenses" && expensesViewMode === "table" && (
          <div ref={expensesTableRef} className="overflow-x-auto">
            <table className="min-w-full text-xs sm:text-sm text-gray-200">
              <thead>
                <tr className="bg-[#001219] border-b border-[#0A4D66]/40 text-[11px] sm:text-xs text-gray-400 uppercase tracking-wide">
                  <th className="px-4 sm:px-6 py-3 text-left">
                    Item Description
                  </th>
                  <th className="px-4 py-3 text-left">Expense ID</th>
                  <th className="px-4 py-3 text-left">Category</th>
                  <th className="px-4 py-3 text-left">Quantity</th>
                  <th className="px-4 py-3 text-left">Unit Cost</th>
                  <th className="px-4 py-3 text-right">Total Cost</th>
                  <th className="px-4 py-3 text-left">Payment</th>
                  <th className="px-4 py-3 text-left">Budget</th>
                  <th className="px-4 py-3 text-left">Date</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {isExpensesLoading && expenses.length === 0 ? (
                  <tr>
                    <td
                      colSpan={10}
                      className="px-4 sm:px-6 py-6 text-center text-gray-400"
                    >
                      <div className="inline-flex items-center gap-2">
                        <span className="h-4 w-4 border-2 border-[#0A4D66]/60 border-t-transparent rounded-full animate-spin" />
                        <span>Loading expenses...</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredExpenses.length === 0 ? (
                  <tr>
                    <td
                      colSpan={10}
                      className="px-4 sm:px-6 py-6 text-center text-gray-400"
                    >
                      {isExpensesError && expenses.length === 0
                        ? "Failed to load expenses."
                        : hasExpenseFilters
                          ? "No expenses match filters."
                          : "No expenses recorded yet."}
                    </td>
                  </tr>
                ) : (
                  filteredExpenses.map((row, index) => (
                    <tr
                      key={row.id}
                      tabIndex={0}
                      role="button"
                      title="Click to view expense details"
                      onClick={(e) => onInteractiveRowClick(e, () => handleViewExpense(row.id))}
                      onKeyDown={(e) => onInteractiveRowKeyDown(e, () => handleViewExpense(row.id))}
                      className={cn(
                        "border-t border-[#0A4D66]/40 cursor-pointer hover:bg-[#0A4D66]/20 transition-colors focus:outline-none focus:ring-1 focus:ring-[#7FD5FF]/50",
                        index % 2 === 0 ? "bg-[#001219]" : "bg-[#001825]",
                        activeExpenseId === row.id && "bg-[#0A4D66]/30",
                      )}
                    >
                      <td className="px-4 sm:px-6 py-3 align-middle text-white">
                        {row.partName}
                      </td>
                      <td className="px-4 sm:px-6 py-3 align-middle text-white">
                        {row.expenseId}
                      </td>
                      <td className="px-4 py-3 align-middle text-white">
                        {row.category}
                      </td>
                      <td className="px-4 py-3 align-middle text-white">
                        {row.quantity}
                      </td>
                      <td className="px-4 py-3 align-middle text-white">
                        {row.currencySymbol}
                        {row.unitCost.toLocaleString()}
                      </td>
                      <td className="px-4 sm:px-6 py-3 align-middle text-right text-white">
                        {row.currencySymbol}
                        {row.totalCost.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 align-middle">
                        <PaymentBadge status={row.paymentStatus} />
                      </td>
                      <td className="px-4 py-3 align-middle text-white">
                        {row.budgetName}
                      </td>
                      <td className="px-4 py-3 align-middle text-white">
                        {row.date}
                      </td>
                      <td className="px-4 sm:px-6 py-3 align-middle text-right">
                        <button
                          type="button"
                          ref={openExpenseDetailId === row.id ? expenseActionButtonRef : undefined}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (openExpenseDetailId === row.id) {
                              setOpenExpenseDetailId(null);
                            } else {
                              expenseActionButtonRef.current = e.currentTarget;
                              setOpenExpenseDetailId(row.id);
                            }
                          }}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-full hover:bg-[#0A4D66]/40 text-gray-300 focus:outline-none focus:ring-1 focus:ring-[#7FD5FF]/50"
                        >
                          <Icon icon="mdi:dots-vertical" className="w-5 h-5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === "expenses" && expensesViewMode === "grid" && (
          <div className="p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {isExpensesLoading && expenses.length === 0
              ? Array.from({ length: 6 }).map((_, index) => (
                  <div
                    key={index}
                    className="bg-[#001825] border border-[#0A4D66]/40 rounded-lg p-4 space-y-3"
                  >
                    <div className="h-4 w-32 bg-[#001219] rounded-full animate-pulse" />
                    <div className="h-3 w-40 bg-[#001219] rounded-full animate-pulse" />
                    <div className="h-3 w-24 bg-[#001219] rounded-full animate-pulse" />
                  </div>
                ))
              : filteredExpenses.map((row) => (
                  <div
                    key={row.id}
                    tabIndex={0}
                    role="button"
                    title="Click to view expense details"
                    onClick={(e) => onInteractiveRowClick(e, () => handleViewExpense(row.id))}
                    onKeyDown={(e) => onInteractiveRowKeyDown(e, () => handleViewExpense(row.id))}
                    className="bg-[#001825] border border-[#0A4D66]/40 rounded-lg p-4 space-y-2 text-xs sm:text-sm text-gray-200 cursor-pointer hover:border-[#7FD5FF]/50 transition-colors focus:outline-none focus:ring-1 focus:ring-[#7FD5FF]/50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-white">
                          {row.partName}
                        </p>
                        <p className="text-[11px] text-gray-400">
                          {row.partNumber} • {row.expenseId}
                        </p>
                      </div>
                      <div className="text-right text-xs">
                        <p className="text-gray-400">Total Cost</p>
                        <p className="font-semibold text-white">
                          {row.currencySymbol}
                          {row.totalCost.toLocaleString()}
                        </p>
                        <PaymentBadge status={row.paymentStatus} />
                      </div>
                    </div>
                    <p className="text-[11px] text-gray-400">
                      {row.category} • {row.budgetName}
                    </p>
                    <p className="text-[11px] text-gray-400">{row.expenseId}</p>
                    <p className="text-[11px] text-gray-500">{row.date}</p>
                  </div>
                ))}
            {filteredExpenses.length === 0 &&
              !isExpensesLoading &&
              !isExpensesError && (
                <div className="col-span-full text-center text-gray-400 text-xs sm:text-sm py-6">
                  {hasExpenseFilters
                    ? "No expenses match filters."
                    : "No expenses recorded yet."}
                </div>
              )}
            {isExpensesError && !isExpensesLoading && (
              <div className="col-span-full text-center text-gray-400 text-xs sm:text-sm py-6">
                Failed to load expenses.
              </div>
            )}
          </div>
        )}

        {activeTab === "budgets" && budgetsViewMode === "table" && (
          <div ref={budgetsTableRef} className="overflow-x-auto">
            <table className="min-w-full text-xs sm:text-sm text-gray-200">
              <thead>
                <tr className="bg-[#001219] border-b border-[#0A4D66]/40 text-[11px] sm:text-xs text-gray-400 uppercase tracking-wide">
                  <th className="px-4 sm:px-6 py-3 text-left">Budget ID</th>
                  <th className="px-4 py-3 text-left">Budget Name</th>
                  <th className="px-4 py-3 text-left">Category</th>
                  <th className="px-4 py-3 text-left">Allocated Budget</th>
                  <th className="px-4 py-3 text-left">Remaining Amount</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  <th className="px-4 py-3 text-left">Start Date</th>
                  <th className="px-4 py-3 text-left">End Date</th>
                  <th className="px-4 py-3 text-left">Date Created</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {isBudgetsLoading && budgets.length === 0 ? (
                  <tr>
                    <td
                      colSpan={11}
                      className="px-4 sm:px-6 py-6 text-center text-gray-400"
                    >
                      <div className="inline-flex items-center gap-2">
                        <span className="h-4 w-4 border-2 border-[#0A4D66]/60 border-t-transparent rounded-full animate-spin" />
                        <span>Loading budgets...</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredBudgets.length === 0 ? (
                  <tr>
                    <td
                      colSpan={11}
                      className="px-4 sm:px-6 py-6 text-center text-gray-400"
                    >
                      {isBudgetsError && budgets.length === 0
                        ? "Failed to load budgets."
                        : hasBudgetFilters
                          ? "No budgets match filters."
                          : "No budgets found."}
                    </td>
                  </tr>
                ) : (
                  filteredBudgets.map((budget, index) => (
                    <tr
                      key={budget.id}
                      tabIndex={0}
                      role="button"
                      title="Click to view budget details"
                      onClick={(e) => onInteractiveRowClick(e, () => handleViewBudget(budget.id))}
                      onKeyDown={(e) => onInteractiveRowKeyDown(e, () => handleViewBudget(budget.id))}
                      className={cn(
                        "border-t border-[#0A4D66]/40 cursor-pointer hover:bg-[#0A4D66]/20 transition-colors focus:outline-none focus:ring-1 focus:ring-[#7FD5FF]/50",
                        index % 2 === 0 ? "bg-[#001219]" : "bg-[#001825]",
                      )}
                    >
                      <td className="px-4 sm:px-6 py-3 align-middle text-white">
                        {`BUD-${budget.id.toString().padStart(5, "0")}`}
                      </td>
                      <td className="px-4 py-3 align-middle text-white">
                        {budget.name}
                      </td>
                      <td className="px-4 py-3 align-middle text-white">
                        {budget.category}
                      </td>
                      <td className="px-4 py-3 align-middle text-white">
                        {formatMoney(budget.currencySymbol, budget.allocated)}
                      </td>
                      <td className="px-4 py-3 align-middle text-white">
                        {formatMoney(budget.currencySymbol, budget.remaining)}
                      </td>
                      <td className="px-4 py-3 align-middle text-white">
                        Active
                      </td>
                      <td className="px-4 py-3 align-middle text-white">
                        {new Date(budget.startDate).toLocaleDateString(
                          "en-GB",
                          {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          },
                        )}
                      </td>
                      <td className="px-4 py-3 align-middle text-white">
                        {new Date(budget.endDate).toLocaleDateString("en-GB", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}
                      </td>
                      <td className="px-4 py-3 align-middle text-white">
                        {new Date(budget.createdAt).toLocaleDateString(
                          "en-GB",
                          {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          },
                        )}
                      </td>
                      <td className="px-4 sm:px-6 py-3 align-middle text-right">
                        <button
                          type="button"
                          ref={openBudgetActionId === budget.id ? budgetActionButtonRef : undefined}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (openBudgetActionId === budget.id) {
                              setOpenBudgetActionId(null);
                            } else {
                              budgetActionButtonRef.current = e.currentTarget;
                              setOpenBudgetActionId(budget.id);
                            }
                          }}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-full hover:bg-[#0A4D66]/40 text-gray-300 focus:outline-none focus:ring-1 focus:ring-[#7FD5FF]/50"
                        >
                          <Icon icon="mdi:dots-vertical" className="w-5 h-5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === "budgets" && budgetsViewMode === "grid" && (
          <div className="p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {isBudgetsLoading && budgets.length === 0
              ? Array.from({ length: 6 }).map((_, index) => (
                  <div
                    key={index}
                    className="bg-[#001825] border border-[#0A4D66]/40 rounded-lg p-4 space-y-3"
                  >
                    <div className="h-4 w-32 bg-[#001219] rounded-full animate-pulse" />
                    <div className="h-3 w-40 bg-[#001219] rounded-full animate-pulse" />
                    <div className="h-3 w-24 bg-[#001219] rounded-full animate-pulse" />
                  </div>
                ))
              : filteredBudgets.map((budget) => (
                  <div
                    key={budget.id}
                    tabIndex={0}
                    role="button"
                    title="Click to view budget details"
                    onClick={(e) => onInteractiveRowClick(e, () => handleViewBudget(budget.id))}
                    onKeyDown={(e) => onInteractiveRowKeyDown(e, () => handleViewBudget(budget.id))}
                    className="bg-[#001825] border border-[#0A4D66]/40 rounded-lg p-4 space-y-2 text-xs sm:text-sm text-gray-200 cursor-pointer hover:border-[#7FD5FF]/50 transition-colors focus:outline-none focus:ring-1 focus:ring-[#7FD5FF]/50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-white">
                          {budget.name}
                        </p>
                        <p className="text-[11px] text-gray-400">
                          {budget.category} • {budget.unit}
                        </p>
                      </div>
                      <div className="text-right text-xs">
                        <p className="text-gray-400">Amount</p>
                        <p className="font-semibold text-white">
                          {formatMoney(budget.currencySymbol, budget.allocated)}
                        </p>
                      </div>
                    </div>
                    <p className="text-[11px] text-gray-400">
                      {budget.aircraft}
                    </p>
                    <p className="text-[11px] text-gray-400">{budget.period}</p>
                  </div>
                ))}
            {filteredBudgets.length === 0 &&
              !isBudgetsLoading &&
              !isBudgetsError && (
                <div className="col-span-full text-center text-gray-400 text-xs sm:text-sm py-6">
                  {hasBudgetFilters
                    ? "No budgets match filters."
                    : "No budgets found."}
                </div>
              )}
            {isBudgetsError && !isBudgetsLoading && (
              <div className="col-span-full text-center text-gray-400 text-xs sm:text-sm py-6">
                Failed to load budgets.
              </div>
            )}
          </div>
        )}
      </section>

      {activeExpenseId !== null && activeExpenseRow && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/40"
            onClick={() => setActiveExpenseId(null)}
            aria-hidden="true"
          />
          <aside className="fixed right-0 top-0 z-50 h-full w-full max-w-md bg-[#001219] border-l border-[#0A4D66]/50 shadow-2xl overflow-y-auto">
            <div ref={expenseSliderRef} className="p-5 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-gray-400">
                    Expense Details
                  </p>
                  <h2 className="text-lg font-semibold text-white mt-1">
                    {activeExpenseRow.partName}
                  </h2>
                  <p className="text-xs text-gray-400 mt-1">{activeExpenseRow.expenseId}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveExpenseId(null)}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-full text-gray-300 hover:bg-[#0A4D66]/40"
                >
                  <Icon icon="mdi:close" className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-lg border border-[#0A4D66]/40 bg-[#001825] divide-y divide-[#0A4D66]/30">
                <div className="px-4 py-3 flex items-center justify-between text-sm">
                  <span className="text-gray-400">Category</span>
                  <span className="text-white">{activeExpenseRow.category}</span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between text-sm">
                  <span className="text-gray-400">Budget</span>
                  <span className="text-white">{activeExpenseRow.budgetName}</span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between text-sm">
                  <span className="text-gray-400">Quantity</span>
                  <span className="text-white">{activeExpenseRow.quantity}</span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between text-sm">
                  <span className="text-gray-400">Unit Cost</span>
                  <span className="text-white">
                    {activeExpenseRow.currencySymbol}
                    {activeExpenseRow.unitCost.toLocaleString()}
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between text-sm">
                  <span className="text-gray-400">Total Cost</span>
                  <span className="text-white font-semibold">
                    {activeExpenseRow.currencySymbol}
                    {activeExpenseRow.totalCost.toLocaleString()}
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between text-sm">
                  <span className="text-gray-400">Date</span>
                  <span className="text-white">{activeExpenseRow.date}</span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between text-sm">
                  <span className="text-gray-400">Payment</span>
                  <span className="text-white">
                    <PaymentBadge status={activeExpenseRow.paymentStatus} />
                    {activeExpenseRow.paidAt && <span className="ml-2">{activeExpenseRow.paidAt}</span>}
                  </span>
                </div>
                <div className="px-4 py-3 text-sm">
                  <p className="text-gray-400 mb-1">Work Order / Remark</p>
                  <p className="text-white wrap-break-word">{activeExpense?.work_order || "-"}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleEditExpense(activeExpenseRow.id)}
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-[#0369A1] px-3 py-2 text-sm font-medium text-white hover:bg-[#0369A1]/90"
                >
                  <Icon icon="mdi:pencil-outline" className="w-4 h-4" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadExpensePdf}
                  disabled={isExportingExpensePdf}
                  className={cn(
                    "inline-flex items-center justify-center gap-2 rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 transition-colors",
                    isExportingExpensePdf && "opacity-70 cursor-not-allowed",
                  )}
                >
                  <Icon icon="mdi:file-pdf-box" className="w-4 h-4" />
                  <span>{isExportingExpensePdf ? "Exporting..." : "Download PDF"}</span>
                </button>
              </div>
            </div>
          </aside>
        </>
      )}

      <FloatingActionMenu
        open={importMenuOpen}
        anchorRef={importButtonRef}
        onClose={() => setImportMenuOpen(false)}
        widthClassName="w-48"
      >
        <div className="py-1 text-xs" role="menu">
          {importOptions.map(([type, label]) => (
            <button
              key={type}
              type="button"
              role="menuitem"
              onClick={() => {
                setImportType(type);
                setImportMenuOpen(false);
              }}
              className="w-full px-3 py-2 text-left hover:bg-[#0A4D66]/20"
            >
              {label}
            </button>
          ))}
        </div>
      </FloatingActionMenu>

      <FloatingActionMenu
        open={exportMenuOpen}
        anchorRef={exportButtonRef}
        onClose={() => setExportMenuOpen(false)}
        widthClassName="w-48"
      >
        <div className="py-1 text-xs" role="menu">
          {EXPORT_FORMATS.map(([format, label, icon]) => (
            <button
              key={format}
              type="button"
              role="menuitem"
              onClick={() => void handleExport(format)}
              className="w-full px-3 py-2 text-left hover:bg-[#0A4D66]/20 inline-flex items-center gap-2"
            >
              <Icon icon={icon} className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>
      </FloatingActionMenu>

      {importType && (
        <FinanceImportModal type={importType} onClose={() => setImportType(null)} />
      )}

      <FloatingActionMenu
        open={openExpenseDetailId !== null && openExpenseDetail !== null}
        anchorRef={expenseActionButtonRef}
        onClose={() => setOpenExpenseDetailId(null)}
        widthClassName="w-40"
      >
        {openExpenseDetail && (
          <div className="py-1 text-xs text-gray-200">
            <button
              type="button"
              onClick={() => {
                handleViewExpense(openExpenseDetail.id);
                setOpenExpenseDetailId(null);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-[#0A4D66]/40 text-left"
            >
              <Icon icon="mdi:eye-outline" className="w-4 h-4 text-gray-300" />
              <span>View</span>
            </button>
            <button
              type="button"
              onClick={() => {
                handleEditExpense(openExpenseDetail.id);
                setOpenExpenseDetailId(null);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-[#0A4D66]/40 text-left"
            >
              <Icon
                icon="mdi:pencil-outline"
                className="w-4 h-4 text-gray-300"
              />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={() => {
                handleDeleteExpense(openExpenseDetail.id);
                setOpenExpenseDetailId(null);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-red-900/40 text-left text-red-400"
            >
              <Icon
                icon="mdi:trash-can-outline"
                className="w-4 h-4"
              />
              <span>Delete</span>
            </button>
          </div>
        )}
      </FloatingActionMenu>

      <FloatingActionMenu
        open={openBudgetActionId !== null && openBudgetAction !== null}
        anchorRef={budgetActionButtonRef}
        onClose={() => setOpenBudgetActionId(null)}
        widthClassName="w-40"
      >
        {openBudgetAction && (
          <div className="py-1 text-xs text-gray-200">
            <button
              type="button"
              onClick={() => {
                handleViewBudget(openBudgetAction.id);
                setOpenBudgetActionId(null);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-[#0A4D66]/40 text-left"
            >
              <Icon icon="mdi:eye-outline" className="w-4 h-4 text-gray-300" />
              <span>View</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setOpenBudgetActionId(null);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-[#0A4D66]/40 text-left"
            >
              <Icon
                icon="mdi:pencil-outline"
                className="w-4 h-4 text-gray-300"
              />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setOpenBudgetActionId(null);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-[#0A4D66]/40 text-left"
            >
              <Icon
                icon="mdi:download-outline"
                className="w-4 h-4 text-gray-300"
              />
              <span>Download</span>
            </button>
            <button
              type="button"
              onClick={() => {
                handleDeleteBudget(openBudgetAction.id);
                setOpenBudgetActionId(null);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-red-900/40 text-left text-red-400"
            >
              <Icon
                icon="mdi:trash-can-outline"
                className="w-4 h-4"
              />
              <span>Delete</span>
            </button>
          </div>
        )}
      </FloatingActionMenu>
    </div>
  );
};
