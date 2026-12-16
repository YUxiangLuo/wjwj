import * as React from "react";
import { DayPicker } from "react-day-picker";
import { format } from "date-fns";
import { zhCN } from "react-day-picker/locale/zh-CN";
import { CalendarIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
    formatPickerDateTimeValue,
    getCurrentPickerDateTimeValue,
    parsePickerValue,
    toPickerCalendarDate,
} from "@/lib/datetime";
import { cn } from "@/lib/utils";

import "react-day-picker/style.css";

export { parseLocalDateTime } from "@/lib/datetime";

/** Composite China Standard Time picker used by task scheduling workflows. */
export interface DatetimePicker24Props {
    value: string;
    onChange: (value: string) => void;
    id?: string;
    "data-testid"?: string;
    disabled?: boolean;
    /** 未选择时按钮上的占位文案 */
    placeholder?: string;
    className?: string;
    /** 是否显示「清除」按钮（延长截止时间等场景可不展示） */
    allowClear?: boolean;
}

export function DatetimePicker24({
    value,
    onChange,
    id,
    "data-testid": dataTestId,
    disabled,
    placeholder = "选择日期与时间（24 小时制）",
    className,
    allowClear = true,
}: DatetimePicker24Props) {
    const [open, setOpen] = React.useState(false);
    const popoverRef = React.useRef<HTMLDivElement | null>(null);
    const generatedId = React.useId();
    const fieldPrefix = id ?? generatedId;
    const hourId = `${fieldPrefix}-hour`;
    const hourLabelId = `${fieldPrefix}-hour-label`;
    const minuteId = `${fieldPrefix}-minute`;
    const minuteLabelId = `${fieldPrefix}-minute-label`;
    const parsed = React.useMemo(() => parsePickerValue(value), [value]);
    const current = getCurrentPickerDateTimeValue();
    const hour = parsed?.hour ?? 12;
    const minute = parsed?.minute ?? 0;
    const calendarDate = parsed ? toPickerCalendarDate(parsed) : undefined;
    const calendarToday = current ? toPickerCalendarDate(current) : new Date();

    const dayPickerStyle = React.useMemo(
        () =>
            ({
                "--rdp-accent-color": "var(--primary)",
                "--rdp-accent-background-color": "var(--primary-muted)",
                "--rdp-today-color": "var(--primary)",
                "--rdp-selected-border": "2px solid var(--primary)",
                "--rdp-day-height": "40px",
                "--rdp-day-width": "40px",
                "--rdp-day_button-height": "38px",
                "--rdp-day_button-width": "38px",
                "--rdp-day_button-border-radius": "var(--shape-circle)",
                "--rdp-nav-height": "2.5rem",
                "--rdp-nav_button-height": "2.25rem",
                "--rdp-nav_button-width": "2.25rem",
            }) as React.CSSProperties,
        [],
    );

    React.useEffect(() => {
        if (!open || disabled) return;
        const focusDayButton = () => {
            const container = popoverRef.current;
            if (!container) return;
            const target =
                container.querySelector<HTMLElement>(".rdp-selected .rdp-day_button:not(:disabled)")
                ?? container.querySelector<HTMLElement>(".rdp-today .rdp-day_button:not(:disabled)")
                ?? container.querySelector<HTMLElement>(".rdp-day_button:not(:disabled)")
                ?? container.querySelector<HTMLElement>("button:not(:disabled)");
            target?.focus({ preventScroll: true });
        };
        if (typeof requestAnimationFrame === "function") {
            const frame = requestAnimationFrame(focusDayButton);
            return () => cancelAnimationFrame(frame);
        }
        focusDayButton();
    }, [open, disabled]);

    const handleHourChange = (h: number) => {
        const base = parsed ?? current;
        if (!base) return;
        onChange(formatPickerDateTimeValue({ ...base, hour: h, minute }));
    };

    const handleMinuteChange = (m: number) => {
        const base = parsed ?? current;
        if (!base) return;
        onChange(formatPickerDateTimeValue({ ...base, hour, minute: m }));
    };

    const handleDateSelect = (d: Date | undefined) => {
        if (!d) {
            if (allowClear) onChange("");
            return;
        }
        onChange(formatPickerDateTimeValue({
            year: d.getFullYear(),
            month: d.getMonth() + 1,
            day: d.getDate(),
            hour,
            minute,
        }));
    };

    const label = calendarDate
        ? `${format(calendarDate, "yyyy年M月d日", { locale: zhCN })} ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`
        : placeholder;

    return (
        <Popover open={disabled ? false : open} onOpenChange={(nextOpen) => { if (!disabled) setOpen(nextOpen); }}>
            <PopoverTrigger
                id={id}
                disabled={disabled}
                data-testid={dataTestId}
                className={cn(
                    "flex h-10 w-full items-center justify-start gap-2 rounded-control border border-input bg-card px-3 py-2 text-left text-label font-normal text-foreground outline-none hover:border-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:border-border disabled:bg-muted disabled:text-muted-foreground",
                    !parsed && "text-muted-foreground",
                    className,
                )}
            >
                <CalendarIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{label}</span>
            </PopoverTrigger>
            <PopoverContent
                ref={popoverRef}
                aria-label="日期与时间选择器"
                className="w-auto p-0"
                align="start"
                collisionPadding={16}
            >
                <div className="flex flex-row items-start gap-3 p-3">
                    <div className="rounded-control p-1">
                        <DayPicker
                            mode="single"
                            locale={zhCN}
                            style={dayPickerStyle}
                            className="rounded-control text-foreground"
                            classNames={{
                                month_caption: "rdp-month_caption items-center !text-body font-medium text-foreground",
                                button_previous: "rdp-button_previous rounded-circle text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                button_next: "rdp-button_next rounded-circle text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                chevron: "rdp-chevron fill-primary",
                                weekday: "rdp-weekday !text-meta font-medium text-muted-foreground !opacity-100",
                                day_button: "rdp-day_button !text-label font-normal text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                today: "rdp-today font-medium text-primary [&:not(.rdp-selected)_.rdp-day_button]:bg-primary-muted",
                                selected: "rdp-selected !text-label font-medium [&_.rdp-day_button]:border-primary [&_.rdp-day_button]:bg-primary [&_.rdp-day_button]:text-primary-foreground [&_.rdp-day_button]:hover:bg-primary-hover",
                            }}
                            selected={calendarDate}
                            onSelect={handleDateSelect}
                            defaultMonth={calendarDate ?? calendarToday}
                            today={calendarToday}
                        />
                    </div>
                    <div className="flex min-w-[200px] flex-col gap-3 border-l border-t-0 border-border pl-3 pt-0">
                        <div className="space-y-1.5">
                            <Label id={hourLabelId} htmlFor={hourId} className="text-meta text-muted-foreground">时（24 小时）</Label>
                            <Select value={String(hour)} onValueChange={(next) => handleHourChange(Number(next))}>
                                <SelectTrigger
                                    id={hourId}
                                    aria-labelledby={hourLabelId}
                                    className="w-full tabular-nums"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="max-h-60">
                                    {Array.from({ length: 24 }, (_, h) => (
                                        <SelectItem key={h} value={String(h)} className="tabular-nums">
                                            {String(h).padStart(2, "0")}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <Label id={minuteLabelId} htmlFor={minuteId} className="text-meta text-muted-foreground">分</Label>
                            <Select value={String(minute)} onValueChange={(next) => handleMinuteChange(Number(next))}>
                                <SelectTrigger
                                    id={minuteId}
                                    aria-labelledby={minuteLabelId}
                                    className="w-full tabular-nums"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="max-h-60">
                                    {Array.from({ length: 60 }, (_, m) => (
                                        <SelectItem key={m} value={String(m)} className="tabular-nums">
                                            {String(m).padStart(2, "0")}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-2">
                    {allowClear ? (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => onChange("")}
                        >
                            清除
                        </Button>
                    ) : <span />}
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-testid={dataTestId ? `${dataTestId}-confirm` : undefined}
                        onClick={() => setOpen(false)}
                    >
                        确定
                    </Button>
                </div>
            </PopoverContent>
        </Popover>
    );
}
