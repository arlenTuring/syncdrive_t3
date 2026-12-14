import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import "../../i18n";
import {
  createDegradedOperationPlan,
  deleteDegradedOperationPlan,
  fetchDegradedOperationPlan,
  fetchDegradedOperationPlans,
  updateDegradedOperationPlan,
  type DegradedOperationPlan,
  type PlanListResponse,
} from "./api";
import { DegradedPlanDialog } from "./DegradedPlanDialog";
import { draftFromPlan } from "./DegradedPlanForm";
import { translateDegradedBackendText } from "./degradedLifecycle";
import { systemConfirm } from '../../lib/systemDialog';
import { Button, IconButton } from '../../components/ui';
import { useAuth } from '../access-control/AuthContext';

type SortKey = "name" | "level" | "speed";
const PAGE_SIZE = 10;

export function PlanManagementView({
  onBack,
  onChanged,
}: {
  onBack: () => void;
  onChanged: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { can } = useAuth();
  const canCreate = can("operations.degraded.create");
  const canEdit = can("operations.degraded.edit");
  const canDelete = can("operations.degraded.delete");
  const [result, setResult] = useState<PlanListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ key: SortKey; direction: "asc" | "desc" }>(
    { key: "name", direction: "asc" },
  );
  const [dialog, setDialog] = useState<
    { kind: "create" } | { kind: "edit"; plan: DegradedOperationPlan } | null
  >(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    void fetchDegradedOperationPlans({
      sortBy: sort.key,
      direction: sort.direction,
      page,
      pageSize: PAGE_SIZE,
    })
      .then(setResult)
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setLoading(false));
  }, [page, sort]);
  // Load only starts an async request; the rule cannot see through this helper.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(load, [load]);

  const changeSort = (key: SortKey) => {
    setPage(1);
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === "asc" ? "desc" : "asc" }
        : { key, direction: "asc" },
    );
  };
  const sortIcon = (key: SortKey) =>
    sort.key !== key ? (
      <ChevronDown className="size-3 opacity-40" />
    ) : sort.direction === "asc" ? (
      <ChevronUp className="size-3" />
    ) : (
      <ChevronDown className="size-3" />
    );
  const changed = () => {
    load();
    onChanged();
  };

  const edit = async (id: string) => {
    setError(null);
    try {
      setDialog({ kind: "edit", plan: await fetchDegradedOperationPlan(id) });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("degradedOp.planLoadFailed"));
    }
  };
  const remove = async (plan: DegradedOperationPlan) => {
    if (
      !(await systemConfirm(
        t("degradedOp.confirmDeletePlan", { name: plan.name }),
        { tone: 'danger' },
      ))
    )
      return;
    try {
      await deleteDegradedOperationPlan(plan.id);
      onChanged();
      if (result?.items.length === 1 && page > 1) setPage((value) => value - 1);
      else load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("degradedOp.deleteFailed"));
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface-background p-5 text-text-primary">
      <div className="mb-6 flex shrink-0 flex-wrap items-center gap-4">
        <Button variant="outlined" leadingIcon={<ArrowLeft />} onPress={onBack}>{t("degradedOp.backToLive")}</Button>
        <h2 className="text-headline-5">{t("degradedOp.planManageButton")}</h2>
        {canCreate ? <Button className="ml-auto" leadingIcon={<Plus />} onPress={() => setDialog({ kind: "create" })}>{t("degradedOp.titleCreate")}</Button> : null}
      </div>
      {error ? (
        <div
          role="alert"
          className="mb-4 flex items-center justify-between rounded-lg border border-border-danger-light bg-status-error-light px-3 py-2 text-body-s text-status-error-emphasis"
        >
          <span>{translateDegradedBackendText(error, t, i18n.language)}</span>
          <Button hierarchy="subordinate" variant="text" onPress={load}>{t("common.retry")}</Button>
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="t3-table w-full min-w-[640px] border-collapse text-left text-body-s">
          <thead className="sticky top-0 bg-surface-background text-text-tertiary">
            <tr className="border-b border-border-quaternary">
              <th className="px-4 py-3">
                <Button hierarchy="subordinate" variant="text" onPress={() => changeSort("name")}>{t("degradedOp.colPlanName")}{sortIcon("name")}</Button>
              </th>
              <th className="px-4 py-3">
                <Button hierarchy="subordinate" variant="text" onPress={() => changeSort("level")}>{t("degradedOp.colLevel")}{sortIcon("level")}</Button>
              </th>
              <th className="px-4 py-3">
                <Button hierarchy="subordinate" variant="text" onPress={() => changeSort("speed")}>{t("degradedOp.colSpeed")}{sortIcon("speed")}</Button>
              </th>
              <th className="w-28 px-4 py-3">
                <span className="sr-only">{t("degradedOp.colActions")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {!loading &&
              result?.items.map((plan) => (
                <tr key={plan.id} className="border-b border-border-quaternary">
                  <td className="px-4 py-4">{plan.name}</td>
                  <td className="px-4 py-4">{t("degradedOp.levelN", { level: plan.level })}</td>
                  <td className="px-4 py-4">{t("degradedOp.speedKmh", { speed: plan.speed_limit_kmh })}</td>
                  <td className="px-4 py-4">
                    <div className="flex justify-end gap-3">
                      {canEdit ? (
                        <IconButton
                          hierarchy="subordinate"
                          variant="standard"
                          onPress={() => void edit(plan.id)}
                          label={t("degradedOp.editPlanAria", { name: plan.name })}
                          title={t("common.edit")}
                          icon={<Pencil />}
                        />
                      ) : null}
                      {canDelete ? (
                        <IconButton
                          hierarchy="danger"
                          variant="standard"
                          onPress={() => void remove(plan)}
                          label={t("degradedOp.deletePlanAria", { name: plan.name })}
                          title={t("common.delete")}
                          icon={<Trash2 />}
                        />
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
        {loading ? (
          <div className="py-20 text-center text-body-s text-text-quaternary">
            {t("degradedOp.loadingPlanList")}
          </div>
        ) : !error && result?.items.length === 0 ? (
          <div className="py-20 text-center text-body-s text-text-quaternary">
            {t("degradedOp.emptyPlanList")}
          </div>
        ) : null}
      </div>
      <div className="mt-4 flex shrink-0 items-center justify-center gap-4 text-body-s">
        <IconButton hierarchy="subordinate" variant="standard" disabled={page <= 1 || loading} onPress={() => setPage((value) => value - 1)} label={t("degradedOp.prevPage")} icon={<ChevronLeft />} />
        <span className="rounded-lg border border-border-theme px-3 py-1 text-text-theme">
          {page}
        </span>
        <IconButton hierarchy="subordinate" variant="standard" disabled={loading || page * PAGE_SIZE >= (result?.total ?? 0)} onPress={() => setPage((value) => value + 1)} label={t("degradedOp.nextPage")} icon={<ChevronRight />} />
      </div>
      {dialog?.kind === "create" ? (
        <DegradedPlanDialog
          kind="create"
          onClose={() => setDialog(null)}
          onSubmit={async (input) => {
            await createDegradedOperationPlan(input);
            setDialog(null);
            changed();
          }}
        />
      ) : null}
      {dialog?.kind === "edit" ? (
        <DegradedPlanDialog
          kind="edit"
          initial={draftFromPlan(dialog.plan)}
          onClose={() => setDialog(null)}
          onSubmit={async (input) => {
            await updateDegradedOperationPlan(
              dialog.plan.id,
              input,
              dialog.plan.version,
            );
            setDialog(null);
            changed();
          }}
        />
      ) : null}
    </div>
  );
}
