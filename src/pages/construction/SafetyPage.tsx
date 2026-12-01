import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertOctagon, CheckCircle2, CircleDashed, ClipboardCheck, Download, FileText, HardHat, Plus, ShieldCheck, Truck, Users, XCircle } from "lucide-react";
import { toast } from "sonner";
import { useDb } from "@/hooks/useDb";
import { useAuth } from "@/hooks/useAuth";
import { useQueryParam } from "@/hooks/useQueryParam";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tip } from "@/components/ui/tooltip";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageHeader } from "@/components/common/PageHeader";
import { KpiCard } from "@/components/common/KpiCard";
import { FormField } from "@/components/common/FormField";
import { DataTable, FilterSelect, type Column } from "@/components/common/DataTable";
import { AttachmentList, FileUploader } from "@/components/common/Attachments";
import { healthState } from "@/components/common/HealthDate";
import { OperatorLink } from "@/components/equipment/OperatorLink";
import { saveRow } from "@/services/actions";
import { operatorEligibility } from "@/services/operatorCheck";
import { activeProjects } from "@/utils/labels";
import { DEMO_TODAY, addDays, diffDays } from "@/utils/date";
import { fmtDate } from "@/utils/format";
import { genId } from "@/utils/id";
import { writeXlsx } from "@/utils/xlsx";
import { cn } from "@/utils/cn";
import type { Database, Equipment, SafetyInspection, SafetyPrepItem, SiteStaff } from "@/types";

// ======================= Quy tắc checklist =======================

/** 6 nhóm huấn luyện ATVSLĐ (Nghị định 44/2016/NĐ-CP) */
export const SAFETY_GROUPS: Record<number, string> = {
  1: "Nhóm 1 – Người quản lý phụ trách ATVSLĐ",
  2: "Nhóm 2 – Người làm công tác ATVSLĐ",
  3: "Nhóm 3 – Công việc có yêu cầu nghiêm ngặt về ATVSLĐ",
  4: "Nhóm 4 – Người lao động khác",
  5: "Nhóm 5 – Người làm công tác y tế",
  6: "Nhóm 6 – An toàn, vệ sinh viên",
};

type Check = { key: string; label: string; ok: boolean; note?: string; required: boolean };
/** Checklist đầu vào của 1 nhân sự (TCT và thầu phụ) */
export function staffChecklist(s: SiteStaff): Check[] {
  const h = healthState(s.healthCheck);
  const g3 = s.safetyGroup === 3;
  const cardOk = !!s.docs?.the_at && (!s.atldCardExpiry || s.atldCardExpiry >= DEMO_TODAY);
  return [
    { key: "cccd", label: "CCCD / CMQĐ", ok: !!s.docs?.cccd, required: true },
    { key: "syll", label: "Sơ yếu lý lịch", ok: !!s.docs?.syll, required: true },
    { key: "hdld", label: "Hợp đồng lao động", ok: !!s.docs?.hdld, required: true },
    { key: "ksk", label: "Khám sức khỏe còn hạn", ok: !!s.docs?.ksk && (h === "ok" || h === "soon"), note: h === "late" ? "Quá hạn khám" : !s.healthCheck ? "Chưa khám" : undefined, required: true },
    { key: "bh", label: "Bảo hiểm TNLĐ 24h", ok: !!s.docs?.bao_hiem, required: true },
    { key: "hl", label: "Huấn luyện ATVSLĐ đầu vào", ok: !!s.safetyTraining, note: s.safetyTraining ? `${fmtDate(s.safetyTraining.date)} · ${s.safetyTraining.trainer}` : undefined, required: true },
    { key: "the", label: "Thẻ ATLĐ / GCN huấn luyện", ok: !g3 || cardOk, note: !g3 ? "Không bắt buộc với nhóm này" : s.atldCardExpiry ? `Hết hạn ${fmtDate(s.atldCardExpiry)}` : undefined, required: g3 },
    { key: "ppe", label: "Cấp phát phương tiện bảo vệ cá nhân", ok: !!s.ppeIssuedAt, note: s.ppeIssuedAt ? `Cấp ngày ${fmtDate(s.ppeIssuedAt)}` : undefined, required: true },
  ];
}
const cardSoon = (s: SiteStaff) => s.safetyGroup === 3 && !!s.atldCardExpiry && s.atldCardExpiry >= DEMO_TODAY && diffDays(DEMO_TODAY, s.atldCardExpiry) <= 30;

