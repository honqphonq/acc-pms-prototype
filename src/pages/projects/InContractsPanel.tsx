import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ChevronDown, ChevronRight, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useDb } from "@/hooks/useDb";
import { useAuth } from "@/hooks/useAuth";
import { useSimulatedLoading } from "@/hooks/useSimulatedLoading";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { NumberInput } from "@/components/ui/number-input";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DataTable, FilterSelect, type Column } from "@/components/common/DataTable";
import { FormField } from "@/components/common/FormField";
import { useConfirm } from "@/components/common/ConfirmProvider";
import { AttachmentList, FileUploader } from "@/components/common/Attachments";
import { deleteInContract, saveInContract } from "@/services/actions";
import { contractTotal, inContractProgress, projectInValue } from "@/services/selectors";
import { DEMO_TODAY, diffDays } from "@/utils/date";
import { fmtDate, fmtNumber, fmtPct, fmtVnd } from "@/utils/format";
import { genId } from "@/utils/id";
import { cn } from "@/utils/cn";
import { activeProjects } from "@/utils/labels";
import type { InContract, InContractKind, RoleKey as Role, User } from "@/types";

export const IN_KIND: Record<InContractKind, { label: string; code: string; tone: "info" | "purple" | "warning" | "success"; dot: string }> = {
  vat_tu: { label: "Mua vật tư", code: "VT", tone: "info", dot: "bg-sky-500" },
  thau_phu: { label: "Thầu phụ", code: "TP", tone: "purple", dot: "bg-violet-500" },
  nhan_cong: { label: "Thuê nhân công", code: "NC", tone: "warning", dot: "bg-amber-500" },
  thue_may: { label: "Thuê máy", code: "TM", tone: "success", dot: "bg-emerald-500" },
};
const KINDS = Object.keys(IN_KIND) as InContractKind[];
const FRAMEWORK = "__tct";
/** Ai được tạo / sửa loại hợp đồng nào */
export const canEditInKind = (role: Role | undefined, kind: InContractKind) =>
  role === "lanh_dao" || role === "admin" || role === "phong_ktkt" || (role === "bp_vat_tu" && kind === "vat_tu") || (role === "phong_thiet_bi" && kind === "thue_may");
/** Người ở công trường chỉ thấy hợp đồng của dự án mình */
const SITE_ROLES: Role[] = ["chi_huy_truong", "to_truong", "cmkt"];
const supplierType = (k: InContractKind) => (k === "thau_phu" || k === "nhan_cong" ? "thau_phu" : "ncc");
const validity = (c: InContract) => { const d = diffDays(DEMO_TODAY, c.endDate); return d < 0 ? { l: "Hết hạn", c: "bg-rose-600" } : d <= 30 ? { l: "Sắp đến hạn", c: "bg-amber-500" } : { l: "Còn hiệu lực", c: "bg-success" }; };
const ty = (v: number, d = 2) => `${fmtNumber(v / 1e9, d)} tỷ`;

