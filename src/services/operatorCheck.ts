import type { Equipment, Operator, OperatorLicense } from "@/types";
import { DEMO_TODAY, addDays, diffDays } from "@/utils/date";

/** Chứng chỉ vận hành cần có theo nhóm XMTB (từ khóa so với nội dung chứng chỉ) */
const CERT_BY_GROUP: [RegExp, string[], string][] = [
  [/rải/i, ["máy rải"], "Chứng chỉ vận hành máy rải"],
  [/xúc/i, ["máy xúc"], "Chứng chỉ vận hành máy xúc"],
  [/ủi|san/i, ["máy ủi", "máy san"], "Chứng chỉ vận hành máy ủi / máy san"],
  [/lu/i, ["máy lu"], "Chứng chỉ vận hành máy lu"],
  [/cần trục/i, ["cần trục"], "Chứng chỉ vận hành cần trục"],
  [/trạm trộn/i, ["trạm trộn"], "Chứng chỉ vận hành trạm trộn"],
];

const valid = (l: OperatorLicense) => !l.expiry || l.expiry >= DEMO_TODAY;

export interface Eligibility {
  ok: boolean;
  required: string;
  checks: { label: string; ok: boolean; note?: string }[];
}

/** Người vận hành có đủ điều kiện vận hành XMTB: đúng giấy phép/chứng chỉ còn hạn, khám sức khỏe còn hạn, có thẻ ATLĐ */
export function operatorEligibility(e: Pick<Equipment, "kind" | "group">, o: Operator): Eligibility {
  const lic = o.licenses ?? [];
  const checks: Eligibility["checks"] = [];
  let required = "Không yêu cầu chứng chỉ riêng";
  if (e.kind !== "may_thiet_bi") {
    required = "GPLX hạng C trở lên";
    const g = lic.filter((l) => l.kind === "gplx" && /^(C|D|E|FC|FD|FE)/i.test(l.name));
    const v = g.find(valid);
    checks.push({ label: required, ok: !!v, note: v ? `GPLX ${v.name}${v.expiry ? ` · HH ${v.expiry.split("-").reverse().join("/")}` : ""}` : g.length ? "GPLX đã hết hạn" : "Chưa có GPLX phù hợp" });
  } else {
    const m = CERT_BY_GROUP.find(([re]) => re.test(e.group));
    if (m) {
      required = m[2];
      const c = lic.filter((l) => l.kind === "chung_chi" && m[1].some((k) => l.name.toLowerCase().includes(k)));
      const v = c.find(valid);
      checks.push({ label: required, ok: !!v, note: v ? `${v.name}${v.expiry ? ` · HH ${v.expiry.split("-").reverse().join("/")}` : ""}` : c.length ? "Chứng chỉ đã hết hạn" : "Chưa có chứng chỉ" });
    }
  }
  const due = o.healthCheck ? addDays(o.healthCheck, 365) : null;
  checks.push({ label: "Khám sức khỏe còn hạn", ok: !!due && diffDays(DEMO_TODAY, due) >= 0, note: due ? `Hạn khám lại ${due.split("-").reverse().join("/")}` : "Chưa khám" });
  checks.push({ label: "Thẻ an toàn lao động", ok: !!o.safetyCard, note: o.safetyCard ? "Có" : "Chưa có" });
  return { ok: checks.every((c) => c.ok), required, checks };
}
