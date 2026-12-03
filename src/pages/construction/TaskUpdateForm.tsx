import { useEffect, useState } from "react";
import { AlertTriangle, Camera, ImagePlus, Plus, Trash2, X } from "lucide-react";
import { NumberInput } from "@/components/ui/number-input";
import { StatusBadge } from "@/components/common/StatusBadge";
import { readFiles } from "@/components/common/Attachments";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { FormField, FormSection } from "@/components/common/FormField";
import { SitePhoto } from "@/components/common/SitePhoto";
import { useDb } from "@/hooks/useDb";
import { useAuth } from "@/hooks/useAuth";
import { addConstructionLog, updateConstructionLog, updateTask } from "@/services/actions";
import { PHOTO_LABELS, TASK_STATUS } from "@/utils/constants";
import { DEMO_TODAY } from "@/utils/date";
import { fmtNumber } from "@/utils/format";
import { cn } from "@/utils/cn";
import type { LaborLine, LogMachineLine, LogMaterialLine, TaskStatus, WeatherPart } from "@/types";
import { Select } from "@/components/ui/select";

export const p1 = (v: number) => `${(v * 100).toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
export const n1 = (v: number) => v.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/**
 * Cập nhật kết quả hằng ngày: mỗi lần lưu là một bản ghi (ngày, khối lượng, nội dung, nhân công, ảnh).
 * Khối lượng được cộng dồn; trạng thái, ngày bắt đầu / kết thúc thực tế tự tính theo lịch sử.
 */
const LABOR_TYPES: { role: string; grade: string }[] = [
  { role: "Thợ chính", grade: "3,5/7" }, { role: "Phụ hồ", grade: "2/7" }, { role: "Thợ bê tông", grade: "3,5/7" }, { role: "Thợ cốt thép", grade: "3/7" }, { role: "Thợ vận hành", grade: "3/7" },
];
const WEATHER = ["Nắng", "Nắng nhẹ", "Nắng nóng", "Nhiều mây", "Âm u", "Mưa nhỏ", "Mưa to"];
type Tab = "kl" | "vl" | "nc" | "may";

export function TaskUpdateForm({ taskId, active = true, onDone, onCancel, footerExtra, className, editLogId, onEditDone, allowEdit }: { taskId: string; active?: boolean; onDone?: () => void; onCancel?: () => void; footerExtra?: React.ReactNode; className?: string; editLogId?: string | null; onEditDone?: () => void; allowEdit?: boolean }) {
  const { db, run } = useDb();
  const { user, can } = useAuth();
  const task = db.constructionPlans.find((t) => t.id === taskId);
  const editing = db.constructionLogs.find((l) => l.id === editLogId) ?? null;

  const [tab, setTab] = useState<Tab>("kl");
  const [date, setDate] = useState(DEMO_TODAY);
  const [qty, setQty] = useState(0);
  const [content, setContent] = useState("");
  const [expectedEnd, setExpectedEnd] = useState("");
  const [labor, setLabor] = useState<LaborLine[]>([]);
  const [materials, setMaterials] = useState<LogMaterialLine[]>([]);
  const [machines, setMachines] = useState<LogMachineLine[]>([]);
  const [am, setAm] = useState<WeatherPart>({ cond: "Nắng", temp: "" });
  const [pm, setPm] = useState<WeatherPart>({ cond: "Nắng", temp: "" });
  const [photos, setPhotos] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!active || !task) return;
    if (editing) {
      setDate(editing.date); setQty(editing.qty); setContent(editing.content); setLabor(editing.labor); setPhotos(editing.photos);
      setMaterials(editing.materials ?? []); setMachines(editing.machines ?? []);
      setAm(editing.weatherAm ?? { cond: editing.weather || "Nắng", temp: "" }); setPm(editing.weatherPm ?? { cond: editing.weather || "Nắng", temp: "" });
    } else {
      setDate(DEMO_TODAY); setQty(0); setContent(""); setPhotos([]); setMaterials([]); setMachines([]);
      setAm({ cond: "Nắng", temp: "" }); setPm({ cond: "Nắng", temp: "" });
      setLabor([{ role: "Thợ chính", grade: "3,5/7", people: 8, workdays: 8, from: "07:00", to: "17:00" }, { role: "Phụ hồ", grade: "2/7", people: 6, workdays: 6, from: "07:00", to: "17:00" }]);
    }
    setExpectedEnd(task.expectedEnd ?? task.plannedEnd);
    setError(""); setTab("kl");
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
  const laborKey = (l: { role: string; grade: string }) => `${l.role}|${l.grade}`;

  const submit = (draft: boolean) => {
    if (!date) return setError("Chọn ngày cập nhật");
    if (date > DEMO_TODAY) return setError("Không cập nhật cho ngày trong tương lai");
    if (!draft && !(qty > 0)) { setTab("kl"); return setError("Nhập khối lượng thực hiện trong ngày (> 0)"); }
    const body = {
      date, qty: qty || 0, content: content || `Thực hiện ${fmtNumber(qty || 0)} ${task.unit} ${task.name.toLowerCase()}`,
      labor, photos, materials: materials.filter((m) => m.materialId && m.qty > 0), machines: machines.filter((m) => m.equipmentId && m.qty > 0),
      weather: am.cond, weatherAm: am, weatherPm: pm,
    };
    if (editing) {
      run(updateConstructionLog, editing.id, { ...body, status: draft ? "nhap" : editing.status === "nhap" ? "da_gui" : editing.status });
      toast.success("Đã cập nhật nhật ký ngày " + date.split("-").reverse().join("/"));
      onEditDone?.();
    } else {
      run(addConstructionLog, { taskId: task.id, ...body, shift: "Ca ngày 07:00 – 17:00", reporterId: user!.id, status: draft ? "nhap" : "da_gui" });
      toast.success(draft ? "Đã lưu nháp" : `Đã cập nhật: lũy kế ${n1(after)} ${task.unit} (${p1(pctAfter)})`, { description: over ? `Vượt khối lượng hợp đồng ${n1(over)} ${task.unit} – khối lượng phát sinh` : draft ? undefined : "Tiến độ hạng mục, dự án và Gantt đã được tính lại." });
    }
    if (!draft && expectedEnd && expectedEnd !== (task.expectedEnd ?? task.plannedEnd)) run(updateTask, task.id, { expectedEnd });
    setVersion((v) => v + 1);
    onDone?.();
  };

  const TABS: { key: Tab; label: string; n?: number }[] = [
    { key: "kl", label: "Khối lượng" }, { key: "vl", label: "Vật liệu", n: materials.length }, { key: "nc", label: "Nhân công", n: labor.length }, { key: "may", label: "Máy thi công", n: machines.length },
  ];
  const th = "whitespace-nowrap py-1.5 text-left text-[11px] font-medium uppercase text-slate-500";
  const del = (fn: () => void) => <button className="text-slate-400 hover:text-rose-600" onClick={fn} aria-label="Xóa dòng"><Trash2 className="h-4 w-4" /></button>;
  const addBtn = (label: string, fn: () => void) => <button className="mt-2 flex items-center gap-1 text-xs font-medium text-primary hover:underline disabled:opacity-50" disabled={!canEdit} onClick={fn}><Plus className="h-3.5 w-3.5" /> {label}</button>;
  const time = (v: string | undefined, on: (v: string) => void) => <Input type="time" className="h-8 w-[84px] px-1.5" value={v ?? ""} onChange={(e) => on(e.target.value)} />;

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div className="grid flex-1 gap-4 overflow-y-auto bg-slate-50/60 p-5 lg:grid-cols-[1fr_290px]">
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex rounded-lg border bg-white p-0.5">
              {TABS.map((t) => (
                <button key={t.key} onClick={() => setTab(t.key)} className={cn("rounded-md px-3 py-1.5 text-[13px] font-medium", tab === t.key ? "bg-primary text-white" : "text-slate-600 hover:bg-slate-100")}>
                  {t.label}{t.n ? <span className={cn("ml-1 text-[11px]", tab === t.key ? "text-white/80" : "text-slate-400")}>({t.n})</span> : null}
                </button>
              ))}
            </div>
            <FormField label="Ngày nhật ký" required className="w-44"><Input type="date" value={date} max={DEMO_TODAY} disabled={!canEdit} onChange={(e) => { setDate(e.target.value); setError(""); }} /></FormField>
          </div>

          {tab === "kl" && (
            <FormSection title={editing ? `Sửa nhật ký ngày ${editing.date.split("-").reverse().join("/")}` : "Khối lượng thực hiện trong ngày"} right={<span className="flex items-center gap-2 text-[12px] text-slate-500">Trạng thái sau khi lưu: <StatusBadge map={TASK_STATUS} value={autoStatus} /></span>}>
              <div className="grid gap-3 sm:grid-cols-2">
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

          {tab === "vl" && (
            <FormSection title={`Vật liệu (${materials.length})`}>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead><tr><th className={cn(th, "w-8")}>STT</th><th className={th}>Vật liệu</th><th className={th}>Kho xuất</th><th className={th}>Thời gian xuất</th><th className={cn(th, "text-right")}>Số lượng</th><th className={th}>Đơn vị</th><th /></tr></thead>
                  <tbody>
                    {materials.map((m, i) => {
                      const set = (c: Partial<LogMaterialLine>) => setMaterials(materials.map((x, j) => (j === i ? { ...x, ...c } : x)));
                      return (
                        <tr key={i} className="border-t border-slate-100 align-middle">
                          <td className="py-1 text-slate-500">{i + 1}</td>
                          <td className="min-w-[200px] py-1 pr-2"><Select className="h-8" value={m.materialId} placeholder="— Chọn vật liệu —" options={matOpts} onChange={(e) => set({ materialId: e.target.value, unit: matOf(e.target.value)?.unit ?? "" })} /></td>
                          <td className="min-w-[150px] pr-2"><Select value={m.warehouse} options={warehouses.map((w) => ({ value: w, label: w }))} onChange={(e) => set({ warehouse: e.target.value })} /></td>
                          <td className="pr-2">{time(m.time, (v) => set({ time: v }))}</td>
                          <td className="pr-2"><NumberInput className="h-8 w-24 text-right" value={m.qty} onChange={(v) => set({ qty: v })} /></td>
                          <td className="pr-2 text-slate-600">{m.unit || "—"}</td>
                          <td className="w-8">{del(() => setMaterials(materials.filter((_, j) => j !== i)))}</td>
                        </tr>
                      );
                    })}
                    {!materials.length && <tr><td colSpan={7} className="py-4 text-center text-[12.5px] text-slate-400">Chưa có vật liệu xuất dùng trong ngày</td></tr>}
                  </tbody>
                </table>
              </div>
              {addBtn("Thêm vật liệu", () => setMaterials([...materials, { materialId: "", warehouse: warehouses[0] ?? "", time: "07:00", qty: 0, unit: "" }]))}
            </FormSection>
          )}

          {tab === "nc" && (
            <FormSection title={`Nhân công (${labor.length})`} right={task.team ? <span className="text-[11px] text-slate-500">{task.team}</span> : undefined}>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead><tr><th className={cn(th, "w-8")}>STT</th><th className={th}>Nhân công</th><th className={th}>Giờ làm</th><th className={cn(th, "text-right")}>Số lượng</th><th className={th}>Đơn vị</th><th /></tr></thead>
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
                          <td className="pr-2 text-slate-600">công</td>
                          <td className="w-8">{del(() => setLabor(labor.filter((_, j) => j !== i)))}</td>
                        </tr>
                      );
                    })}
                    <tr className="border-t font-semibold"><td /><td className="py-1.5">Tổng</td><td /><td className="tabular pr-2 text-right">{fmtNumber(labor.reduce((s, l) => s + l.workdays, 0))}</td><td>công</td><td /></tr>
                  </tbody>
                </table>
              </div>
              {addBtn("Thêm nhân công", () => setLabor([...labor, { role: "Thợ vận hành", grade: "3/7", people: 1, workdays: 1, from: "07:00", to: "17:00" }]))}
            </FormSection>
          )}

          {tab === "may" && (
            <FormSection title={`Máy thi công (${machines.length})`}>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead><tr><th className={cn(th, "w-8")}>STT</th><th className={th}>Máy thi công</th><th className={th}>Giờ làm</th><th className={cn(th, "text-right")}>Số lượng</th><th className={th}>Đơn vị</th><th /></tr></thead>
                  <tbody>
                    {machines.map((m, i) => {
                      const set = (c: Partial<LogMachineLine>) => setMachines(machines.map((x, j) => (j === i ? { ...x, ...c } : x)));
                      return (
                        <tr key={i} className="border-t border-slate-100">
                          <td className="py-1 text-slate-500">{i + 1}</td>
                          <td className="min-w-[240px] py-1 pr-2"><Select value={m.equipmentId} placeholder="— Chọn máy —" options={machinesHere.map((e) => ({ value: e.id, label: `${e.code} – ${e.name}` }))} onChange={(e) => set({ equipmentId: e.target.value })} /></td>
                          <td className="pr-2"><span className="flex items-center gap-1">{time(m.from, (v) => set({ from: v }))}–{time(m.to, (v) => set({ to: v }))}</span></td>
                          <td className="pr-2"><NumberInput className="h-8 w-24 text-right" value={m.qty} onChange={(v) => set({ qty: v })} /></td>
                          <td className="pr-2 text-slate-600">{m.unit}</td>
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
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {Object.keys(PHOTO_LABELS).map((k) => (
                <button key={k} onClick={() => setPhotos([...photos, k])}>
                  <Badge tone="outline" className="cursor-pointer hover:border-primary hover:text-primary"><ImagePlus className="h-3 w-3" />{PHOTO_LABELS[k]}</Badge>
                </button>
              ))}
            </div>
          </FormSection>
          <FormSection title="Thời tiết" className="h-fit">
            <table className="w-full text-[13px]">
              <thead><tr><th className={th} /><th className={th}>Sáng</th><th className={th}>Chiều</th></tr></thead>
              <tbody>
                <tr><td className="whitespace-nowrap pr-2 text-slate-600">Điều kiện</td>
                  <td className="py-1 pr-1"><Select value={am.cond} options={WEATHER.map((w) => ({ value: w, label: w }))} onChange={(e) => setAm({ ...am, cond: e.target.value })} /></td>
                  <td className="py-1"><Select value={pm.cond} options={WEATHER.map((w) => ({ value: w, label: w }))} onChange={(e) => setPm({ ...pm, cond: e.target.value })} /></td></tr>
                <tr><td className="whitespace-nowrap pr-2 text-slate-600">Nhiệt độ</td>
                  <td className="py-1 pr-1"><div className="relative"><Input value={am.temp} inputMode="numeric" onChange={(e) => setAm({ ...am, temp: e.target.value })} className="pr-7" /><span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-slate-400">°C</span></div></td>
                  <td className="py-1"><div className="relative"><Input value={pm.temp} inputMode="numeric" onChange={(e) => setPm({ ...pm, temp: e.target.value })} className="pr-7" /><span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-slate-400">°C</span></div></td></tr>
              </tbody>
            </table>
          </FormSection>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-white px-5 py-3">
        <span className="text-[11.5px] text-slate-500">Mỗi lần lưu là một bản ghi nhật ký trong ngày; khối lượng được cộng dồn vào lũy kế công việc.{footerExtra}</span>
        <div className="flex gap-2">
          {editing && <Button variant="outline" onClick={() => onEditDone?.()}>Hủy sửa</Button>}
          {onCancel && !editing && <Button variant="outline" onClick={onCancel}>Hủy</Button>}
          {!editing && <Button variant="outline" onClick={() => submit(true)} disabled={!canEdit}>Lưu nháp</Button>}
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