export function InContractsPanel({ initialProject = "" }: { initialProject?: string }) {
  const { db, run } = useDb();
  const { user } = useAuth();
  const confirm = useConfirm();
  const loading = useSimulatedLoading();
  const seeAll = !!user && !SITE_ROLES.includes(user.role);
  const myProjects = useMemo(() => activeProjects(db).filter((p) => seeAll || p.commanderId === user?.id || p.memberIds.includes(user?.id ?? "")), [db, seeAll, user]);
  const [pid, setPid] = useState(() => initialProject || (seeAll ? "" : myProjects[0]?.id ?? ""));
  const [kind, setKind] = useState<"" | InContractKind>("");
  const [supplier, setSupplier] = useState("");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [view, setView] = useState<string | null>(null);
  const [edit, setEdit] = useState<InContract | null>(null);
  const editableKinds = KINDS.filter((k) => canEditInKind(user?.role, k));

  const sName = (id: string) => db.suppliers.find((s) => s.id === id)?.name ?? "";
  const visible = db.inContracts.filter((c) => (c.projectId ? myProjects.some((p) => p.id === c.projectId) : seeAll));
  const scoped = visible.filter((c) => (!pid ? true : pid === FRAMEWORK ? !c.projectId : c.projectId === pid || (!c.projectId && inContractProgress(db, c.id, pid).allocated > 0)));
  const rows = scoped.filter((c) => (!kind || c.kind === kind) && (!supplier || c.supplierId === supplier));
  const cur = db.inContracts.find((c) => c.id === view);

  const nextCode = (projectId: string | null, k: InContractKind) => {
    const seg = projectId ? db.projects.find((p) => p.id === projectId)?.code.split("-").pop() : "TCT";
    const prefix = `ĐV-${seg}-${IN_KIND[k].code}-`;
    const n = Math.max(0, ...db.inContracts.filter((c) => c.code.startsWith(prefix)).map((c) => +c.code.slice(prefix.length) || 0));
    return `${prefix}${String(n + 1).padStart(3, "0")}`;
  };
  const blank = (): InContract => {
    const k = editableKinds[0] ?? "vat_tu";
    const projectId = pid && pid !== FRAMEWORK ? pid : pid === FRAMEWORK ? null : myProjects[0]?.id ?? null;
    return { id: "", code: nextCode(projectId, k), signNo: "", kind: k, projectId, supplierId: "", title: "", signDate: DEMO_TODAY, value: 0, startDate: DEMO_TODAY, endDate: DEMO_TODAY, files: [], note: "" };
  };
  const del = async (c: InContract) => {
    if (await confirm({ title: `Xóa hợp đồng ${c.code}?`, description: "Các dòng công nợ của hợp đồng vẫn được giữ trong mục Công nợ thầu phụ, NCC.", destructive: true, confirmText: "Xóa" })) {
      run(deleteInContract, c.id); setView(null); toast.success("Đã xóa hợp đồng đầu vào");
    }
  };

  const cols: Column<InContract>[] = [
    { key: "code", header: "Số hợp đồng", sortValue: (c) => c.code, cell: (c) => <div><div className="whitespace-nowrap font-semibold">{c.code}</div><div className="whitespace-nowrap text-[12px] text-slate-500">{c.signNo} · ký {fmtDate(c.signDate)}</div></div> },
    { key: "kind", header: "Loại", filterValue: (c) => IN_KIND[c.kind].label, cell: (c) => <Badge tone={IN_KIND[c.kind].tone} className="whitespace-nowrap">{IN_KIND[c.kind].label}</Badge> },
    { key: "sup", header: "Nhà cung cấp / Thầu phụ", sortValue: (c) => sName(c.supplierId), filterValue: (c) => sName(c.supplierId), cell: (c) => <div className="max-w-[230px] truncate" title={sName(c.supplierId)}>{sName(c.supplierId)}</div> },
    { key: "title", header: "Nội dung", filter: "text", filterValue: (c) => c.title, cell: (c) => <div className="max-w-[300px] truncate" title={c.title}>{c.title}{!c.projectId && <Badge tone="neutral" className="ml-1.5">HĐ nguyên tắc</Badge>}</div> },
    { key: "val", header: "Giá trị (tỷ)", align: "right", filter: false, sortValue: (c) => (c.projectId || !pid || pid === FRAMEWORK ? c.value : inContractProgress(db, c.id, pid).allocated), cell: (c) => {
      if (!c.projectId && pid && pid !== FRAMEWORK) return <div className="text-right"><div className="font-semibold">{fmtNumber(inContractProgress(db, c.id, pid).allocated / 1e9, 2)}</div><div className="whitespace-nowrap text-[11px] text-slate-400">giao cho dự án / {fmtNumber(c.value / 1e9, 1)}</div></div>;
      return <span className="font-semibold">{fmtNumber(c.value / 1e9, 2)}</span>;
    } },
    { key: "done", header: "Đã thực hiện · đã trả", filter: false, sortValue: (c) => inContractProgress(db, c.id).done / (c.value || 1), cell: (c) => {
      const p = inContractProgress(db, c.id, !c.projectId && pid && pid !== FRAMEWORK ? pid : undefined);
      const base = !c.projectId && pid && pid !== FRAMEWORK ? p.allocated : c.value;
      return <div className="w-36"><Progress value={base ? (p.done / base) * 100 : 0} className="h-1.5" /><div className="mt-1 whitespace-nowrap text-[11.5px] text-slate-500">{fmtPct(base ? p.done / base : 0, 0)} · đã trả {fmtNumber(p.paid / 1e9, 1)} tỷ</div></div>;
    } },
    { key: "st", header: "Hiệu lực", filterValue: (c) => validity(c).l, cell: (c) => <span className="flex items-center gap-2 whitespace-nowrap text-[13px]"><span className={cn("h-3 w-1.5 rounded-sm", validity(c).c)} />{validity(c).l}<span className="text-slate-400">· {fmtDate(c.endDate)}</span></span> },
  ];

  // số lượng theo loại (trong phạm vi dự án đang chọn, trước khi lọc loại)
  const countKind = (k: InContractKind) => scoped.filter((c) => c.kind === k && (!supplier || c.supplierId === supplier)).length;
  const supplierOpts = [...new Set(scoped.map((c) => c.supplierId))].map((id) => ({ value: id, label: sName(id) })).sort((a, b) => a.label.localeCompare(b.label, "vi"));
  const single = pid && pid !== FRAMEWORK ? db.projects.find((p) => p.id === pid) : null;

  // nhóm theo dự án khi xem tất cả
  const groups = !pid ? [...myProjects.map((p) => ({ key: p.id, title: p.name, short: p.shortName, list: rows.filter((c) => c.projectId === p.id) })), ...(seeAll ? [{ key: FRAMEWORK, title: "Hợp đồng nguyên tắc cấp Tổng công ty (dùng chung nhiều dự án)", short: "HĐ nguyên tắc", list: rows.filter((c) => !c.projectId) }] : [])].filter((g) => g.list.length) : [];

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-3 px-4 py-3">
        <FilterSelect label="Dự án" value={pid} onChange={(v) => { setPid(v); setSupplier(""); }} allLabel={seeAll ? "Tất cả dự án (nhóm theo dự án)" : "Tất cả dự án của tôi"} options={[...myProjects.map((p) => ({ value: p.id, label: p.shortName })), ...(seeAll ? [{ value: FRAMEWORK, label: "HĐ nguyên tắc cấp TCT" }] : [])]} />
        <FilterSelect label="Nhà cung cấp / thầu phụ" value={supplier} onChange={setSupplier} allLabel="Tất cả" options={supplierOpts} />
        <div className="ml-auto">{editableKinds.length > 0 && <Button onClick={() => setEdit(blank())}><Plus /> Thêm hợp đồng đầu vào</Button>}</div>
        <div className="flex w-full flex-wrap gap-2">
          <button onClick={() => setKind("")} className={cn("rounded-full border px-3 py-1 text-[13px]", !kind ? "border-primary bg-primary-soft font-semibold text-primary" : "border-slate-200 text-slate-600 hover:bg-slate-50")}>Tất cả <span className="ml-0.5 text-slate-400">{scoped.filter((c) => !supplier || c.supplierId === supplier).length}</span></button>
          {KINDS.map((k) => (
            <button key={k} onClick={() => setKind(kind === k ? "" : k)} className={cn("flex items-center gap-1.5 rounded-full border px-3 py-1 text-[13px]", kind === k ? "border-primary bg-primary-soft font-semibold text-primary" : "border-slate-200 text-slate-600 hover:bg-slate-50")}>
              <span className={cn("h-2 w-2 rounded-full", IN_KIND[k].dot)} />{IN_KIND[k].label} <span className="text-slate-400">{countKind(k)}</span>
            </button>
          ))}
        </div>
      </Card>

      {single && <ProjectBalance projectId={single.id} />}

      {pid ? (
        <Card>
          <DataTable columns={cols} rows={rows} rowKey={(c) => c.id} loading={loading} pageSize={30} onRowClick={(c) => setView(c.id)} resetKey={pid + kind + supplier}
            searchText={(c) => `${c.code} ${c.signNo} ${c.title} ${sName(c.supplierId)}`} searchPlaceholder="Tìm số hợp đồng, nội dung, nhà cung cấp..."
            emptyTitle="Chưa có hợp đồng đầu vào" />
        </Card>
      ) : groups.length === 0 ? (
        <Card className="py-12 text-center text-sm text-slate-400">Không có hợp đồng phù hợp bộ lọc</Card>
      ) : (
        <div className="space-y-2">
          {groups.map((g) => {
            const isOpen = !!open[g.key];
            return (
              <Card key={g.key} className="overflow-hidden">
                <button onClick={() => setOpen({ ...open, [g.key]: !isOpen })} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50">
                  {isOpen ? <ChevronDown className="h-4 w-4 text-slate-500" /> : <ChevronRight className="h-4 w-4 text-slate-500" />}
                  <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-slate-900">{g.title}</span>
                  <span className="flex flex-wrap justify-end gap-1">{KINDS.filter((k) => g.list.some((c) => c.kind === k)).map((k) => <span key={k} className="flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11.5px] text-slate-600"><span className={cn("h-1.5 w-1.5 rounded-full", IN_KIND[k].dot)} />{g.list.filter((c) => c.kind === k).length}</span>)}</span>
                  <span className="whitespace-nowrap text-[13px] text-slate-600">{g.list.length} HĐ · <b className="text-slate-900">{ty(g.list.reduce((x, c) => x + c.value, 0), 1)}</b></span>
                </button>
                {isOpen && <div className="border-t"><DataTable columns={cols} rows={g.list} rowKey={(c) => c.id} pageSize={50} onRowClick={(c) => setView(c.id)} /></div>}
              </Card>
            );
          })}
        </div>
      )}

      {/* Chi tiết */}
      <Sheet open={!!cur} onOpenChange={(o) => !o && setView(null)}>
        <SheetContent className="sm:max-w-xl">
          {cur && <InDetail c={cur} canEdit={canEditInKind(user?.role, cur.kind)} onEdit={() => { setEdit({ ...cur }); setView(null); }} onDelete={() => del(cur)} />}
        </SheetContent>
      </Sheet>

      <InContractForm value={edit} onClose={() => setEdit(null)} user={user} seeAll={seeAll} myProjects={myProjects} editableKinds={editableKinds} nextCode={nextCode}
        onSave={(c) => { const isNew = !c.id; run(saveInContract, { ...c, id: c.id || genId("dv") }); setEdit(null); toast.success(isNew ? "Đã thêm hợp đồng đầu vào" : "Đã cập nhật hợp đồng", { description: c.code }); }} />
    </div>
  );
}

