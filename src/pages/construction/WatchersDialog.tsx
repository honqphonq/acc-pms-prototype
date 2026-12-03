import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { UserCell } from "@/components/common/UserAvatar";
import { useDb } from "@/hooks/useDb";
import { useAuth } from "@/hooks/useAuth";
import { setTaskWatchers } from "@/services/actions";
import type { PlanTask } from "@/types";

/** Chọn người theo dõi công việc */
export function WatchersDialog({ open, onOpenChange, task }: { open: boolean; onOpenChange: (o: boolean) => void; task: PlanTask }) {
  const { db, run } = useDb();
  const { user } = useAuth();
  const [sel, setSel] = useState<string[]>([]);
  const [q, setQ] = useState("");
  useEffect(() => { if (open) { setSel(task.watcherIds ?? []); setQ(""); } }, [open, task.watcherIds]);
  const users = db.users.filter((u) => u.id !== task.assigneeId && (!q || `${u.name} ${u.title}`.toLowerCase().includes(q.toLowerCase())));
  const toggle = (id: string) => setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Người theo dõi · {task.code} {task.name}</DialogTitle></DialogHeader>
        <DialogBody className="space-y-3">
          <div className="relative"><Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><Input className="pl-8" placeholder="Tìm người…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div className="max-h-80 space-y-0.5 overflow-y-auto">
            {users.map((u) => (
              <label key={u.id} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-slate-50">
                <input type="checkbox" checked={sel.includes(u.id)} onChange={() => toggle(u.id)} className="h-4 w-4 accent-[hsl(var(--primary))]" />
                <UserCell userId={u.id} sub={u.title} />
              </label>
            ))}
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Hủy</Button>
          <Button onClick={() => { run(setTaskWatchers, task.id, sel, user!.id); toast.success(`Đã lưu ${sel.length} người theo dõi`); onOpenChange(false); }}>Lưu</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
