import type { RefObject } from "react";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { Student } from "../api-client";

type ConfirmType = "delete" | "reset" | null;

interface ConfirmState {
    open: boolean;
    type: ConfirmType;
    student: Student | null;
}

interface StudentConfirmDialogProps {
    state: ConfirmState;
    onOpenChange: (open: boolean) => void;
    onCancel: () => void;
    onConfirm: () => void;
    /** Hard deletes cascade; show the numbers the teacher is about to destroy. */
    impactSummary?: string | null;
    impactPending?: boolean;
    actionPending?: boolean;
    fallbackFocusRef?: RefObject<HTMLElement | null>;
}

export function StudentConfirmDialog(props: StudentConfirmDialogProps) {
    const { state, onOpenChange, onCancel, onConfirm, impactSummary, impactPending, actionPending, fallbackFocusRef } = props;
    const targetLabel = state.student ? `学生「${state.student.name}（${state.student.studentId}）」` : "该学生";
    const dialogTitle = state.type === "delete"
        ? (state.student ? `永久删除 ${state.student.name}（${state.student.studentId}）？` : "确认永久删除学生")
        : state.type === "reset"
            ? (state.student ? `重置 ${state.student.name}（${state.student.studentId}）的密码？` : "确认重置密码")
            : "确认操作";

    return (
        <AlertDialog open={state.open} onOpenChange={onOpenChange} fallbackFocusRef={fallbackFocusRef}>
            <AlertDialogContent className="border-border bg-card text-foreground">
                <AlertDialogHeader>
                    <AlertDialogTitle className="font-medium text-foreground">{dialogTitle}</AlertDialogTitle>
                    <AlertDialogDescription className="text-muted-foreground">
                        {state.type === "delete" && `将永久删除${targetLabel}的账号、全部实验进度、提交、成绩和抽样记录。此操作不可恢复；之后再次导入同一学号会创建全新账号。`}
                        {state.type === "delete" && impactPending && (
                            <span className="mt-2 block">正在统计将被删除的实验与成绩…</span>
                        )}
                        {state.type === "delete" && !impactPending && impactSummary && (
                            <span data-testid="teacher-student-delete-impact" className="mt-2 block font-medium text-destructive">
                                {impactSummary}
                            </span>
                        )}
                        {state.type === "reset" && `确认将${targetLabel}的登录密码重置为学号吗？重置后该学生当前所有已登录会话将立即失效。`}
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel onClick={onCancel} disabled={actionPending}>
                        取消
                    </AlertDialogCancel>
                    <AlertDialogAction
                        data-testid="teacher-student-confirm-submit"
                        disabled={actionPending || impactPending}
                        onClick={(event) => { event.preventDefault(); onConfirm(); }}
                        variant={state.type === "delete" ? "destructive" : "default"}
                    >
                        {state.type === "delete" ? "永久删除" : "确认"}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