/** Cân đối hợp đồng của 1 dự án: đầu ra (CĐT) – đầu vào đã ký */
export function ProjectBalance({ projectId, compact }: { projectId: string; compact?: boolean }) {
  const { db } = useDb();
  const p = db.projects.find((x) => x.id === projectId);
  if (!p) return null;
  const out = contractTotal(db, projectId);
  const inn = projectInValue(db, projectId);
  const over = inn.total > p.budget;
  return (
    <Card className={cn("p-4", compact && "shadow-none")}>
      <div className="grid gap-4 sm:grid-cols-3">
        <div><div className="text-[12.5px] text-slate-500">Hợp đồng với CĐT (gồm phụ lục)</div><div className="mt-0.5 text-[22px] font-bold text-slate-900">{ty(out, 1)}</div></div>
        <div><div className="text-[12.5px] text-slate-500">Đã ký đầu vào</div><div className="mt-0.5 text-[22px] font-bold text-orange-600">{ty(inn.total, 1)} <span className="text-[14px] font-semibold text-slate-500">({fmtPct(out ? inn.total / out : 0, 0)})</span></div></div>
        <div><div className="text-[12.5px] text-slate-500">Chênh lệch</div><div className={cn("mt-0.5 text-[22px] font-bold", out - inn.total >= 0 ? "text-success-fg" : "text-rose-600")}>{ty(out - inn.total, 1)}</div></div>
      </div>
      <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-slate-100">
        {KINDS.map((k) => (inn.byKind[k] ? <div key={k} className={IN_KIND[k].dot} style={{ width: `${Math.min(100, (inn.byKind[k] / (out || 1)) * 100)}%` }} title={`${IN_KIND[k].label}: ${ty(inn.byKind[k], 1)}`} /> : null))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-slate-600">
        {KINDS.map((k) => <span key={k} className="flex items-center gap-1.5"><span className={cn("h-2 w-2 rounded-full", IN_KIND[k].dot)} />{IN_KIND[k].label}: <b className="text-slate-800">{ty(inn.byKind[k] ?? 0, 1)}</b></span>)}
        {inn.framework.length > 0 && <span className="text-slate-400">· gồm {ty(inn.framework.reduce((x, f) => x + f.v, 0), 1)} giao theo HĐ nguyên tắc</span>}
      </div>
      {over && <div className="mt-3 flex items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-700"><AlertTriangle className="h-4 w-4" />Tổng hợp đồng đầu vào vượt ngân sách dự kiến của dự án ({ty(p.budget, 1)}) {ty(inn.total - p.budget, 1)}</div>}
    </Card>
  );
}

function InDetail({ c, canEdit, onEdit, onDelete }: { c: InContract; canEdit: boolean; onEdit: () => void; onDelete: () => void }) {
  const { db } = useDb();
  const navigate = useNavigate();
  const s = db.suppliers.find((x) => x.id === c.supplierId);
  const prog = inContractProgress(db, c.id);
  const rows: [string, string][] = [
    ["Số hợp đồng đã ký", c.signNo || "—"], ["Ngày ký", fmtDate(c.signDate)],
    ["Loại", IN_KIND[c.kind].label], ["Dự án", c.projectId ? db.projects.find((p) => p.id === c.projectId)?.name ?? "" : "Hợp đồng nguyên tắc cấp Tổng công ty"],
    ["Nhà cung cấp / Thầu phụ", s?.name ?? ""], ["Thời gian thực hiện", `${fmtDate(c.startDate)} – ${fmtDate(c.endDate)} · ${validity(c).l}`],
    ["Nội dung", c.title], ...(c.note ? [["Ghi chú", c.note] as [string, string]] : []),
  ];
  return (
    <>
      <SheetHeader><SheetTitle className="flex items-center gap-2">{c.code}<Badge tone={IN_KIND[c.kind].tone}>{IN_KIND[c.kind].label}</Badge></SheetTitle><p className="text-xs text-slate-500">Hợp đồng đầu vào</p></SheetHeader>
      <SheetBody className="space-y-5">
        <dl className="grid gap-3 text-[13.5px] sm:grid-cols-2">{rows.map(([k, v]) => <div key={k} className={k === "Nội dung" || k === "Dự án" ? "sm:col-span-2" : ""}><dt className="text-[12px] text-slate-500">{k}</dt><dd className="font-medium text-slate-900">{v}</dd></div>)}</dl>
        <section className="rounded-lg border p-3">
          <div className="grid grid-cols-2 gap-3 text-[13px] sm:grid-cols-4">
            {[["Giá trị hợp đồng", c.value], ["Đã thực hiện", prog.done], ["Đã thanh toán", prog.paid], ["Còn phải trả", prog.done - prog.paid]].map(([k, v]) => <div key={k as string}><div className="text-[12px] text-slate-500">{k}</div><div className="font-semibold text-slate-900">{fmtNumber((v as number) / 1e9, 2)} tỷ</div></div>)}
          </div>
          <Progress value={c.value ? (prog.done / c.value) * 100 : 0} className="mt-3 h-2" />
          <div className="mt-1 text-[12px] text-slate-500">Thực hiện {fmtPct(c.value ? prog.done / c.value : 0, 0)} giá trị hợp đồng · số liệu từ mục Công nợ thầu phụ, NCC</div>
        </section>
        {!c.projectId && (
          <section>
            <h4 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-slate-600">Phân bổ theo dự án ({prog.debts.length})</h4>
            <div className="divide-y rounded-lg border text-[13px]">
              {prog.debts.map((d) => <div key={d.id} className="flex items-center justify-between gap-3 px-3 py-2"><span className="font-medium">{db.projects.find((p) => p.id === d.projectId)?.shortName}</span><span className="text-right"><b>{fmtVnd(d.contractValue)} đ</b><span className="block text-[11.5px] text-slate-500">đã trả {fmtVnd(d.paidValue)} đ</span></span></div>)}
              {!prog.debts.length && <div className="px-3 py-3 text-slate-400">Chưa giao hàng cho dự án nào</div>}
            </div>
          </section>
        )}
        <section><h4 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-slate-600">File đính kèm ({c.files.length})</h4><AttachmentList files={c.files} /></section>
      </SheetBody>
      <SheetFooter>
        <Button variant="outline" className="mr-auto" onClick={() => navigate("/finance/debts")}>Xem công nợ</Button>
        {canEdit && <><Button variant="outline" className="text-rose-600" onClick={onDelete}><Trash2 /> Xóa</Button><Button onClick={onEdit}><Pencil /> Cập nhật</Button></>}
      </SheetFooter>
    </>
  );
}

function InContractForm({ value, onClose, onSave, user, seeAll, myProjects, editableKinds, nextCode }: {
  value: InContract | null; onClose: () => void; onSave: (c: InContract) => void; user: User | null; seeAll: boolean;
  myProjects: { id: string; code: string; name: string }[]; editableKinds: InContractKind[]; nextCode: (p: string | null, k: InContractKind) => string;
}) {
  const { db } = useDb();
  const [e, setE] = useState<InContract | null>(null);
  const [last, setLast] = useState<InContract | null>(null);
  if (value !== last) { setLast(value); setE(value); }
  if (!e) return null;
  const isNew = !e.id;
  // đã phát sinh tiền (đã thực hiện / thanh toán) thì không đổi dự án
  const locked = !isNew && db.debts.some((d) => d.contractId === e.id && (d.paidValue > 0 || d.doneValue > 0));
  const set = (ch: Partial<InContract>) => {
    const n = { ...e, ...ch };
    if (isNew && ("kind" in ch || "projectId" in ch)) n.code = nextCode(n.projectId, n.kind);
    if ("kind" in ch && db.suppliers.find((s) => s.id === n.supplierId)?.type !== supplierType(n.kind)) n.supplierId = "";
    setE(n);
  };
  const sups = db.suppliers.filter((s) => s.active !== false && (s.type ?? "ncc") === supplierType(e.kind));
  const save = () => {
    if (!e.projectId && !seeAll) return toast.error("Chọn dự án");
    if (!e.supplierId) return toast.error("Chọn nhà cung cấp / thầu phụ từ danh mục");
    if (!e.signNo.trim() || !e.title.trim()) return toast.error("Nhập số hợp đồng đã ký và nội dung");
    if (e.endDate < e.startDate) return toast.error("Ngày kết thúc phải sau ngày bắt đầu");
    onSave({ ...e, signNo: e.signNo.trim(), title: e.title.trim() });
  };
  void user;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>{isNew ? "Thêm" : "Cập nhật"} hợp đồng đầu vào</DialogTitle></DialogHeader>
        <DialogBody className="grid max-h-[70vh] gap-3 overflow-y-auto sm:grid-cols-2">
          <FormField label="Dự án" required className="sm:col-span-2" hint={locked ? "Hợp đồng đã phát sinh giá trị thực hiện / thanh toán nên không đổi được dự án" : !e.projectId ? "Hợp đồng nguyên tắc: mỗi lần giao hàng ghi công nợ cho dự án nhận hàng" : undefined}>
            <div className="flex items-center gap-2">
              <Select className="flex-1" disabled={locked} value={e.projectId ?? FRAMEWORK} onChange={(ev) => set({ projectId: ev.target.value === FRAMEWORK ? null : ev.target.value })}
                options={[...myProjects.map((p) => ({ value: p.id, label: `${p.code} – ${p.name}` })), ...(seeAll ? [{ value: FRAMEWORK, label: "Hợp đồng nguyên tắc cấp Tổng công ty (dùng chung nhiều dự án)" }] : [])]} />
              {locked && <Lock className="h-4 w-4 text-slate-400" />}
            </div>
          </FormField>
          <FormField label="Loại hợp đồng" required><Select value={e.kind} onChange={(ev) => set({ kind: ev.target.value as InContractKind })} options={(isNew ? editableKinds : KINDS.filter((k) => editableKinds.includes(k) || k === e.kind)).map((k) => ({ value: k, label: IN_KIND[k].label }))} /></FormField>
          <FormField label="Mã quản lý" hint="Tự sinh theo dự án và loại hợp đồng"><Input value={e.code} readOnly className="bg-slate-50 font-semibold" /></FormField>
          <FormField label={e.kind === "thau_phu" || e.kind === "nhan_cong" ? "Thầu phụ / tổ nhân công" : "Nhà cung cấp"} required className="sm:col-span-2" hint="Chọn từ danh mục NCC và thầu phụ (Tài chính kế toán → Công nợ thầu phụ, NCC)">
            <Select value={e.supplierId} placeholder="— Chọn từ danh mục —" onChange={(ev) => set({ supplierId: ev.target.value })} options={sups.map((s) => ({ value: s.id, label: `${s.code} – ${s.name}` }))} />
          </FormField>
          <FormField label="Số hợp đồng đã ký" required><Input value={e.signNo} onChange={(ev) => set({ signNo: ev.target.value })} placeholder="VD: 72/2026/HĐMB-P01" /></FormField>
          <FormField label="Ngày ký"><Input type="date" value={e.signDate} onChange={(ev) => set({ signDate: ev.target.value })} /></FormField>
          <FormField label="Nội dung" required className="sm:col-span-2"><Input value={e.title} onChange={(ev) => set({ title: ev.target.value })} placeholder="VD: Cung cấp thép CB400-V cho hạng mục sân đỗ" /></FormField>
          <FormField label="Giá trị hợp đồng (VNĐ)" required><NumberInput value={e.value} onChange={(v) => set({ value: v })} /></FormField>
          <div />
          <FormField label="Thời gian thực hiện – từ ngày"><Input type="date" value={e.startDate} onChange={(ev) => set({ startDate: ev.target.value })} /></FormField>
          <FormField label="Đến ngày"><Input type="date" value={e.endDate} onChange={(ev) => set({ endDate: ev.target.value })} /></FormField>
          <FormField label="Ghi chú" className="sm:col-span-2"><Textarea rows={2} value={e.note} onChange={(ev) => set({ note: ev.target.value })} /></FormField>
          <FormField label="File đính kèm" className="sm:col-span-2"><FileUploader value={e.files} onChange={(files) => set({ files })} /></FormField>
        </DialogBody>
        <DialogFooter><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={save}>Lưu</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
