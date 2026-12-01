import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, ClipboardEdit, Fuel, MapPin, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { useDb } from "@/hooks/useDb";
import { useAuth } from "@/hooks/useAuth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NumberInput } from "@/components/ui/number-input";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormField } from "@/components/common/FormField";
import { KpiCard } from "@/components/common/KpiCard";
import { DataTable, FilterSelect, type Column } from "@/components/common/DataTable";
import { AttachmentList, FileUploader } from "@/components/common/Attachments";
import { EmptyState } from "@/components/common/EmptyState";
import { approveShifts, logShift, rejectShift } from "@/services/actions";
import { isVehicle, shiftFuelNorm } from "@/services/selectors";
import { DEMO_TODAY, addDays } from "@/utils/date";
import { fmtDate, fmtNumber } from "@/utils/format";
import { cn } from "@/utils/cn";
import type { Attachment, EquipmentShift } from "@/types";

export const APPROVAL = {
  cho_duyet: { label: "Chờ duyệt", tone: "warning" as const },
  da_duyet: { label: "Đã duyệt", tone: "success" as const },
  tra_lai: { label: "Trả lại", tone: "danger" as const },
};
export const approvalOf = (s: EquipmentShift) => (s.logged === false ? null : s.approval ?? "da_duyet");
export function ApprovalBadge({ s }: { s: EquipmentShift }) {
  const a = approvalOf(s);
  if (!a) return <Badge tone={s.date < DEMO_TODAY ? "warning" : "neutral"}>{s.date < DEMO_TODAY ? "Chưa nhập" : "Chưa đến ca"}</Badge>;
  return <Badge tone={APPROVAL[a].tone}>{APPROVAL[a].label}</Badge>;
}

/** Danh sách ca mà người dùng được duyệt: Chỉ huy trưởng của dự án (lãnh đạo / quản trị thấy tất cả) */
function useApprovable() {
  const { db } = useDb();
  const { user, can } = useAuth();
  const all = can("admin");
  const mine = new Set(db.projects.filter((p) => p.commanderId === user?.id).map((p) => p.id));
  return { canApprove: can("shift.approve"), inScope: (s: EquipmentShift) => all || mine.has(s.projectId) };
}

