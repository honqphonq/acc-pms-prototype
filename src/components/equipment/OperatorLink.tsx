import { Link } from "react-router-dom";
import { CheckCircle2, XCircle } from "lucide-react";
import { useDb } from "@/hooks/useDb";
import { Tip } from "@/components/ui/tooltip";
import { operatorEligibility } from "@/services/operatorCheck";
import { cn } from "@/utils/cn";
import type { Equipment } from "@/types";

/** Tên người vận hành (bấm mở hồ sơ Nhân viên CMKT) + kết luận đủ / không đủ điều kiện vận hành máy */
export function OperatorLink({ equipment, operatorId, compact }: { equipment: Pick<Equipment, "kind" | "group">; operatorId: string | null | undefined; compact?: boolean }) {
  const { db } = useDb();
  const o = db.operators.find((x) => x.id === operatorId);
  if (!o) return <span className="text-slate-400">Chưa phân công</span>;
  const el = operatorEligibility(equipment, o);
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Link to={`/equipment/operators?id=${o.id}`} onClick={(ev) => ev.stopPropagation()} className="font-medium text-primary hover:underline">{o.name}</Link>
      <Tip content={<div className="space-y-0.5">{el.checks.map((c) => <div key={c.label}>{c.ok ? "✓" : "✗"} {c.label}{c.note ? ` – ${c.note}` : ""}</div>)}</div>}>
        <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-px text-[11px] font-semibold ring-1", el.ok ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-rose-50 text-rose-600 ring-rose-200")}>
          {el.ok ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}{compact ? (el.ok ? "Đủ ĐK" : "Không đủ ĐK") : el.ok ? "Đủ điều kiện vận hành" : "Không đủ điều kiện"}
        </span>
      </Tip>
    </span>
  );
}
