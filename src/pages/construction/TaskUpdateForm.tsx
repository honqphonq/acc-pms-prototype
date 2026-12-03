import { useEffect, useState } from "react";
import { AlertTriangle, Camera, Plus, Trash2, X } from "lucide-react";
import { NumberInput } from "@/components/ui/number-input";
import { StatusBadge } from "@/components/common/StatusBadge";
import { readFiles } from "@/components/common/Attachments";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormSection } from "@/components/common/FormField";
import { SitePhoto } from "@/components/common/SitePhoto";
import { useDb } from "@/hooks/useDb";
import { useAuth } from "@/hooks/useAuth";
import { addConstructionLog, updateConstructionLog, updateTask } from "@/services/actions";
import { TASK_STATUS } from "@/utils/constants";
import { DEMO_TODAY } from "@/utils/date";
import { fmtNumber } from "@/utils/format";
import { cn } from "@/utils/cn";
import type { LaborLine, LogMachineLine, LogMaterialLine, TaskStatus, WeatherPart } from "@/types";
import { Select } from "@/components/ui/select";
import { getStockRows } from "@/services/selectors";

export const p1 = (v: number) => `${(v * 100).toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
export const n1 = (v: number) => v.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/**
 * Cập nhật kết quả hằng ngày: mỗi lần lưu là một bản ghi (ngày, khối lượng, nội dung, nhân công, ảnh).
 * Khối lượng được cộng dồn; trạng thái, ngày bắt đầu / kết thúc thực tế tự tính theo lịch sử.
 */
const SAMPLE_PHOTOS = [1, 2, 3, 4, 5, 6].map((i) => `assets/site/ct-0${i}.jpg`);
const LABOR_TYPES: { role: string; grade: string }[] = [
  { role: "Thợ chính", grade: "3,5/7" }, { role: "Phụ hồ", grade: "2/7" }, { role: "Thợ bê tông", grade: "3,5/7" }, { role: "Thợ cốt thép", grade: "3/7" }, { role: "Thợ vận hành", grade: "3/7" },
];

export function TaskUpdateForm({ taskId, active = true, onDone, onCancel, footerExtra, className, editLogId, onEditDone, allowEdit }: { taskId: string; active?: boolean; onDone?: () => void; onCancel?: () => void; footerExtra?: React.ReactNode; className?: string; editLogId?: string | null; onEditDone?: () => void; allowEdit?: boolean }) {
  const { db, run } = useDb();
  const { user, can } = useAuth();
  const task = db.constructionPlans.find((t) => t.id === taskId);
  const editing = db.constructionLogs.find((l) => l.id === editLogId) ?? null;

  const [date, setDate] = useState(DEMO_TODAY);
  const [qty, setQty] = useState(0);
  const [content, setContent] = useState("");
  const [expectedEnd, setExpectedEnd] = useState("");
  const [labor, setLabor] = useState<LaborLine[]>([]);
  const [materials, setMaterials] = useState<LogMaterialLine[]>([]);
  const [machines, setMachines] = useState<LogMachineLine[]>([]);
  const [am, setAm] = useState<WeatherPart>({ cond: "", temp: "" });
  const [pm, setPm] = useState<WeatherPart>({ cond: "", temp: "" });
  const [photos, setPhotos] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!active || !task) return;
    if (editing) {
      setDate(editing.date); setQty(editing.qty); setContent(editing.content); setLabor(editing.labor); setPhotos(editing.photos);
      setMaterials(editing.materials ?? []); setMachines(editing.machines ?? []);
      setAm(editing.weatherAm ?? { cond: editing.weather || "", temp: "" }); setPm(editing.weatherPm ?? { cond: editing.weather || "", temp: "" });
    } else {
      setDate(DEMO_TODAY); setQty(0); setContent(""); setPhotos([]);
      setAm({ cond: "", temp: "" }); setPm({ cond: "", temp: "" });
      // lấy nhân công, máy, danh mục vật liệu từ nhật ký gần nhất để đỡ nhập lại
      const last = db.constructionLogs.filter((l) => l.taskId === taskId).sort((a, b) => b.date.localeCompare(a.date))[0];
      setLabor(last?.labor.length ? last.labor.map((x) => ({ ...x })) : [{ role: "Thợ chính", grade: "3,5/7", people: 8, workdays: 8, from: "07:00", to: "17:00" }, { role: "Phụ hồ", grade: "2/7", people: 6, workdays: 6, from: "07:00", to: "17:00" }]);
      setMachines((last?.machines ?? []).map((x) => ({ ...x })));
      setMaterials((last?.materials ?? []).map((x) => ({ ...x, qty: 0 })));
    }
    setExpectedEnd(task.expectedEnd ?? task.plannedEnd);
    setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, taskId, version, editLogId]);

  if (!task) return null;
  const contract = task.contractQty;
  const before = Math.round((task.actualQty - (editing && editing.status !== "nhap" ? editing.qty : 0)) * 100) / 100;
  const after = Math.round((before + (qty || 0)) * 100) / 100;
  const pctBefore = contract ? Math.min(1, before / contract) : 0;
  const pctAfter = contract ? Math.min(1, after / contract) : 0;
  const over = contract > 0 && after > contract ? Math.round((after - contract) * 100) / 100 : 0;
  const autoStatus: TaskStatus = contract && after >= contract ? "hoan_thanh" : after > 0 ? "dang_thuc_hien" : "chua_thuc_hien";
  const canEdit = can("progress.update") || !!allowEdit;

  // danh mục lấy từ phần mềm: vật tư tồn kho dự án, máy đang ở dự án
  const inv = db.inventory.filter((i) => i.projectId === task.projectId);
  const warehouses = [...new Set(inv.map((i) => i.location))];
  const matOpts = inv.map((i) => db.materials.find((m) => m.id === i.materialId)).filter(Boolean).map((m) => ({ value: m!.id, label: `${m!.code} – ${m!.name}` }));
  const machinesHere = db.equipment.filter((e) => e.currentProjectId === task.projectId);
  const matOf = (id: string) => db.materials.find((m) => m.id === id);
  const stock = getStockRows(db).filter((r) => r.inv.projectId === task.projectId);
  const laborKey = (l: { role: string; grade: string }) => `${l.role}|${l.grade}`;

  const submit = (draft: boolean) => {
    if (!date) return setError("Chọn ngày cập nhật");
    if (date > DEMO_TODAY) return setError("Không cập nhật cho ngày trong tương lai");
    if (!draft && !(qty > 0)) return setError("Nhập khối lượng thực hiện trong ngày (> 0)");
    const body = {
      date, qty: qty || 0, content: content || `Thực hiện ${fmtNumber(qty || 0)} ${task.unit} ${task.name.toLowerCase()}`,
      labor, photos, materials: materials.filter((m) => m.materialId && m.qty > 0), machines: machines.filter((m) => m.equipmentId && m.qty > 0),
      weather: am.cond || pm.cond, weatherAm: am, weatherPm: pm,
    };
    if (editing) {
      run(updateConstructionLog, editing.id, { ...body, status: draft ? "nhap" : editing.status === "nhap" ? "da_gui" : editing.status });
      toast.success("Đã cập nhật nhật ký ngày " + date.split("-").reverse().join("/"));
      onEditDone?.();
    } else {
      run(addConstructionLog, { taskId: task.id, ...body, shift: "Ca ngày 07:00 – 17:00", reporterId: user!.id, status: draft ? "nhap" : "da_gui" });
      toast.success(draft ? "Đã lưu nháp" : `Đã gửi nhật ký – lũy kế ${n1(after)} ${task.unit} (${p1(pctAfter)})`, { description: over ? `Vượt khối lượng hợp đồng ${n1(over)} ${task.unit} – khối lượng phát sinh` : draft ? undefined : "Tiến độ hạng mục, dự án và Gantt đã được tính lại." });
    }
    if (!draft && expectedEnd && expectedEnd !== (task.expectedEnd ?? task.plannedEnd)) run(updateTask, task.id, { expectedEnd });
    setVersion((v) => v + 1);
    onDone?.();
  };

  const th = "whitespace-nowrap py-1.5 text-left text-[11px] font-medium uppercase text-slate-500";
  const del = (fn: () => void) => <button className="text-slate-400 hover:text-rose-600" onClick={fn} aria-label="Xóa dòng"><Trash2 className="h-4 w-4" /></button>;
  const addBtn = (label: string, fn: () => void) => <button className="mt-2 flex items-center gap-1 text-xs font-medium text-primary hover:underline disabled:opacity-50" disabled={!canEdit} onClick={fn}><Plus className="h-3.5 w-3.5" /> {label}</button>;
  const time = (v: string | undefined, on: (v: string) => void) => <Input type="time" className="h-8 w-[104px] px-2" value={v ?? ""} onChange={(e) => on(e.target.value)} />;

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div className="grid flex-1 gap-4 overflow-y-auto bg-slate-50/60 p-5 lg:grid-cols-[1fr_280px]">
        <div className="min-w-0 space-y-3">

          {(
            <FormSection title={editing ? `Sửa nhật ký ngày ${editing.date.split("-").reverse().join("/")}` : "Khối lượng"} right={<span className="flex items-center gap-2 text-[12px] text-slate-500">Trạng thái sau khi lưu: <StatusBadge map={TASK_STATUS} value={autoStatus} /></span>}>
              <div className="grid gap-3 sm:grid-cols-3">
                <FormField label="Ngày nhật ký" required><Input type="date" value={date} max={DEMO_TODAY} disabled={!canEdit} onChange={(e) => { setDate(e.target.value); setError(""); }} /></FormField>
                <FormField label="Khối lượng thực hiện trong ngày" required error={error}>
                  <div className="relative">
                    <NumberInput autoFocus value={qty} onChange={(v) => { setQty(v); setError(""); }} className="border-success/60 pr-12 font-semibold focus-visible:ring-success/20" placeholder="0" disabled={!canEdit} />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500">{task.unit}</span>
                  </div>
                </FormField>
                <FormField label="Dự kiến kết thúc" hint={`Kế hoạch: ${task.plannedEnd.split("-").reverse().join("/")}`}><Input type="date" value={expectedEnd} disabled={!canEdit} onChange={(e) => setExpectedEnd(e.target.value)} /></FormField>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-4">
                <FormField label="KL hợp đồng"><Suffixed value={n1(contract)} suffix={task.unit} /></FormField>
                <FormField label="Lũy kế trước"><Suffixed value={n1(before)} suffix={p1(pctBefore)} /></FormField>
                <FormField label="Lũy kế sau khi lưu"><Suffixed value={n1(after)} suffix={p1(pctAfter)} strong /></FormField>
                <FormField label="Còn lại"><Suffixed value={n1(Math.max(0, contract - after))} suffix={task.unit} /></FormField>
              </div>
              <div className="mt-3">
                <div className="mb-1 flex justify-between text-xs text-slate-600"><span>Tiến độ công việc (theo khối lượng)</span><span className="tabular font-semibold">{p1(pctBefore)} → <span className="text-success-fg">{p1(pctAfter)}</span></span></div>
                <div className="relative h-2.5 overflow-hidden rounded-full bg-slate-200">
                  <div className="absolute inset-y-0 left-0 bg-success/40" style={{ width: `${pctAfter * 100}%` }} />
                  <div className="absolute inset-y-0 left-0 bg-success" style={{ width: `${pctBefore * 100}%` }} />
                </div>
              </div>
              {over > 0 && <div className="mt-3 flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-[13px] text-amber-800"><AlertTriangle className="h-4 w-4 shrink-0" />Vượt khối lượng hợp đồng <b>{n1(over)} {task.unit}</b> – khối lượng phát sinh. Vẫn cho lưu; tiến độ dừng ở 100%.</div>}
              <FormField label="Nội dung đã thực hiện / ghi chú" className="mt-3">
                <Textarea value={content} onChange={(e) => setContent(e.target.value)} placeholder="VD: Đã rải 600 m³ BTXM M350 làn 8–9 CHC zone R2, phủ bao tải ẩm bảo dưỡng; lấy 3 tổ mẫu gửi thí nghiệm." />
              </FormField>
            </FormSection>
          )}

          {(
            <FormSection title={`Vật liệu (${materials.length})`}>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead><tr><th className={cn(th, "w-8")}>STT</th><th className={th}>Vật liệu</th><th className={th}>Kho xuất</th><th className={th}>Thời gian xuất</th><th className={cn(th, "pr-3 text-right")}>Tồn kho</th><th className={cn(th, "text-right")}>Số lượng</th><th className={cn(th, "pl-3")}>Đơn vị</th><th /></tr></thead>
                  <tbody>
                    {materials.map((m, i) => {
                      const set = (c: Partial<LogMaterialLine>) => setMaterials(materials.map((x, j) => (j === i ? { ...x, ...c } : x)));
                      return (
                        <tr key={i} className="border-t border-slate-100 align-middle">
                          <td className="py-1 text-slate-500">{i + 1}</td>
                          <td className="min-w-[270px] py-1 pr-2"><Select title={matOf(m.materialId)?.name} value={m.materialId} placeholder="— Chọn vật liệu —" options={matOpts} onChange={(e) => set({ materialId: e.target.value, unit: matOf(e.target.value)?.unit ?? "" })} /></td>
                          <td className="min-w-[190px] pr-2"><Select title={m.warehouse} value={m.warehouse} options={warehouses.map((w) => ({ value: w, label: w }))} onChange={(e) => set({ warehouse: e.target.value })} /></td>
                          <td className="pr-2">{time(m.time, (v) => set({ time: v }))}</td>
                          {(() => { const st = stock.find((r) => r.material.id === m.materialId); const left = (st?.onHand ?? 0) + (editing?.status === "da_xac_nhan" && editing.materials?.find((x) => x.materialId === m.materialId)?.qty || 0); const short = !!m.materialId && m.qty > left; return <>
                            <td className={cn("tabular whitespace-nowrap pr-3 text-right text-[12.5px]", short ? "font-semibold text-rose-600" : "text-slate-500")}>{m.materialId ? fmtNumber(left) : "—"}</td>
                            <td className="pr-2"><NumberInput className={cn("h-8 w-24 text-right", short && "border-rose-400")} value={m.qty} onChange={(v) => set({ qty: v })} /></td>
                          </>; })()}
                          <td className="pl-3 pr-2 text-slate-600">{m.unit || "—"}</td>
                          <td className="w-8">{del(() => setMaterials(materials.filter((_, j) => j !== i)))}</td>
                        </tr>
                      );
                    })}
                    {!materials.length && <tr><td colSpan={8} className="py-4 text-center text-[12.5px] text-slate-400">Chưa có vật liệu xuất dùng trong ngày</td></tr>}
                  </tbody>
                </table>
              </div>
              {addBtn("Thêm vật liệu", () => setMaterials([...materials, { materialId: "", warehouse: warehouses[0] ?? "", time: "07:00", qty: 0, unit: "" }]))}
            </FormSection>
          )}

          {(
            <FormSection title={`Nhân công (${labor.length})`} right={task.team ? <span className="text-[11px] text-slate-500">{task.team}</span> : undefined}>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead><tr><th className={cn(th, "w-8")}>STT</th><th className={th}>Nhân công</th><th className={th}>Giờ làm</th><th className={cn(th, "text-right")}>Số lượng</th><th className={cn(th, "pl-3")}>Đơn vị</th><th /></tr></thead>
                  <tbody>
                    {labor.map((l, i) => {
                      const set = (c: Partial<LaborLine>) => setLabor(labor.map((x, j) => (j === i ? { ...x, ...c } : x)));
                      const opts = [...LABOR_TYPES, ...(LABOR_TYPES.some((t) => laborKey(t) === laborKey(l)) ? [] : [l])];
                      return (
                        <tr key={i} className="border-t border-slate-100">
                          <td className="py-1 text-slate-500">{i + 1}</td>
                          <td className="min-w-[200px] py-1 pr-2"><Select value={laborKey(l)} options={opts.map((t) => ({ value: laborKey(t), label: `${t.role} ${t.grade}` }))} onChange={(e) => { const [role, grade] = e.target.value.split("|"); set({ role, grade }); }} /></td>
                          <td className="pr-2"><span className="flex items-center gap-1">{time(l.from ?? "07:00", (v) => set({ from: v }))}–{time(l.to ?? "17:00", (v) => set({ to: v }))}</span></td>
                          <td className="pr-2"><NumberInput className="h-8 w-24 text-right" value={l.workdays} onChange={(v) => set({ workdays: v, people: Math.ceil(v) })} /></td>
                          <td className="pl-3 pr-2 text-slate-600">công</td>
                          <td className="w-8">{del(() => setLabor(labor.filter((_, j) => j !== i)))}</td>
                        </tr>
                      );
                    })}
                    <tr className="border-t font-semibold"><td /><td className="py-1.5">Tổng</td><td /><td className="tabular pr-2 text-right">{fmtNumber(labor.reduce((s, l) => s + l.workdays, 0))}</td><td className="pl-3">công</td><td /></tr>
                  </tbody>
                </table>
              </div>
              {addBtn("Thêm nhân công", () => setLabor([...labor, { role: "Thợ vận hành", grade: "3/7", people: 1, workdays: 1, from: "07:00", to: "17:00" }]))}
            </FormSection>
          )}

          {(
            <FormSection title={`Máy thi công (${machines.length})`}>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead><tr><th className={cn(th, "w-8")}>STT</th><th className={th}>Máy thi công</th><th className={th}>Giờ làm</th><th className={cn(th, "text-right")}>Số lượng</th><th className={cn(th, "pl-3")}>Đơn vị</th><th /></tr></thead>
                  <tbody>
                    {machines.map((m, i) => {
                      const set = (c: Partial<LogMachineLine>) => setMachines(machines.map((x, j) => (j === i ? { ...x, ...c } : x)));
                      return (
                        <tr key={i} className="border-t border-slate-100">
                          <td className="py-1 text-slate-500">{i + 1}</td>
                          <td className="min-w-[300px] py-1 pr-2"><Select value={m.equipmentId} placeholder="— Chọn máy —" options={machinesHere.map((e) => ({ value: e.id, label: `${e.code} – ${e.name}` }))} onChange={(e) => set({ equipmentId: e.target.value })} /></td>
                          <td className="pr-2"><span className="flex items-center gap-1">{time(m.from, (v) => set({ from: v }))}–{time(m.to, (v) => set({ to: v }))}</span></td>
                          <td className="pr-2"><NumberInput className="h-8 w-24 text-right" value={m.qty} onChange={(v) => set({ qty: v })} /></td>
                          <td className="pl-3 pr-2 text-slate-600">{m.unit}</td>
                          <td className="w-8">{del(() => setMachines(machines.filter((_, j) => j !== i)))}</td>
                        </tr>
                      );
                    })}
                    {!machines.length && <tr><td colSpan={6} className="py-4 text-center text-[12.5px] text-slate-400">{machinesHere.length ? "Chưa có máy thi công trong ngày" : "Chưa có máy nào điều động đến dự án"}</td></tr>}
                  </tbody>
                </table>
              </div>
              {addBtn("Thêm máy thi công", () => setMachines([...machines, { equipmentId: "", from: "07:00", to: "17:00", qty: 1, unit: "ca" }]))}
            </FormSection>
          )}
        </div>

        <div className="space-y-4">
          <FormSection title="Thời tiết" className="h-fit">
            <div className="space-y-3">
              {([["Sáng", am, setAm], ["Chiều", pm, setPm]] as const).map(([label, v, set]) => (
                <div key={label}>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-slate-600">{label}</span>
                    <div className="relative w-24"><Input value={v.temp} inputMode="numeric" aria-label={`Nhiệt độ ${label.toLowerCase()}`} onChange={(e) => set({ ...v, temp: e.target.value })} className="h-8 pr-7 text-right" /><span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-slate-400">°C</span></div>
                  </div>
                  <Textarea rows={2} value={v.cond} placeholder="Điều kiện thời tiết" onChange={(e) => set({ ...v, cond: e.target.value })} className="min-h-0 resize-y" />
                </div>
              ))}
            </div>
          </FormSection>
          <FormSection title="Hình ảnh thi công" className="h-fit">
            <div className="grid grid-cols-2 gap-2">
              {photos.map((p, i) => (
                <div key={i} className="relative">
                  <SitePhoto kind={p} />
                  <button className="absolute right-1 top-1 rounded-full bg-black/50 p-0.5 text-white" onClick={() => setPhotos(photos.filter((_, j) => j !== i))}><X className="h-3 w-3" /></button>
                </div>
              ))}
            </div>
            <label className="mt-2 flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-primary/40 bg-primary-soft/40 px-3 py-6 text-center hover:bg-primary-soft">
              <Camera className="h-6 w-6 text-primary" />
              <span className="mt-1 text-[13px] font-medium text-primary">Tải ảnh lên / chụp ảnh</span>
              <span className="text-[11px] text-slate-500">JPG, PNG · lưu trên trình duyệt (prototype)</span>
              <input type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={async (e) => { const a = await readFiles(e.target.files); e.target.value = ""; setPhotos([...photos, ...a.map((x) => x.url ?? "site")]); }} />
            </label>
            <div className="mt-3 text-[11px] font-medium text-slate-500">Hoặc chọn ảnh hiện trường mẫu:</div>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              {SAMPLE_PHOTOS.map((k) => (
                <button key={k} onClick={() => setPhotos([...photos, k])} className="overflow-hidden rounded-md ring-primary hover:ring-2" aria-label="Chọn ảnh mẫu">
                  <SitePhoto kind={k} caption={false} />
                </button>
              ))}
            </div>
          </FormSection>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-white px-5 py-3">
        <span className="text-[11.5px] text-slate-500">Mỗi lần lưu là một bản ghi nhật ký trong ngày; khối lượng được cộng dồn vào lũy kế công việc.{footerExtra}</span>
        <div className="flex gap-2">
          {editing && <Button variant="outline" onClick={() => onEditDone?.()}>Hủy sửa</Button>}
          {onCancel && !editing && <Button variant="outline" onClick={onCancel}>Hủy</Button>}
          <Button variant="success" onClick={() => submit(false)} disabled={!canEdit}>{editing ? "Lưu thay đổi" : "Lưu nhật ký"}</Button>
        </div>
      </div>
    </div>
  );
}

/** Ô chỉ đọc có hậu tố (đơn vị hoặc %) bên phải */
function Suffixed({ value, suffix, strong }: { value: string; suffix?: string; strong?: boolean }) {
  return (
    <div className="flex h-9 items-center justify-between rounded-md border border-input bg-slate-50 px-3 text-sm">
      <span className={strong ? "font-semibold text-slate-900" : "text-slate-700"}>{value}</span>
      {suffix && <span className="text-xs text-slate-400">{suffix}</span>}
    </div>
  );
}