/** Bảng duyệt nhật trình cho Chỉ huy trưởng */
export function ShiftApprovalPanel() {
  const { db, run } = useDb();
  const { user } = useAuth();
  const { canApprove, inScope } = useApprovable();
  const [st, setSt] = useState("cho_duyet");
  const [kind, setKind] = useState("");
  const [reject, setReject] = useState<EquipmentShift | null>(null);
  const [reason, setReason] = useState("");
  const eq = (id: string) => db.equipment.find((e) => e.id === id);
  const opName = (id?: string) => db.users.find((u) => u.id === id)?.name ?? db.operators.find((o) => o.id === id)?.name ?? "—";
  const scope = db.equipmentShifts.filter((s) => s.logged !== false && inScope(s));
  const rows = scope.filter((s) => approvalOf(s) === st && (!kind || (kind === "xe") === isVehicle(eq(s.equipmentId) ?? { kind: "may_thiet_bi" }))).sort((a, b) => b.date.localeCompare(a.date) || a.equipmentId.localeCompare(b.equipmentId));
  const over = (s: EquipmentShift) => { const n = shiftFuelNorm(eq(s.equipmentId), s); return n > 0 && s.fuelLiters > n * 1.08 ? s.fuelLiters / n - 1 : 0; };
  const approve = (ids: string[]) => { run(approveShifts, ids, user!.id); toast.success(`Đã duyệt ${ids.length} nhật trình – số liệu đã cộng vào giờ máy / km và nhiên liệu`); };
  const cols: Column<EquipmentShift>[] = [
    { key: "d", header: "Ngày / ca", sortValue: (s) => s.date, cell: (s) => <div className="whitespace-nowrap"><div className="font-medium">{fmtDate(s.date)}</div><div className="text-[11px] text-slate-500">{s.shift}</div></div> },
    { key: "e", header: "Xe máy", cell: (s) => <Link to={`/equipment/${s.equipmentId}`} className="hover:text-primary"><div className="whitespace-nowrap font-medium">{eq(s.equipmentId)?.code} · {eq(s.equipmentId)?.plate}</div><div className="text-[11px] text-slate-500">{eq(s.equipmentId)?.name} · {db.projects.find((p) => p.id === s.projectId)?.shortName}</div></Link> },
    { key: "o", header: "Lái xe / người gửi", cell: (s) => <div className="whitespace-nowrap text-[13px]"><div>{opName(s.operatorId)}</div>{s.submittedById && s.submittedById !== s.operatorId && <div className="text-[11px] text-slate-500">Nhập hộ: {opName(s.submittedById)}</div>}</div> },
    { key: "r", header: "Lịch trình / khối lượng", cell: (s) => <div className="max-w-[280px] text-[13px]">{s.route && <div className="flex items-start gap-1"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />{s.route}</div>}<div className="text-[11.5px] text-slate-500">{s.output}{s.note ? ` · ${s.note}` : ""}</div>{!!s.fuelFiles?.length && <div className="mt-1"><AttachmentList files={s.fuelFiles} /></div>}</div> },
    { key: "m", header: "Km / giờ máy", align: "right", cell: (s) => isVehicle(eq(s.equipmentId) ?? { kind: "may_thiet_bi" }) ? <div className="whitespace-nowrap"><div className="font-semibold">{fmtNumber(s.km ?? 0, 0)} km</div>{s.kmStart != null && <div className="text-[11px] text-slate-500">{fmtNumber(s.kmStart, 0)} → {fmtNumber(s.kmEnd ?? 0, 0)}</div>}</div> : <span className="font-semibold">{fmtNumber(s.hours)} giờ</span> },
    { key: "f", header: "Nhiên liệu / định mức", align: "right", sortValue: over, cell: (s) => { const o = over(s); return <div className={cn("whitespace-nowrap", o && "font-semibold text-rose-600")}>{fmtNumber(s.fuelLiters)} / {fmtNumber(shiftFuelNorm(eq(s.equipmentId), s))} lít{o > 0 && <Badge tone="danger" className="ml-1">+{Math.round(o * 100)}%</Badge>}</div>; } },
    ...(st === "cho_duyet" ? [] : [{ key: "st", header: "Trạng thái", cell: (s) => <div><ApprovalBadge s={s} />{s.approval === "tra_lai" && <div className="mt-0.5 max-w-[200px] text-[11px] text-rose-600">{s.rejectReason}</div>}{s.approval === "da_duyet" && s.approvedById && <div className="mt-0.5 text-[11px] text-slate-500">{opName(s.approvedById)}</div>}</div> } as Column<EquipmentShift>]),
    { key: "x", header: "", cell: (s) => canApprove && s.approval === "cho_duyet" && <div className="flex flex-col items-end gap-1 xl:flex-row"><Button size="xs" onClick={() => approve([s.id])}><Check /> Duyệt</Button><Button size="xs" variant="outline" onClick={() => { setReject(s); setReason(""); }}><Undo2 /> Trả lại</Button></div> },
  ];
  const pending = scope.filter((s) => approvalOf(s) === "cho_duyet");
  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Chờ duyệt" value={pending.length} tone="warning" onClick={() => setSt("cho_duyet")} sub="Lái xe / tổ trưởng đã gửi" />
        <KpiCard label="Vượt định mức nhiên liệu (chờ duyệt)" value={pending.filter((s) => over(s) > 0).length} tone="danger" sub="Cần kiểm tra trước khi duyệt" />
        <KpiCard label="Đã trả lại" value={scope.filter((s) => approvalOf(s) === "tra_lai").length} tone="info" onClick={() => setSt("tra_lai")} sub="Chờ lái xe sửa và gửi lại" />
        <KpiCard label="Đã duyệt 7 ngày qua" value={scope.filter((s) => approvalOf(s) === "da_duyet" && s.date >= addDays(DEMO_TODAY, -7)).length} tone="success" onClick={() => setSt("da_duyet")} />
      </div>
      <Card>
        <DataTable columns={cols} rows={rows} rowKey={(s) => s.id} pageSize={15} resetKey={st + kind} selectable={canApprove && st === "cho_duyet"}
          searchText={(s) => `${eq(s.equipmentId)?.code} ${eq(s.equipmentId)?.plate} ${opName(s.operatorId)} ${s.route ?? ""}`} searchPlaceholder="Tìm xe, lái xe, lịch trình..."
          emptyTitle={st === "cho_duyet" ? "Không có nhật trình chờ duyệt" : "Không có dữ liệu"}
          selectionActions={(keys, clear) => <Button size="sm" onClick={() => { approve(keys); clear(); }}><Check /> Duyệt {keys.length} nhật trình</Button>}
          toolbar={<>
            <FilterSelect value={st} onChange={(v) => setSt(v || "cho_duyet")} allLabel="Chờ duyệt" options={[{ value: "tra_lai", label: "Đã trả lại" }, { value: "da_duyet", label: "Đã duyệt" }]} />
            <FilterSelect value={kind} onChange={setKind} allLabel="Xe ô tô & máy thi công" options={[{ value: "xe", label: "Xe ô tô" }, { value: "may", label: "Máy thi công" }]} />
          </>}
          toolbarRight={canApprove && st === "cho_duyet" && rows.length > 0 && <Button variant="outline" onClick={() => approve(rows.filter((s) => !over(s)).map((s) => s.id))}><Check /> Duyệt tất cả ca không vượt định mức</Button>}
        />
      </Card>
      {!canApprove && <p className="mt-2 text-[12.5px] text-slate-500">Chỉ Chỉ huy trưởng của dự án mới duyệt được nhật trình.</p>}
      <Dialog open={!!reject} onOpenChange={(o) => !o && setReject(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Trả lại nhật trình</DialogTitle><DialogDescription>{reject && `${eq(reject.equipmentId)?.code} · ${reject.shift} ngày ${fmtDate(reject.date)} · ${opName(reject.operatorId)}`}</DialogDescription></DialogHeader>
          <DialogBody><FormField label="Lý do trả lại" required><Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="VD: Số km cuối ca không khớp ảnh đồng hồ…" /></FormField></DialogBody>
          <DialogFooter><Button variant="outline" onClick={() => setReject(null)}>Hủy</Button><Button variant="destructive" onClick={() => { if (!reason.trim()) return toast.error("Nhập lý do trả lại"); run(rejectShift, reject!.id, user!.id, reason.trim()); toast.success("Đã trả lại nhật trình cho lái xe"); setReject(null); }}>Trả lại</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Nhật trình của tôi: lái xe xem các ca được phân và tự cập nhật lịch trình, km, nhiên liệu */
export function MyLogs() {
  const { db, run } = useDb();
  const { user } = useAuth();
  const [edit, setEdit] = useState<EquipmentShift | null>(null);
  const isDriver = user?.role === "cmkt";
  const eq = (id: string) => db.equipment.find((e) => e.id === id);
  const list = db.equipmentShifts
    .filter((s) => (isDriver ? s.operatorId === user!.id : s.projectId === "p01" && isVehicle(eq(s.equipmentId) ?? { kind: "may_thiet_bi" })) && s.date <= DEMO_TODAY && s.date >= addDays(DEMO_TODAY, -14))
    .sort((a, b) => b.date.localeCompare(a.date) || a.shift.localeCompare(b.shift));
  const todo = list.filter((s) => s.logged === false || s.approval === "tra_lai");
  return (
    <div className="space-y-3">
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-soft text-primary"><ClipboardEdit className="h-5 w-5" /></div>
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-slate-800">{isDriver ? `Xin chào ${user?.name}` : "Nhật trình xe ô tô – Sân bay Gia Bình"}</div>
            <div className="text-[13px] text-slate-500">{todo.length ? `Còn ${todo.length} chuyến cần cập nhật hoặc sửa lại` : "Đã cập nhật đủ nhật trình"} · Sau khi gửi, Chỉ huy trưởng sẽ duyệt.</div>
          </div>
        </div>
      </Card>
      {list.length === 0 && <Card><EmptyState title="Chưa có ca được phân" description="Ca làm việc do cán bộ xe máy phân trong Lịch phân ca." /></Card>}
      <div className="grid gap-3 md:grid-cols-2">
        {list.map((s) => {
          const e = eq(s.equipmentId);
          const a = approvalOf(s);
          const canEdit = a !== "da_duyet";
          return (
            <Card key={s.id} className={cn("p-4", (a === "tra_lai" || (!a && s.date < DEMO_TODAY)) && "border-amber-300", a === "tra_lai" && "border-rose-300")}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[13px] text-slate-500">{fmtDate(s.date)} · {s.shift}{!isDriver && ` · ${db.users.find((u) => u.id === s.operatorId)?.name}`}</div>
                  <div className="font-semibold text-slate-800">{e?.code} · {e?.plate} – {e?.name}</div>
                </div>
                <ApprovalBadge s={s} />
              </div>
              {a ? (
                <div className="mt-2 space-y-1 text-[13px] text-slate-700">
                  {s.route && <div className="flex gap-1.5"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />{s.route}</div>}
                  <div className="flex flex-wrap gap-x-4 gap-y-1"><span><b>{fmtNumber(s.km ?? 0, 0)}</b> km{s.kmStart != null && <span className="text-slate-500"> ({fmtNumber(s.kmStart, 0)} → {fmtNumber(s.kmEnd ?? 0, 0)})</span>}</span><span className="flex items-center gap-1"><Fuel className="h-3.5 w-3.5 text-slate-400" /><b>{fmtNumber(s.fuelLiters)}</b> lít</span>{s.output && <span>{s.output}</span>}</div>
                  {s.approval === "tra_lai" && <div className="rounded-md bg-rose-50 px-2 py-1.5 text-[12.5px] text-rose-700">Chỉ huy trưởng trả lại: {s.rejectReason}</div>}
                </div>
              ) : <div className="mt-2 text-[13px] text-slate-500">{s.date < DEMO_TODAY ? "Chưa cập nhật nhật trình" : "Hết ca cập nhật lịch trình, km, nhiên liệu"}</div>}
              {canEdit && <Button size="sm" className="mt-3 w-full" variant={a === "cho_duyet" ? "outline" : "default"} onClick={() => setEdit(s)}><ClipboardEdit /> {a === "cho_duyet" ? "Sửa nhật trình" : a === "tra_lai" ? "Sửa và gửi lại" : "Cập nhật nhật trình"}</Button>}
            </Card>
          );
        })}
      </div>
      <DriverLogDialog shift={edit} onClose={() => setEdit(null)} onSave={(d) => { run(logShift, edit!.id, d, user!.id); toast.success("Đã gửi nhật trình – chờ Chỉ huy trưởng duyệt"); setEdit(null); }} />
    </div>
  );
}

type LogData = { hours: number; km: number; fuelLiters: number; output: string; note: string; route: string; kmStart: number; kmEnd: number; fuelFiles: Attachment[] };
/** Form nhật trình của lái xe (xe ô tô: lịch trình + km đầu/cuối ca; máy: giờ máy) */
function DriverLogDialog({ shift, onClose, onSave }: { shift: EquipmentShift | null; onClose: () => void; onSave: (d: LogData) => void }) {
  const { db } = useDb();
  const e = db.equipment.find((x) => x.id === shift?.equipmentId);
  const [key, setKey] = useState("");
  const [f, setF] = useState<LogData>({ hours: 8, km: 0, fuelLiters: 0, output: "", note: "", route: "", kmStart: 0, kmEnd: 0, fuelFiles: [] });
  if (shift && key !== shift.id) {
    const prev = db.equipmentShifts.filter((x) => x.equipmentId === shift.equipmentId && x.logged !== false && x.date < shift.date && x.kmEnd).sort((a, b) => b.date.localeCompare(a.date))[0];
    const start = shift.kmStart ?? prev?.kmEnd ?? e?.totalHours ?? 0;
    setKey(shift.id);
    setF({ hours: shift.logged !== false ? shift.hours : 8, km: shift.km ?? 0, fuelLiters: shift.logged !== false ? shift.fuelLiters : 0, output: shift.output, note: shift.note, route: shift.route ?? "", kmStart: start, kmEnd: shift.kmEnd ?? start, fuelFiles: shift.fuelFiles ?? [] });
  }
  const vehicle = !!e && isVehicle(e);
  const km = Math.max(0, f.kmEnd - f.kmStart);
  const norm = vehicle ? ((e?.fuelNorm ?? 0) * km) / 100 : (e?.fuelNorm ?? 0) * f.hours;
  const over = norm > 0 && f.fuelLiters > norm * 1.08;
  const close = () => { onClose(); setKey(""); };
  return (
    <Dialog open={!!shift} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Nhật trình – {e?.code} · {e?.plate}</DialogTitle><DialogDescription>{shift?.shift} ngày {shift && fmtDate(shift.date)} · {e?.name}</DialogDescription></DialogHeader>
        <DialogBody className="grid gap-3 sm:grid-cols-2">
          {vehicle && <FormField label="Lịch trình" required className="sm:col-span-2" hint="Điểm đi → điểm đến, nội dung công việc"><Input value={f.route} onChange={(ev) => setF({ ...f, route: ev.target.value })} placeholder="VD: Trạm trộn BTXM → CHC zone R2 (tưới bảo dưỡng)" /></FormField>}
          {vehicle ? <>
            <FormField label="Đồng hồ km đầu ca" required><NumberInput value={f.kmStart} onChange={(v) => setF({ ...f, kmStart: v })} /></FormField>
            <FormField label="Đồng hồ km cuối ca" required hint={`Số km chạy: ${fmtNumber(km, 0)} km`} error={f.kmEnd < f.kmStart ? "Km cuối ca nhỏ hơn đầu ca" : undefined}><NumberInput value={f.kmEnd} onChange={(v) => setF({ ...f, kmEnd: v })} /></FormField>
          </> : <FormField label="Giờ máy hoạt động (giờ)" required><NumberInput value={f.hours} onChange={(v) => setF({ ...f, hours: v })} /></FormField>}
          <FormField label="Nhiên liệu (lít)" required hint={`Định mức ${fmtNumber(norm, 1)} lít (${e?.fuelNorm ?? 0} ${vehicle ? "lít/100 km" : "lít/giờ"})`} error={over ? `Vượt định mức ${Math.round((f.fuelLiters / norm - 1) * 100)}% – ghi rõ lý do` : undefined}><NumberInput value={f.fuelLiters} onChange={(v) => setF({ ...f, fuelLiters: v })} /></FormField>
          <FormField label={vehicle ? "Số chuyến / khối lượng" : "Khối lượng làm được"}><Input value={f.output} placeholder={vehicle ? "VD: 12 chuyến" : "VD: 320 m³"} onChange={(ev) => setF({ ...f, output: ev.target.value })} /></FormField>
          {vehicle && <FormField label="Giờ chạy xe (giờ)"><NumberInput value={f.hours} onChange={(v) => setF({ ...f, hours: v })} /></FormField>}
          <FormField label="Ghi chú" className="sm:col-span-2"><Textarea rows={2} value={f.note} onChange={(ev) => setF({ ...f, note: ev.target.value })} placeholder={over ? "Lý do vượt định mức…" : ""} /></FormField>
          <div className="sm:col-span-2"><FileUploader value={f.fuelFiles} onChange={(v) => setF({ ...f, fuelFiles: v })} accept="image/*,application/pdf" label="Ảnh đồng hồ km / phiếu cấp nhiên liệu" hint="Chụp bằng điện thoại hoặc chọn ảnh" /></div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={close}>Hủy</Button>
          <Button onClick={() => {
            if (vehicle && !f.route.trim()) return toast.error("Nhập lịch trình");
            if (vehicle && !(km > 0)) return toast.error("Km cuối ca phải lớn hơn km đầu ca");
            if (!vehicle && !(f.hours > 0)) return toast.error("Nhập giờ máy");
            if (over && !f.note.trim()) return toast.error("Nhiên liệu vượt định mức – ghi lý do vào ghi chú");
            onSave({ ...f, km: vehicle ? km : 0 }); setKey("");
          }}>Gửi Chỉ huy trưởng duyệt</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
