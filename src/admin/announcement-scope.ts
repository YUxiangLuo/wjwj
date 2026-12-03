import type { StatusBadgeIntent } from "@/components/StatusBadge";
import type { Announcement } from "./api-client";

export const ANNOUNCEMENT_SCOPE_LABELS: Record<Announcement["targetScope"], string> = {
    all: "全部用户",
    teacher: "仅教师",
    student: "仅学生",
};

export const ANNOUNCEMENT_SCOPE_INTENT: Record<Announcement["targetScope"], StatusBadgeIntent> = {
    all: "primary",
    teacher: "tertiary",
    student: "info",
};