/** Thiết bị có yêu cầu nghiêm ngặt về ATVSLĐ (cần kiểm định kỹ thuật an toàn) */
export const isStrictEquipment = (e: Pick<Equipment, "group">) => /cần trục|trạm trộn|nồi hơi|vận thăng|xe nâng|bình khí/i.test(e.group);
export function equipmentChecklist(db: Database, e: Equipment): Check[] {
  const strict = isStrictEquipment(e);
  const op = db.operators.find((o) => o.id === e.operatorId);
  const el = op ? operatorEligibility(e, op) : null;
  const insp = !!e.inspectionDue && e.inspectionDue >= DEMO_TODAY;
  return [
    { key: "own", label: "Giấy đăng ký / chứng minh chủ sở hữu", ok: e.ownership === "so_huu" || !!e.ownerProof, note: e.ownership === "so_huu" ? "Tài sản TCT" : e.rentalSupplier, required: true },
    { key: "kd", label: "Kiểm định kỹ thuật an toàn còn hạn", ok: !strict || insp, note: !strict ? (e.inspectionDue ? `Hạn ${fmtDate(e.inspectionDue)}` : "Không thuộc danh mục YCNN") : e.inspectionDue ? `Hạn ${fmtDate(e.inspectionDue)}` : "Chưa có kiểm định", required: strict },
    { key: "bh", label: "Bảo hiểm thiết bị còn hạn", ok: !!e.insuranceDue && e.insuranceDue >= DEMO_TODAY, note: e.insuranceDue ? `Hạn ${fmtDate(e.insuranceDue)}` : "Chưa có", required: true },
    { key: "op", label: "Người vận hành đủ điều kiện", ok: !!el?.ok, note: !op ? "Chưa giao người vận hành" : el?.checks.filter((c) => !c.ok).map((c) => c.label).join(", ") || op.name, required: true },
    { key: "kt", label: "Kiểm tra an toàn trước khi đưa vào", ok: !!e.entryCheckDate, note: e.entryCheckDate ? fmtDate(e.entryCheckDate) : undefined, required: true },
  ];
}
function equipmentVerdict(db: Database, e: Equipment) {
  const c = equipmentChecklist(db, e);
  if (isStrictEquipment(e) && !c.find((x) => x.key === "kd")!.ok) return { tone: "danger" as const, label: "Không được đưa vào dự án", c };
  if (c.every((x) => x.ok)) return { tone: "success" as const, label: "Được phép sử dụng", c };
  return { tone: "warning" as const, label: "Thiếu hồ sơ", c };
}

const PREP_ST = { chua: { label: "Chưa thực hiện", tone: "neutral" as const }, dang: { label: "Đang lập", tone: "info" as const }, cho_cdt: { label: "Chờ CĐT phê duyệt", tone: "warning" as const }, xong: { label: "Hoàn thành", tone: "success" as const } };

