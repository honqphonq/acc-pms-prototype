import { useMemo, useState } from "react";
import { Calculator, X } from "lucide-react";
import { useDb } from "@/hooks/useDb";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fmtNumber, fmtVnd } from "@/utils/format";
import { cn } from "@/utils/cn";
import type { EstimateLine } from "@/types";

const amount = (l: EstimateLine) => (l.level === 3 ? l.qty * l.price : 0);

/** Gắn công việc tiến độ với 1 dòng hoặc 1 nhóm dòng dự toán → đơn giá = Σ thành tiền ÷ khối lượng */
export function EstimateLinePicker({ projectId, value, qty, unit, onChange }: { projectId: string; value: string[]; qty: number; unit: string; onChange: (ids: string[]) => void }) {
  const { db } = useDb();
  const est = db.estimates.find((e) => e.projectId === projectId);
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState<string[]>(value);
  const [q, setQ] = useState("");
  const lines = est?.lines ?? [];
  const chosen = lines.filter((l) => value.includes(l.id));
  const total = chosen.reduce((s, l) => s + amount(l), 0);
  const leafIdsOf = (l: EstimateLine) => (l.level === 3 ? [l.id] : lines.filter((x) => x.level === 3 && x.stt.startsWith(l.stt + ".")).map((x) => x.id));
  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (!k) return lines;
    const hit = lines.filter((l) => l.level === 3 && `${l.stt} ${l.code} ${l.name}`.toLowerCase().includes(k));
    return lines.filter((l) => hit.includes(l) || (l.level < 3 && hit.some((h) => h.stt.startsWith(l.stt + "."))));
  }, [q, lines]);
  const selTotal = lines.filter((l) => sel.includes(l.id)).reduce((s, l) => s + amount(l), 0);
  if (!est) return <div className="rounded-lg border border-dashed px-3 py-2 text-[12.5px] text-slate-500">Dự án chưa có dự toán – lập dự toán ở Tài chính kế toán › Dự toán thi công để gắn đơn giá.</div>;
  return (
    <div className="rounded-lg border bg-slate-50/60 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Calculator className="h-4 w-4 text-slate-500" />
        {chosen.length ? (
          <div className="min-w-0 flex-1 text-[13px]">
            <div className="truncate font-medium text-slate-800">{chosen.length === 1 ? `${chosen[0].stt} · ${chosen[0].name}` : `${chosen.length} dòng dự toán (${chosen.map((l) => l.stt).slice(0, 4).join(", ")}${chosen.length > 4 ? "…" : ""})`}</div>
            <div className="text-[12px] text-slate-500">Thành tiền dự toán {fmtVnd(total)} đ{qty > 0 && <> · <b className="text-slate-700">Đơn giá {fmtVnd(Math.round(total / qty))} đ/{unit}</b></>}</div>
          </div>
        ) : <div className="flex-1 text-[13px] text-amber-700">Chưa gắn dự toán – công việc chưa có đơn giá, không tính vào sản lượng</div>}
        <Button size="xs" variant="outline" onClick={() => { setSel(value); setQ(""); setOpen(true); }}>{chosen.length ? "Đổi" : "Chọn dòng dự toán"}</Button>
        {chosen.length > 0 && <Button size="icon-sm" variant="ghost" className="text-slate-400" onClick={() => onChange([])} title="Bỏ gắn"><X /></Button>}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader><DialogTitle>Chọn dòng dự toán</DialogTitle><DialogDescription>Chọn 1 dòng hoặc 1 nhóm dòng (chọn hạng mục / phần sẽ lấy tất cả dòng con). Đơn giá công việc = tổng thành tiền ÷ khối lượng kế hoạch.</DialogDescription></DialogHeader>
          <DialogBody className="space-y-2">
            <Input placeholder="Tìm theo STT, mã định mức, tên công tác…" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="max-h-[52vh] overflow-y-auto rounded-lg border text-[13px]">
              {shown.map((l) => {
                const leaves = leafIdsOf(l);
                const on = leaves.length > 0 && leaves.every((id) => sel.includes(id));
                const some = !on && leaves.some((id) => sel.includes(id));
                return (
                  <label key={l.id} className={cn("flex cursor-pointer items-center gap-2 border-b px-2 py-1.5 last:border-0 hover:bg-slate-50", l.level === 1 && "bg-slate-100 font-semibold", l.level === 2 && "font-medium", on && "bg-primary-soft/60")} style={{ paddingLeft: 8 + (l.level - 1) * 18 }}>
                    <input type="checkbox" className="h-4 w-4 accent-[hsl(var(--primary))]" checked={on} ref={(el) => { if (el) el.indeterminate = some; }} onChange={() => setSel(on ? sel.filter((id) => !leaves.includes(id)) : [...new Set([...sel, ...leaves])])} />
                    <span className="w-14 shrink-0 text-slate-500">{l.stt}</span>
                    {l.level === 3 && <span className="w-20 shrink-0 text-[11.5px] text-slate-500">{l.code}</span>}
                    <span className="min-w-0 flex-1 truncate">{l.name}</span>
                    {l.level === 3 && <span className="shrink-0 tabular text-[12px] text-slate-500">{fmtNumber(l.qty)} {l.unit} × {fmtVnd(l.price)}</span>}
                  </label>
                );
              })}
            </div>
          </DialogBody>
          <DialogFooter className="items-center">
            <span className="mr-auto text-[13px] text-slate-600">Đã chọn {lines.filter((l) => sel.includes(l.id)).length} dòng · {fmtVnd(selTotal)} đ{qty > 0 && selTotal > 0 && ` · đơn giá ${fmtVnd(Math.round(selTotal / qty))} đ/${unit}`}</span>
            <Button variant="outline" onClick={() => setOpen(false)}>Hủy</Button>
            <Button onClick={() => { onChange(sel); setOpen(false); }}>Chọn</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
