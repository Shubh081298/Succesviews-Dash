/**
 * designMeta.js — derived Design-project metadata (shared by Admin + Designer).
 * Hold state and completion date are derived from the append-only design_activity
 * log, so no database change is needed and every screen stays in sync.
 *   activity.type === "hold"   → project put On Hold by admin
 *   activity.type === "resume" → hold lifted
 *   activity.type === "status" with meta "Completed"/"Approved" → completion event
 */
const byTime = (a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || ""));

export function isOnHold(activity, projectId) {
  let held = false;
  (activity || []).filter((a) => a.projectId === projectId && (a.type === "hold" || a.type === "resume"))
    .slice().sort(byTime).forEach((a) => { held = a.type === "hold"; });
  return held;
}

export function holdInfo(activity, projectId) {
  const evs = (activity || []).filter((a) => a.projectId === projectId && (a.type === "hold" || a.type === "resume")).slice().sort(byTime);
  const last = evs[evs.length - 1];
  return last && last.type === "hold" ? last : null;
}

export function completedAt(project, activity) {
  const evs = (activity || []).filter((a) => a.projectId === project.id && a.type === "status" && /^(Completed|Approved)$/.test(a.meta || "")).slice().sort(byTime);
  const last = evs[evs.length - 1];
  return (last && last.createdAt) || project.updatedAt || project.createdAt || "";
}

export const isCompleted = (p) => /^(Completed|Approved)$/.test(p.status || "");

/** Sort helper: active/on-hold first (caller's order), Completed at the bottom by completion date (newest first). */
export function sortWithCompletedLast(list, activity, baseCompare) {
  const active = list.filter((p) => !isCompleted(p)).sort(baseCompare);
  const done = list.filter(isCompleted).sort((a, b) => String(completedAt(b, activity)).localeCompare(String(completedAt(a, activity))));
  return [...active, ...done];
}