function CheckList({ items }: { items: Check[] }) {
  return (
    <div className="divide-y rounded-lg border">
      {items.map((c) => (
        <div key={c.key} className="flex items-center gap-2.5 px-3 py-2 text-[13px]">
          {c.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" /> : c.required ? <XCircle className="h-4 w-4 shrink-0 text-rose-500" /> : <CircleDashed className="h-4 w-4 shrink-0 text-slate-400" />}
          <span className={cn("flex-1", !c.ok && c.required && "font-medium text-slate-800")}>{c.label}</span>
          {c.note && <span className={cn("text-[12px]", c.ok ? "text-slate-500" : "text-rose-600")}>{c.note}</span>}
        </div>
      ))}
    </div>
  );
}

// ======================= Trang =======================

export default function SafetyPage() {
  const { db } = useDb();
  const [pid, setPid] = useQueryParam("project", "p01");
  const [tab, setTab] = useQueryParam("tab", "nhan-su");
  const project = db.projects.find((p) => p.id === pid);
  const prep = db.safetyPrep.filter((x) => x.projectId === pid);
  const staff = db.siteStaff.filter((s) => s.projectId === pid && s.status === "dang_lam");
  const eqs = db.equipment.filter((e) => e.currentProjectId === pid);
  const lacking = staff.filter((s) => staffChecklist(s).some((c) => c.required && !c.ok)).length;
  const eqBad = eqs.filter((e) => equipmentVerdict(db, e).tone !== "success").length;
  return (
    <div>
      <PageHeader title="An toàn vệ sinh lao động" description="Mỗi đối tượng vào dự án có một checklist: đủ mục thì được phép, thiếu thì cảnh báo. Chuẩn bị trước thi công → nhân sự, máy thiết bị vào dự án → kiểm tra hiện trường hằng ngày."
        actions={<Select className="w-64" value={pid} onChange={(e) => setPid(e.target.value)} options={activeProjects(db).map((p) => ({ value: p.id, label: p.shortName }))} />} />
      <div className="mb-4 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiCard label="Chuẩn bị trước thi công" value={`${prep.filter((x) => x.status === "xong").length}/${prep.length}`} tone="navy" icon={<ClipboardCheck />} progress={prep.length ? prep.filter((x) => x.status === "xong").length / prep.length : 0} onClick={() => setTab("chuan-bi")} sub="Hồ sơ ATVSLĐ đã hoàn thành" />
        <KpiCard label="Nhân sự thiếu điều kiện" value={lacking} unit={`/ ${staff.length} người`} tone={lacking ? "danger" : "success"} icon={<Users />} onClick={() => setTab("nhan-su")} sub="Chỉ được cấp thẻ tạm theo ngày" />
        <KpiCard label="Máy thiết bị chưa đạt" value={eqBad} unit={`/ ${eqs.length} máy`} tone={eqBad ? "warning" : "success"} icon={<Truck />} onClick={() => setTab("thiet-bi")} sub="Thiếu hồ sơ hoặc không được đưa vào" />
        <KpiCard label="Lỗi lặp lại tại hiện trường" value={repeatIssues(db.safetyInspections.filter((x) => x.projectId === pid)).filter((r) => r.streak >= 2).length} tone="danger" icon={<AlertOctagon />} onClick={() => setTab("hien-truong")} sub="Lỗi lần 3 → đề xuất dừng thi công" />
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4 rounded-xl bg-white px-2">
          <TabsTrigger value="chuan-bi">Chuẩn bị trước thi công</TabsTrigger>
          <TabsTrigger value="nhan-su">Nhân sự vào dự án ({staff.length})</TabsTrigger>
          <TabsTrigger value="thiet-bi">Máy thiết bị vào dự án ({eqs.length})</TabsTrigger>
          <TabsTrigger value="hien-truong">Kiểm tra hiện trường</TabsTrigger>
        </TabsList>
        <TabsContent value="chuan-bi"><PrepTab items={prep} /></TabsContent>
        <TabsContent value="nhan-su"><StaffTab staff={staff} projectName={project?.shortName ?? ""} /></TabsContent>
        <TabsContent value="thiet-bi"><EquipmentTab eqs={eqs} /></TabsContent>
        <TabsContent value="hien-truong"><FieldTab pid={pid} /></TabsContent>
      </Tabs>
    </div>
  );
}

// ======================= Tab 1: Chuẩn bị =======================
function PrepTab({ items }: { items: SafetyPrepItem[] }) {
  const { db, run } = useDb();
  const { can } = useAuth();
  const [edit, setEdit] = useState<SafetyPrepItem | null>(null);
  const done = items.filter((x) => x.status === "xong").length;
  const editable = can("plan.edit") || can("admin");
  return (
    <Card>
      <CardHeader>
        <div><CardTitle>Checklist công tác chuẩn bị trước khi thi công</CardTitle><p className="mt-0.5 text-[12.5px] text-slate-500">Hoàn thành {done}/{items.length} hồ sơ</p></div>
        <div className="w-48"><Progress value={items.length ? done / items.length : 0} tone={done === items.length ? "success" : "info"} /></div>
      </CardHeader>
      <div className="divide-y">
        {items.map((x, i) => {
          const late = x.status !== "xong" && x.deadline < DEMO_TODAY;
          return (
            <div key={x.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold", x.status === "xong" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600")}>{x.status === "xong" ? <CheckCircle2 className="h-4 w-4" /> : i + 1}</span>
              <div className="min-w-[260px] flex-1">
                <div className="font-medium text-slate-800">{x.name}{x.needOwnerApproval && <Badge tone="outline" className="ml-2">CĐT phê duyệt</Badge>}</div>
                <div className="text-[12px] text-slate-500">Phụ trách: {db.users.find((u) => u.id === x.assigneeId)?.name} · <span className={late ? "font-semibold text-rose-600" : ""}>Hạn {fmtDate(x.deadline)}</span>{x.doneDate && ` · Hoàn thành ${fmtDate(x.doneDate)}`}{x.note && ` · ${x.note}`}</div>
              </div>
              <div className="max-w-[260px]">{x.files.length > 0 && <AttachmentList files={x.files} />}</div>
              <Badge tone={PREP_ST[x.status].tone}>{PREP_ST[x.status].label}</Badge>
              {editable && <Button size="xs" variant="outline" onClick={() => setEdit(x)}>Cập nhật</Button>}
            </div>
          );
        })}
      </div>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{edit?.name}</DialogTitle><DialogDescription>{edit?.needOwnerApproval ? "Hồ sơ cần Chủ đầu tư phê duyệt" : "Hồ sơ nội bộ"}</DialogDescription></DialogHeader>
          {edit && <DialogBody className="grid gap-3 sm:grid-cols-2">
            <FormField label="Trạng thái"><Select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as SafetyPrepItem["status"], doneDate: e.target.value === "xong" ? edit.doneDate ?? DEMO_TODAY : null })} options={Object.entries(PREP_ST).filter(([k]) => edit.needOwnerApproval || k !== "cho_cdt").map(([value, v]) => ({ value, label: v.label }))} /></FormField>
            <FormField label="Người phụ trách"><Select value={edit.assigneeId} onChange={(e) => setEdit({ ...edit, assigneeId: e.target.value })} options={db.users.filter((u) => ["chi_huy_truong", "phong_ktkt", "to_truong"].includes(u.role) && !u.isOperator).map((u) => ({ value: u.id, label: u.name }))} /></FormField>
            <FormField label="Hạn hoàn thành"><Input type="date" value={edit.deadline} onChange={(e) => setEdit({ ...edit, deadline: e.target.value })} /></FormField>
            <FormField label="Ngày hoàn thành"><Input type="date" value={edit.doneDate ?? ""} onChange={(e) => setEdit({ ...edit, doneDate: e.target.value || null })} /></FormField>
            <FormField label="Ghi chú" className="sm:col-span-2"><Textarea rows={2} value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} /></FormField>
            <div className="sm:col-span-2"><FileUploader value={edit.files} onChange={(v) => setEdit({ ...edit, files: v })} label="Đính kèm hồ sơ (bản phê duyệt, quyết định…)" /></div>
          </DialogBody>}
          <DialogFooter><Button variant="outline" onClick={() => setEdit(null)}>Hủy</Button><Button onClick={() => { run(saveRow, "safetyPrep", edit!); toast.success("Đã cập nhật"); setEdit(null); }}>Lưu</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

