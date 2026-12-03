import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { FormField, FormSection } from "@/components/common/FormField";
import { SitePhoto } from "@/components/common/SitePhoto";
import { useDb } from "@/hooks/useDb";
import { fmtNumber } from "@/utils/format";
import { cn } from "@/utils/cn";
import type { ConstructionLog, PlanTask } from "@/types";

const dmy = (d: string) => d.split("-").reverse().join("/");
const STATUS: Record<ConstructionLog["status"], { label: string; tone: "success" | "warning" | "neutral" }> = {
  da_xac_nhan: { label: "Đã xác nhận", tone: "success" }, da_gui: { label: "Chờ xác nhận", tone: "warning" }, nhap: { label: "Nháp", tone: "neutral" },
};

/** Xem nhật ký thi công theo ngày – cùng bố cục với hộp thoại nhập nhật ký (chỉ xem) */
export function LogView({ task, logs, cum, actions }: { task: PlanTask; logs: ConstructionLog[]; cum: Map<string, number>; actions?: (l: ConstructionLog) => React.ReactNode }) {
  const { db } = useDb();
  const sorted = [...logs].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const [id, setId] = useState(sorted[0]?.id ?? "");
  useEffect(() => { if (!sorted.some((l) => l.id === id)) setId(sorted[0]?.id ?? ""); }, [sorted, id]);
  const i = sorted.findIndex((l) => l.id === id);
  const l = sorted[i];
  const head = (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3">
      <div className="text-[13px] font-semibold uppercase tracking-wide text-slate-700">Nhật ký thi công ({logs.length})</div>
      {l && (
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={STATUS[l.status].tone}>{STATUS[l.status].label}</Badge>
          <Button size="icon-sm" variant="outline" aria-label="Ngày sau" disabled={i <= 0} onClick={() => setId(sorted[i - 1].id)}><ChevronLeft /></Button>
          <Select className="w-56" value={id} onChange={(e) => setId(e.target.value)} options={sorted.map((x) => ({ value: x.id, label: `${dmy(x.date)} · +${fmtNumber(x.qty)} ${task.unit}` }))} />
          <Button size="icon-sm" variant="outline" aria-label="Ngày trước" disabled={i >= sorted.length - 1} onClick={() => setId(sorted[i + 1].id)}><ChevronRight /></Button>
          {actions?.(l)}
        </div>
      )}
    </div>
  );
  if (!l) return <Card className="overflow-hidden">{head}<div className="px-5 py-8 text-center text-[13px] text-slate-400">Chưa có nhật ký thi công.</div></Card>;

  const c = cum.get(l.id) ?? 0;
  const pct = task.contractQty ? Math.min(1, c / task.contractQty) : 0;
  const reporter = db.users.find((u) => u.id === l.reporterId)?.name ?? "—";
  const confirmer = db.users.find((u) => u.id === l.confirmedById)?.name;
  const mats = l.materials ?? [];
  const machines = l.machines ?? [];
  const th = "whitespace-nowrap py-1.5 text-left text-[11px] font-medium uppercase text-slate-500";
  const td = "border-t border-slate-100 py-2 pr-3";
  const Ro = ({ v, s, strong }: { v: string; s?: string; strong?: boolean }) => (
    <div className="flex h-9 items-center justify-between rounded-md border border-input bg-slate-50 px-3 text-sm"><span className={strong ? "font-semibold text-slate-900" : "text-slate-700"}>{v}</span>{s && <span className="text-xs text-slate-400">{s}</span>}</div>
  );
  const empty = (n: number, t: string) => <tr><td colSpan={n} className="border-t border-slate-100 py-3 text-center text-[12.5px] text-slate-400">{t}</td></tr>;

  return (
    <Card className="overflow-hidden">
      {head}
      <div className="grid gap-4 bg-slate-50/60 p-5 lg:grid-cols-[1fr_280px]">
        <div className="min-w-0 space-y-4">
          <FormSection title="Khối lượng" right={<span className="text-[12px] text-slate-500">{reporter}{confirmer ? ` · CHT ${confirmer} xác nhận` : ""}</span>}>
            <div className="grid gap-3 sm:grid-cols-4">
              <FormField label="Ngày nhật ký"><Ro v={dmy(l.date)} /></FormField>
              <FormField label="Khối lượng trong ngày"><Ro v={fmtNumber(l.qty)} s={task.unit} strong /></FormField>
              <FormField label="Lũy kế đến ngày"><Ro v={fmtNumber(c)} s={`${(pct * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`} /></FormField>
              <FormField label="KL hợp đồng"><Ro v={fmtNumber(task.contractQty)} s={task.unit} /></FormField>
            </div>
            <FormField label="Nội dung đã thực hiện / ghi chú" className="mt-3"><div className="min-h-9 rounded-md border border-input bg-slate-50 px-3 py-2 text-sm text-slate-700">{l.content || "—"}</div></FormField>
          </FormSection>

          <FormSection title={`Vật liệu (${mats.length})`} right={l.voucherCode ? <span className="text-[12px] text-slate-500">Phiếu xuất {l.voucherCode}</span> : undefined}>
            <div className="overflow-x-auto"><table className="w-full text-[13px]">
              <thead><tr><th className={cn(th, "w-10")}>STT</th><th className={th}>Vật liệu</th><th className={th}>Kho xuất</th><th className={th}>Thời gian xuất</th><th className={cn(th, "text-right")}>Số lượng</th><th className={cn(th, "pl-3")}>Đơn vị</th></tr></thead>
              <tbody>
                {mats.map((m, k) => { const mt = db.materials.find((x) => x.id === m.materialId); return (
                  <tr key={k}><td className={cn(td, "text-slate-500")}>{k + 1}</td><td className={td}>{mt ? `${mt.code} – ${mt.name}` : "—"}</td><td className={cn(td, "text-slate-600")}>{m.warehouse}</td><td className={cn(td, "text-slate-600")}>{m.time}</td><td className={cn(td, "tabular text-right font-medium")}>{fmtNumber(m.qty)}</td><td className={cn(td, "pl-3 text-slate-600")}>{m.unit}</td></tr>
                ); })}
                {!mats.length && empty(6, "Không có vật liệu")}
              </tbody>
            </table></div>
          </FormSection>

          <FormSection title={`Nhân công (${l.labor.length})`} right={task.team ? <span className="text-[12px] text-slate-500">{task.team}</span> : undefined}>
            <div className="overflow-x-auto"><table className="w-full text-[13px]">
              <thead><tr><th className={cn(th, "w-10")}>STT</th><th className={th}>Nhân công</th><th className={th}>Giờ làm</th><th className={cn(th, "text-right")}>Số lượng</th><th className={cn(th, "pl-3")}>Đơn vị</th></tr></thead>
              <tbody>
                {l.labor.map((x, k) => <tr key={k}><td className={cn(td, "text-slate-500")}>{k + 1}</td><td className={td}>{x.role} {x.grade}</td><td className={cn(td, "text-slate-600")}>{x.from ?? "07:00"} – {x.to ?? "17:00"}</td><td className={cn(td, "tabular text-right font-medium")}>{fmtNumber(x.workdays)}</td><td className={cn(td, "pl-3 text-slate-600")}>công</td></tr>)}
                {!l.labor.length ? empty(5, "Không có nhân công") : <tr className="font-semibold"><td className={td} /><td className={td}>Tổng</td><td className={td} /><td className={cn(td, "tabular text-right")}>{fmtNumber(l.labor.reduce((s, x) => s + x.workdays, 0))}</td><td className={cn(td, "pl-3")}>công</td></tr>}
              </tbody>
            </table></div>
          </FormSection>

          <FormSection title={`Máy thi công (${machines.length})`}>
            <div className="overflow-x-auto"><table className="w-full text-[13px]">
              <thead><tr><th className={cn(th, "w-10")}>STT</th><th className={th}>Máy thi công</th><th className={th}>Giờ làm</th><th className={cn(th, "text-right")}>Số lượng</th><th className={cn(th, "pl-3")}>Đơn vị</th></tr></thead>
              <tbody>
                {machines.map((m, k) => { const e = db.equipment.find((x) => x.id === m.equipmentId); return (
                  <tr key={k}><td className={cn(td, "text-slate-500")}>{k + 1}</td><td className={td}>{e ? `${e.code} – ${e.name}` : "—"}</td><td className={cn(td, "text-slate-600")}>{m.from} – {m.to}</td><td className={cn(td, "tabular text-right font-medium")}>{fmtNumber(m.qty)}</td><td className={cn(td, "pl-3 text-slate-600")}>{m.unit}</td></tr>
                ); })}
                {!machines.length && empty(5, "Không có máy thi công")}
              </tbody>
            </table></div>
          </FormSection>
        </div>

        <div className="space-y-4">
          <FormSection title="Thời tiết" className="h-fit">
            <div className="space-y-3">
              {([["Sáng", l.weatherAm], ["Chiều", l.weatherPm]] as const).map(([lbl, w]) => (
                <div key={lbl}>
                  <div className="mb-1 flex items-center justify-between text-[12px]"><span className="font-medium text-slate-600">{lbl}</span><span className="text-slate-700">{w?.temp ? `${w.temp}°C` : ""}</span></div>
                  <div className="min-h-9 rounded-md border border-input bg-slate-50 px-3 py-2 text-sm text-slate-700">{w?.cond || (lbl === "Sáng" && !l.weatherAm ? l.weather : "") || "—"}</div>
                </div>
              ))}
            </div>
          </FormSection>
          <FormSection title={`Hình ảnh thi công (${l.photos.length})`} className="h-fit">
            {l.photos.length ? <div className="grid grid-cols-2 gap-2">{l.photos.map((p, k) => <a key={k} href={p.startsWith("assets/") ? `${import.meta.env.BASE_URL}${p}` : undefined} target="_blank" rel="noreferrer"><SitePhoto kind={p} caption={false} /></a>)}</div> : <div className="text-[12.5px] text-slate-400">Không có ảnh</div>}
          </FormSection>
        </div>
      </div>
    </Card>
  );
}