// ======================= Tab 2: Nhân sự =======================
function StaffTab({ staff, projectName }: { staff: SiteStaff[]; projectName: string }) {
  const { db, run } = useDb();
  const { can } = useAuth();
  const [st, setSt] = useState("");
  const [unit, setUnit] = useState("");
  const [open, setOpen] = useState<SiteStaff | null>(null);
  const unitName = (s: SiteStaff) => (s.subcontractorId ? db.suppliers.find((x) => x.id === s.subcontractorId)?.name ?? "Thầu phụ" : "Tổng công ty ACC");
  const missing = (s: SiteStaff) => staffChecklist(s).filter((c) => c.required && !c.ok);
  const rows = staff.filter((s) => (!st || (st === "du") === (missing(s).length === 0) || (st === "the" && cardSoon(s))) && (!unit || (unit === "tct" ? !s.subcontractorId : s.subcontractorId === unit)));
  const subs = [...new Set(staff.map((s) => s.subcontractorId).filter(Boolean))] as string[];
  const cols: Column<SiteStaff>[] = [
    { key: "n", header: "Họ và tên", sticky: true, sortValue: (s) => s.name, cell: (s) => <div className="whitespace-nowrap"><div className="font-medium text-slate-800">{s.name}</div><div className="text-[11px] text-slate-500">{s.code} · {s.position}</div></div> },
    { key: "u", header: "Đơn vị", sortValue: unitName, filterValue: unitName, cell: (s) => <span className={cn("block max-w-[200px] truncate text-[12.5px]", s.subcontractorId && "text-violet-700")} title={unitName(s)}>{unitName(s)}</span> },
    { key: "g", header: "Nhóm HL", sortValue: (s) => s.safetyGroup ?? 9, filterValue: (s) => `Nhóm ${s.safetyGroup ?? "—"}`, cell: (s) => <Tip content={SAFETY_GROUPS[s.safetyGroup ?? 4]}><span className="whitespace-nowrap">Nhóm {s.safetyGroup ?? "—"}</span></Tip> },
    { key: "p", header: "Checklist đầu vào", sortValue: (s) => -missing(s).length, cell: (s) => { const c = staffChecklist(s).filter((x) => x.required); const ok = c.filter((x) => x.ok).length; return <div className="w-28"><div className="mb-0.5 text-[12px] font-medium">{ok}/{c.length}</div><Progress value={ok / c.length} tone={ok === c.length ? "success" : "warning"} /></div>; } },
    { key: "m", header: "Còn thiếu", filter: false, cell: (s) => { const m = missing(s); return m.length ? <div className="flex max-w-[320px] flex-wrap gap-1">{m.map((c) => <span key={c.key} className="rounded bg-rose-50 px-1.5 py-0.5 text-[11.5px] text-rose-700 ring-1 ring-rose-200">{c.label}</span>)}</div> : <span className="text-[12.5px] text-emerald-700">Đủ hồ sơ</span>; } },
    { key: "t", header: "Thẻ ra vào", sortValue: (s) => missing(s).length, filterValue: (s) => (missing(s).length ? "Thẻ tạm theo ngày" : "Thẻ chính thức"), cell: (s) => (missing(s).length ? <Badge tone="warning">Thẻ tạm theo ngày</Badge> : <Badge tone="success">Thẻ chính thức</Badge>) },
    { key: "c", header: "Hạn thẻ ATLĐ", sortValue: (s) => s.atldCardExpiry ?? "", cell: (s) => (s.atldCardExpiry ? <span className={cn("whitespace-nowrap", s.atldCardExpiry < DEMO_TODAY ? "font-semibold text-rose-600" : cardSoon(s) && "font-semibold text-amber-600")}>{fmtDate(s.atldCardExpiry)}{cardSoon(s) && " · sắp hết"}</span> : <span className="text-slate-300">—</span>) },
    { key: "a", header: "", cell: (s) => <Button size="xs" variant="outline" onClick={() => setOpen(s)}>Checklist</Button> },
  ];
  const report = () => writeXlsx(`Quan-so-ATVSLD-${DEMO_TODAY}.xlsx`, "Quân số", [[`BÁO CÁO QUÂN SỐ RA VÀO – ${projectName.toUpperCase()} – NGÀY ${fmtDate(DEMO_TODAY)}`], [], ["STT", "Họ và tên", "Mã", "Đơn vị", "Chức danh", "Nhóm HL", "Thẻ ra vào", "Còn thiếu"], ...rows.map((s, i) => [i + 1, s.name, s.code, unitName(s), s.position, s.safetyGroup ?? "", missing(s).length ? "Thẻ tạm" : "Chính thức", missing(s).map((c) => c.label).join(", ")])], [6, 24, 10, 30, 26, 8, 12, 50]);
  const cur = open ? db.siteStaff.find((x) => x.id === open.id) ?? open : null;
  const patch = (c: Partial<SiteStaff>) => { if (cur) { run(saveRow, "siteStaff", { ...cur, ...c }); } };
  return (
    <>
      <Card>
        <DataTable columns={cols} rows={rows} rowKey={(s) => s.id} pageSize={15} resetKey={st + unit}
          searchText={(s) => `${s.name} ${s.code} ${s.position} ${unitName(s)}`} searchPlaceholder="Tìm nhân sự…"
          toolbar={<>
            <FilterSelect value={st} onChange={setSt} allLabel="Tất cả nhân sự" options={[{ value: "thieu", label: "Thiếu điều kiện (thẻ tạm)" }, { value: "du", label: "Đủ điều kiện (thẻ chính thức)" }, { value: "the", label: "Thẻ ATLĐ hết hạn trong 30 ngày" }]} />
            <FilterSelect value={unit} onChange={setUnit} allLabel="TCT & nhà thầu phụ" options={[{ value: "tct", label: "Tổng công ty ACC" }, ...subs.map((id) => ({ value: id, label: db.suppliers.find((x) => x.id === id)?.name ?? id }))]} />
          </>}
          toolbarRight={<Button variant="outline" onClick={report}><Download /> Báo cáo quân số</Button>} />
      </Card>
      <Dialog open={!!cur} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Checklist đầu vào – {cur?.name}</DialogTitle><DialogDescription>{cur && `${cur.position} · ${unitName(cur)}`}</DialogDescription></DialogHeader>
          {cur && <DialogBody className="space-y-4">
            <div className="flex items-center gap-3 rounded-lg border p-3">
              <HardHat className={cn("h-8 w-8", missing(cur).length ? "text-amber-500" : "text-emerald-600")} />
              <div className="flex-1"><div className="font-semibold">{missing(cur).length ? "Thẻ ra vào tạm – có giá trị trong ngày" : "Đủ điều kiện – cấp thẻ ra vào chính thức đến hết dự án"}</div><div className="text-[12.5px] text-slate-500">{missing(cur).length ? `Còn thiếu ${missing(cur).length} mục` : "Đã hoàn thành toàn bộ checklist"}</div></div>
              <FormField label="Nhóm huấn luyện" className="w-64"><Select value={String(cur.safetyGroup ?? 4)} onChange={(e) => patch({ safetyGroup: Number(e.target.value) })} options={Object.entries(SAFETY_GROUPS).map(([value, label]) => ({ value, label }))} /></FormField>
            </div>
            <CheckList items={staffChecklist(cur)} />
            {can("progress.update") || can("admin") ? <div className="grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-3">
              <div className="sm:col-span-3 text-[12px] font-semibold uppercase tracking-wide text-slate-600">Cập nhật nhanh</div>
              <Button size="sm" variant="outline" onClick={() => { patch({ safetyTraining: { date: DEMO_TODAY, trainer: "Đặng Văn Khoa (Cán bộ an toàn)", content: "Huấn luyện ATVSLĐ đầu vào theo bảng đánh giá rủi ro", files: [] } }); toast.success("Đã ghi nhận huấn luyện đầu vào hôm nay"); }} disabled={!!cur.safetyTraining}><ShieldCheck /> Đã huấn luyện đầu vào</Button>
              <Button size="sm" variant="outline" onClick={() => { patch({ ppeIssuedAt: DEMO_TODAY }); toast.success("Đã ghi nhận cấp phát PTBVCN"); }} disabled={!!cur.ppeIssuedAt}><HardHat /> Đã cấp PTBVCN</Button>
              <Button size="sm" variant="outline" onClick={() => { patch({ docs: { ...cur.docs, bao_hiem: true } }); toast.success("Đã ghi nhận bảo hiểm TNLĐ 24h"); }} disabled={!!cur.docs?.bao_hiem}><FileText /> Có BH TNLĐ 24h</Button>
              {cur.safetyGroup === 3 && <FormField label="Hạn thẻ ATLĐ" className="sm:col-span-3"><Input type="date" value={cur.atldCardExpiry ?? ""} onChange={(e) => patch({ atldCardExpiry: e.target.value || null, docs: { ...cur.docs, the_at: !!e.target.value } })} /></FormField>}
              <p className="sm:col-span-3 text-[12px] text-slate-500">CCCD, SYLL, HĐLĐ, khám sức khỏe cập nhật trong hồ sơ <Link className="text-primary hover:underline" to={`/construction/staff?project=${cur.projectId}&tab=${cur.subcontractorId ? "thau_phu" : "tct"}&id=${cur.id}`}>Nhân sự thi công</Link>.</p>
            </div> : null}
            {cur.safetyTraining && <div className="rounded-lg border p-3 text-[13px]"><div className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-slate-600">Huấn luyện đầu vào</div><div>Ngày {fmtDate(cur.safetyTraining.date)} · Người huấn luyện: {cur.safetyTraining.trainer}</div><div className="text-slate-600">Nội dung: {cur.safetyTraining.content}</div></div>}
          </DialogBody>}
          <DialogFooter><Button onClick={() => setOpen(null)}>Đóng</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ======================= Tab 3: Máy thiết bị =======================
function EquipmentTab({ eqs }: { eqs: Equipment[] }) {
  const { db, run } = useDb();
  const { can } = useAuth();
  const [open, setOpen] = useState<string | null>(null);
  const cur = db.equipment.find((e) => e.id === open);
  const soon = (d?: string | null) => !!d && d >= DEMO_TODAY && diffDays(DEMO_TODAY, d) <= 30;
  const cols: Column<Equipment>[] = [
    { key: "e", header: "Máy thiết bị", sortValue: (e) => e.code, cell: (e) => <Link to={`/equipment/${e.id}`} className="hover:text-primary"><div className="whitespace-nowrap font-medium">{e.code} · {e.name}</div><div className="text-[11px] text-slate-500">{e.group} · {e.plate}</div></Link> },
    { key: "y", header: "YCNN về ATLĐ", sortValue: (e) => (isStrictEquipment(e) ? 0 : 1), filterValue: (e) => (isStrictEquipment(e) ? "Có" : "Không"), cell: (e) => (isStrictEquipment(e) ? <Badge tone="danger">Có</Badge> : <span className="text-slate-400">Không</span>) },
    { key: "o", header: "Người vận hành", cell: (e) => <div className="min-w-[150px]"><OperatorLink equipment={e} operatorId={e.operatorId} compact /></div> },
    { key: "k", header: "Hạn kiểm định", sortValue: (e) => e.inspectionDue ?? "", cell: (e) => (e.inspectionDue ? <span className={cn("whitespace-nowrap", e.inspectionDue < DEMO_TODAY ? "font-semibold text-rose-600" : soon(e.inspectionDue) && "font-semibold text-amber-600")}>{fmtDate(e.inspectionDue)}{soon(e.inspectionDue) && " · sắp hết"}</span> : <span className="text-slate-300">—</span>) },
    { key: "b", header: "Hạn bảo hiểm", sortValue: (e) => e.insuranceDue ?? "", cell: (e) => (e.insuranceDue ? <span className={cn("whitespace-nowrap", e.insuranceDue < DEMO_TODAY ? "font-semibold text-rose-600" : soon(e.insuranceDue) && "font-semibold text-amber-600")}>{fmtDate(e.insuranceDue)}</span> : <span className="text-rose-600">Chưa có</span>) },
    { key: "c", header: "Checklist", cell: (e) => { const c = equipmentChecklist(db, e).filter((x) => x.required); const ok = c.filter((x) => x.ok).length; return <div className="w-24"><div className="mb-0.5 text-[12px] font-medium">{ok}/{c.length}</div><Progress value={ok / c.length} tone={ok === c.length ? "success" : "warning"} /></div>; } },
    { key: "v", header: "Kết luận", sortValue: (e) => equipmentVerdict(db, e).tone, filterValue: (e) => equipmentVerdict(db, e).label, cell: (e) => { const v = equipmentVerdict(db, e); return <Badge tone={v.tone}>{v.label}</Badge>; } },
    { key: "a", header: "", cell: (e) => <Button size="xs" variant="outline" onClick={() => setOpen(e.id)}>Checklist</Button> },
  ];
  const v = cur ? equipmentVerdict(db, cur) : null;
  return (
    <>
      <Card><DataTable columns={cols} rows={eqs} rowKey={(e) => e.id} pageSize={15} searchText={(e) => `${e.code} ${e.name} ${e.group} ${e.plate}`} searchPlaceholder="Tìm máy thiết bị…" rowClassName={(e) => (equipmentVerdict(db, e).tone === "danger" ? "bg-rose-50/50" : undefined)} /></Card>
      <p className="mt-2 text-[12.5px] text-slate-500">Thiết bị có yêu cầu nghiêm ngặt về ATLĐ (cần trục, trạm trộn, nồi hơi, vận thăng…) không có kiểm định kỹ thuật an toàn còn hạn thì <b>không được đưa vào dự án</b>. Cảnh báo hạn kiểm định trước 30 ngày.</p>
      <Dialog open={!!cur} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>Checklist đưa máy vào dự án – {cur?.code}</DialogTitle><DialogDescription>{cur?.name} · {cur?.plate}{cur && isStrictEquipment(cur) && " · Thiết bị có yêu cầu nghiêm ngặt về ATLĐ"}</DialogDescription></DialogHeader>
          {cur && v && <DialogBody className="space-y-3">
            <div className={cn("flex items-center gap-2 rounded-lg p-3 font-semibold", v.tone === "danger" ? "bg-rose-50 text-rose-700" : v.tone === "success" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800")}>{v.tone === "success" ? <CheckCircle2 className="h-5 w-5" /> : <AlertOctagon className="h-5 w-5" />}{v.label}</div>
            <CheckList items={v.c} />
            {(can("equipment.edit") || can("plan.edit")) && !cur.entryCheckDate && <Button size="sm" variant="outline" onClick={() => { run(saveRow, "equipment", { ...cur, entryCheckDate: DEMO_TODAY }); toast.success("Đã ghi nhận kiểm tra an toàn trước khi đưa vào"); }}><ClipboardCheck /> Ghi nhận đã kiểm tra trước khi đưa vào</Button>}
            <p className="text-[12px] text-slate-500">Hạn kiểm định, bảo hiểm, giấy tờ cập nhật trong <Link className="text-primary hover:underline" to={`/equipment/${cur.id}`}>hồ sơ xe máy thiết bị</Link>.</p>
          </DialogBody>}
          <DialogFooter><Button onClick={() => setOpen(null)}>Đóng</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ======================= Tab 4: Kiểm tra hiện trường =======================
export const FIELD_ITEMS: [string, string][] = [["ptbvcn", "Sử dụng phương tiện bảo vệ cá nhân"], ["rao_chan", "Rào chắn, biển báo, đèn cảnh báo"], ["dien", "An toàn điện, tủ điện, dụng cụ điện cầm tay"], ["may", "Máy, thiết bị thi công (kiểm định, người vận hành)"], ["ho_dao", "Hố đào, mái taluy, chống sạt"], ["tren_cao", "Làm việc trên cao, cẩu lắp"], ["pccc", "Phòng cháy chữa cháy (bình chữa cháy, điểm hàn cắt)"], ["ve_sinh", "Vệ sinh công trường, môi trường"]];

/** Số lần liên tiếp gần nhất một hạng mục không đạt (tính trên các biên bản kiểm tra hằng ngày) */
function repeatIssues(list: SafetyInspection[]) {
  const daily = list.filter((x) => x.kind === "hang_ngay").sort((a, b) => b.date.localeCompare(a.date));
  return FIELD_ITEMS.map(([key, label]) => {
    let streak = 0;
    for (const x of daily) { const it = x.items.find((i) => i.key === key); if (it && !it.ok) streak++; else break; }
    const total = daily.filter((x) => x.items.some((i) => i.key === key && !i.ok)).length;
    return { key, label, streak, total };
  });
}

function FieldTab({ pid }: { pid: string }) {
  const { db, run } = useDb();
  const { user, can } = useAuth();
  const list = db.safetyInspections.filter((x) => x.projectId === pid).sort((a, b) => b.date.localeCompare(a.date));
  const rep = repeatIssues(list);
  const recent = list.filter((x) => x.kind === "hang_ngay").slice(0, 8).reverse();
  const [form, setForm] = useState<SafetyInspection | null>(null);
  const [view, setView] = useState<SafetyInspection | null>(null);
  const folders = db.docFolders.filter((f) => f.projectId === pid && /Đánh giá rủi ro|Giấy phép làm việc/.test(f.name));
  const newForm = (): SafetyInspection => ({ id: genId("si"), code: `BBKT-AT-${String(list.length + 1).padStart(3, "0")}`, projectId: pid, date: DEMO_TODAY, inspectorId: user!.id, area: "", kind: "hang_ngay", items: FIELD_ITEMS.map(([key, label]) => ({ key, label, ok: true, note: "" })), photos: [], note: "", createdAt: DEMO_TODAY });
  const cols: Column<SafetyInspection>[] = [
    { key: "c", header: "Biên bản", sortValue: (x) => x.date, cell: (x) => <div className="whitespace-nowrap"><div className="font-medium">{x.code}</div><div className="text-[11px] text-slate-500">{fmtDate(x.date)} · {x.kind === "hang_ngay" ? "Hằng ngày" : "Đột xuất / toàn diện"}</div></div> },
    { key: "a", header: "Khu vực", cell: (x) => x.area },
    { key: "i", header: "Người kiểm tra", cell: (x) => db.users.find((u) => u.id === x.inspectorId)?.name },
    { key: "r", header: "Kết quả", sortValue: (x) => x.items.filter((i) => !i.ok).length, cell: (x) => { const bad = x.items.filter((i) => !i.ok); return bad.length ? <div className="max-w-[360px]"><Badge tone="danger">{bad.length} hạng mục không đạt</Badge><div className="mt-0.5 text-[12px] text-slate-600">{bad.map((i) => i.label).join("; ")}</div></div> : <Badge tone="success">Đạt toàn bộ</Badge>; } },
    { key: "v", header: "", cell: (x) => <Button size="xs" variant="ghost" onClick={() => setView(x)}>Xem</Button> },
  ];
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><div><CardTitle>Theo dõi lỗi lặp lại</CardTitle><p className="mt-0.5 text-[12.5px] text-slate-500">{recent.length} lần kiểm tra hằng ngày gần nhất · lỗi lần 2 tô vàng, <b className="text-rose-600">lần 3 liên tiếp → đề xuất lập biên bản dừng thi công</b></p></div></CardHeader>
        <div className="overflow-x-auto px-5 pb-4">
          <table className="w-full min-w-[720px] text-[13px]">
            <thead><tr className="text-left text-[11.5px] uppercase text-slate-500"><th className="py-1.5 pr-3 font-semibold">Hạng mục kiểm tra</th>{recent.map((x) => <th key={x.id} className="px-1 text-center font-semibold">{x.date.slice(8)}/{x.date.slice(5, 7)}</th>)}<th className="pl-3 font-semibold">Tình trạng</th></tr></thead>
            <tbody>
              {rep.map((r) => (
                <tr key={r.key} className="border-t">
                  <td className="py-1.5 pr-3">{r.label}</td>
                  {recent.map((x) => { const it = x.items.find((i) => i.key === r.key); return <td key={x.id} className="px-1 text-center">{it?.ok ? <span className="text-emerald-500">●</span> : <Tip content={it?.note || "Không đạt"}><span className="font-bold text-rose-600">✗</span></Tip>}</td>; })}
                  <td className="pl-3">{r.streak >= 3 ? <Badge tone="danger">Lần {r.streak} liên tiếp – lập BB dừng thi công</Badge> : r.streak === 2 ? <Badge tone="warning">Lặp lại lần 2</Badge> : r.streak === 1 ? <Badge tone="outline">Mới phát hiện</Badge> : <span className="text-[12px] text-emerald-700">Đạt</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card>
        <DataTable columns={cols} rows={list} rowKey={(x) => x.id} pageSize={10} searchText={(x) => `${x.code} ${x.area}`} searchPlaceholder="Tìm biên bản, khu vực…"
          toolbarRight={(can("progress.update") || can("admin")) && <Button onClick={() => setForm(newForm())}><Plus /> Lập biên bản kiểm tra</Button>} />
      </Card>
      <Card>
        <CardHeader><CardTitle>Đánh giá rủi ro & giấy phép làm việc</CardTitle></CardHeader>
        <div className="grid gap-3 px-5 pb-4 sm:grid-cols-2">
          {folders.map((f) => { const docs = db.documents.filter((d) => d.folderId === f.id); return (
            <Link key={f.id} to={`/construction/documents?project=${pid}&folder=${f.id}`} className="rounded-lg border p-3 hover:border-primary/50 hover:bg-slate-50">
              <div className="font-medium text-slate-800">{f.name} <span className="text-[12px] font-normal text-slate-500">({docs.length} tài liệu)</span></div>
              <ul className="mt-1 space-y-0.5 text-[12.5px] text-slate-600">{docs.slice(0, 3).map((d) => <li key={d.id} className="truncate">• {d.name}</li>)}</ul>
            </Link>
          ); })}
          {folders.length === 0 && <p className="text-[13px] text-slate-500">Chưa có thư mục Đánh giá rủi ro / Giấy phép làm việc trong Hồ sơ thi công của dự án.</p>}
        </div>
      </Card>
      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Biên bản kiểm tra an toàn hiện trường</DialogTitle><DialogDescription>{form?.code}</DialogDescription></DialogHeader>
          {form && <DialogBody className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <FormField label="Ngày kiểm tra"><Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></FormField>
              <FormField label="Khu vực" required><Input value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} placeholder="VD: CHC zone R2" /></FormField>
              <FormField label="Loại kiểm tra"><Select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as SafetyInspection["kind"] })} options={[{ value: "hang_ngay", label: "Hằng ngày" }, { value: "dot_xuat", label: "Đột xuất / toàn diện" }]} /></FormField>
            </div>
            <div className="divide-y rounded-lg border">
              {form.items.map((it, i) => (
                <div key={it.key} className="px-3 py-2">
                  <div className="flex items-center gap-2 text-[13px]">
                    <span className="flex-1">{it.label}</span>
                    {(() => { const r = rep.find((x) => x.key === it.key); return !it.ok && r && r.streak >= 2 ? <Badge tone="danger">Lỗi lần {r.streak + 1} liên tiếp</Badge> : null; })()}
                    <div className="flex overflow-hidden rounded-md border text-[12px]">
                      <button type="button" className={cn("px-2.5 py-1", it.ok ? "bg-emerald-600 text-white" : "hover:bg-slate-50")} onClick={() => setForm({ ...form, items: form.items.map((x, k) => (k === i ? { ...x, ok: true, note: "" } : x)) })}>Đạt</button>
                      <button type="button" className={cn("border-l px-2.5 py-1", !it.ok ? "bg-rose-600 text-white" : "hover:bg-slate-50")} onClick={() => setForm({ ...form, items: form.items.map((x, k) => (k === i ? { ...x, ok: false } : x)) })}>Không đạt</button>
                    </div>
                  </div>
                  {!it.ok && <Input className="mt-1.5" placeholder="Mô tả lỗi, yêu cầu khắc phục…" value={it.note} onChange={(e) => setForm({ ...form, items: form.items.map((x, k) => (k === i ? { ...x, note: e.target.value } : x)) })} />}
                </div>
              ))}
            </div>
            <FormField label="Ghi chú"><Textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></FormField>
            <FileUploader value={form.photos} onChange={(v) => setForm({ ...form, photos: v })} accept="image/*" label="Ảnh hiện trường" hint="Chụp bằng điện thoại hoặc chọn ảnh" />
          </DialogBody>}
          <DialogFooter><Button variant="outline" onClick={() => setForm(null)}>Hủy</Button><Button onClick={() => {
            if (!form!.area.trim()) return toast.error("Nhập khu vực kiểm tra");
            run(saveRow, "safetyInspections", form!);
            const stop = form!.items.filter((it) => !it.ok && (rep.find((r) => r.key === it.key)?.streak ?? 0) >= 2);
            if (stop.length) toast.error(`Lỗi lặp lại từ lần 3 trở lên: ${stop.map((x) => `${x.label} (lần ${(rep.find((r) => r.key === x.key)?.streak ?? 0) + 1})`).join("; ")}`, { description: "Đề xuất lập biên bản dừng thi công hạng mục liên quan" });
            else toast.success("Đã lưu biên bản kiểm tra");
            setForm(null);
          }}>Lưu biên bản</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!view} onOpenChange={(o) => !o && setView(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>{view?.code}</DialogTitle><DialogDescription>{view && `${fmtDate(view.date)} · ${view.area} · ${db.users.find((u) => u.id === view.inspectorId)?.name}`}</DialogDescription></DialogHeader>
          {view && <DialogBody className="space-y-3">
            <CheckList items={view.items.map((i) => ({ key: i.key, label: i.label, ok: i.ok, note: i.note || undefined, required: true }))} />
            {view.note && <p className="text-[13px] text-slate-600">{view.note}</p>}
            {view.photos.length > 0 && <AttachmentList files={view.photos} />}
          </DialogBody>}
          <DialogFooter><Button onClick={() => setView(null)}>Đóng</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export const safetyDueSoon = (d?: string | null) => !!d && d >= DEMO_TODAY && d <= addDays(DEMO_TODAY, 30);
