import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import type {
  AttendanceDay,
  DayType,
  PayrollSummary,
  SalaryAndLoanConfig,
} from '../types/payroll';
import {
  getCalendarDayInfo,
  getCurrentCalendarPeriodMeta,
  getDaysInSalaryMonth,
} from '../utils/calendarUtils';
import { formatCurrency, formatHours } from '../utils/salaryMath';

interface AttendanceTabProps {
  salaryConfig: SalaryAndLoanConfig;
  attendance: AttendanceDay[];
  summary: PayrollSummary;
  savedPeriodIds?: string[];
  onUpdateDay: (dayNumber: number, patch: Partial<AttendanceDay>) => void;
  onReplaceAttendance: (next: AttendanceDay[]) => void;
  onSwitchPeriod: (
    targetMonth: string,
    targetHalf: 'first' | 'second',
    preserveExistingAttendance?: boolean
  ) => {
    carriedLoan: number;
    movedForward: boolean;
    periodId: string;
    restoredFromSaved?: boolean;
  } | null;
  onStartNextCycle: () => void;
  onSaveTimesheet: () => boolean;
  onGoToSlip: () => void;
  onNotify?: (message: string) => void;
}

const DAY_TYPES: { value: DayType; label: string }[] = [
  { value: 'working', label: 'Work' },
  { value: 'sunday', label: 'Sun' },
  { value: 'holiday', label: 'Hol' },
  { value: 'leave', label: 'Sick Leave' },
  { value: 'absent', label: 'Absent' },
];

export const AttendanceTab: React.FC<AttendanceTabProps> = ({
  salaryConfig,
  attendance,
  summary,
  onUpdateDay,
  onReplaceAttendance,
  onSwitchPeriod,
  onStartNextCycle,
  onSaveTimesheet,
  onGoToSlip,
  onNotify,
}) => {
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [selectedPulseDay, setSelectedPulseDay] = useState<number | null>(null);
  const [rowFilter, setRowFilter] = useState<'all' | 'ot' | 'off'>('all');
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const todayMeta = getCurrentCalendarPeriodMeta();
  const salaryMonth = salaryConfig.salaryMonth || todayMeta.salaryMonth;
  const daysInMonth = getDaysInSalaryMonth(salaryMonth);
  const isSecondHalf =
    Number(
      attendance[0]?.dateLabel ||
        (salaryConfig.periodId?.startsWith('16') ? '16' : '01')
    ) >= 16;
  const isDailyWages = salaryConfig.employmentType === 'daily_wages';
  const isViewingTodayPeriod = salaryConfig.periodId === todayMeta.periodId;

  const scrollToDayRow = (dayNumber: number) => {
    setSelectedPulseDay(dayNumber);
    setRowFilter('all');
    requestAnimationFrame(() => {
      const el = document.getElementById(`day-row-${dayNumber}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  };

  const handleSave = () => {
    onSaveTimesheet();
    const leavePart =
      summary.totalLeaveHours > 0
        ? `, ${formatHours(summary.totalLeaveHours)}h Sick Leave`
        : '';
    const msg = `Saved! (${formatHours(summary.totalRegularHours)}h W.Hrs${leavePart}, ${formatHours(
      summary.totalOtHours
    )}h OT)`;
    setSaveFeedback(msg);
    onNotify?.(msg);
    setTimeout(() => setSaveFeedback(null), 4000);
  };

  const notifyPeriodSwitchResult = (
    res: {
      carriedLoan: number;
      movedForward: boolean;
      periodId: string;
      restoredFromSaved?: boolean;
    } | null
  ) => {
    if (!res) return;
    if (res.restoredFromSaved) {
      onNotify?.(
        `Restored saved entries & salary slip for period ${res.periodId}.`
      );
    } else if (res.movedForward) {
      onNotify?.(
        `Period ${res.periodId}: Previous Remaining Loan PKR ${formatCurrency(
          res.carriedLoan
        )} carried to Total Loan.`
      );
    }
  };

  const handleMonthChange = (newMonth: string) => {
    if (!newMonth || !newMonth.includes('-')) return;
    const half: 'first' | 'second' = isSecondHalf ? 'second' : 'first';
    const res = onSwitchPeriod(newMonth, half, false);
    notifyPeriodSwitchResult(res);
  };

  const switchDateRange = (half: 'first' | 'second') => {
    const res = onSwitchPeriod(salaryMonth, half, false);
    notifyPeriodSwitchResult(res);
  };

  const handleJumpToTodayPeriod = () => {
    const res = onSwitchPeriod(todayMeta.salaryMonth, todayMeta.half, false);
    notifyPeriodSwitchResult(res);
    if (!res?.restoredFromSaved && !res?.movedForward) {
      onNotify?.(`Switched to today's period (${todayMeta.periodId}).`);
    }
  };

  const resetAllTimes = () => {
    onReplaceAttendance(
      attendance.map((d) => {
        const info = getCalendarDayInfo(salaryMonth, d.dateLabel);
        return {
          ...d,
          dayType: info.isSunday ? 'sunday' : 'working',
          inTime: '',
          outTime: '',
        };
      })
    );
    setShowClearConfirm(false);
    onNotify?.('Cleared all time entries for this period.');
  };

  const applyOtPreset = (day: AttendanceDay, extraHoursAfter17: number) => {
    const outHour = 17 + extraHoursAfter17;
    const formatted = `${String(Math.min(23, outHour)).padStart(2, '0')}:00`;
    onUpdateDay(day.dayNumber, {
      dayType:
        day.dayType === 'sunday' || day.dayType === 'holiday'
          ? day.dayType
          : 'working',
      inTime: day.inTime || '08:00',
      outTime: formatted,
    });
  };


  const inspectedDay =
    attendance.find((d) => d.dayNumber === selectedPulseDay) ?? attendance[0];
  const inspectedCalc = inspectedDay
    ? summary.dayCalculations.find((c) => c.dayNumber === inspectedDay.dayNumber)
    : undefined;
  const inspectedCal = inspectedDay
    ? getCalendarDayInfo(salaryMonth, inspectedDay.dateLabel)
    : null;

  const filteredAttendance = attendance.filter((day) => {
    if (rowFilter === 'all') return true;
    const calc = summary.dayCalculations.find((c) => c.dayNumber === day.dayNumber);
    if (rowFilter === 'ot') return (calc?.otHours ?? 0) > 0;
    return day.dayType !== 'working';
  });

  return (
    <div className="space-y-2.5 sm:space-y-3.5">
      {/* Calendar & Quick Actions Toolbar (Slim Compact Bar) */}
      <section className="rounded-xl border border-slate-200/90 bg-white px-2.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          {/* Month + Half-Month Switch */}
          <div className="flex items-center gap-1.5 min-w-0">
            <input
              id="entry-month-picker"
              aria-label="Month"
              type="month"
              value={salaryMonth}
              onChange={(e) => handleMonthChange(e.target.value)}
              className="h-8 w-[124px] sm:w-[152px] rounded-lg border border-slate-200 bg-slate-50/80 px-2 font-mono text-[11px] font-semibold text-slate-800 focus:border-teal-700 focus:bg-white focus:outline-none"
            />

            <div className="inline-flex h-8 shrink-0 items-center rounded-lg bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => switchDateRange('first')}
                className={`h-7 rounded-md px-2 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  !isSecondHalf
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                01–15
              </button>
              <button
                type="button"
                onClick={() => switchDateRange('second')}
                className={`h-7 rounded-md px-2 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  isSecondHalf
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                16–{daysInMonth}
              </button>
            </div>

            {!isViewingTodayPeriod && (
              <button
                type="button"
                onClick={handleJumpToTodayPeriod}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 transition-colors whitespace-nowrap"
                title={`Jump back to current calendar period (${todayMeta.periodId})`}
              >
                <Calendar className="h-3 w-3 text-emerald-700" />
                <span>Today</span>
              </button>
            )}
          </div>

          {/* Slim Action Controls */}
          <div className="flex items-center gap-1.5 ml-auto shrink-0">
            <button
              type="button"
              onClick={onStartNextCycle}
              className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-teal-200 bg-teal-50/80 px-2.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100 transition-colors whitespace-nowrap"
              title="Start next 15-day cycle and carry Remaining Loan into Total Loan"
            >
              <span>Next Cycle</span>
              <ArrowRight className="h-3 w-3 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => setShowClearConfirm(true)}
              className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-600 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 transition-colors whitespace-nowrap"
              title="Clear all time entries for this period"
            >
              <RotateCcw className="h-3 w-3 shrink-0 text-slate-500" />
              <span>Clear</span>
            </button>
          </div>
        </div>
      </section>

      {saveFeedback && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-900">
          {saveFeedback}
        </div>
      )}

      {/* Interactive 15-Day Attendance Pulse Chart & Row Filter (Compact) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-2.5 sm:p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
              15-Day Attendance Pulse
            </h2>
            {inspectedDay && inspectedCal ? (
              <p className="font-mono text-[10px] sm:text-[11px] text-slate-500 tabular-nums truncate">
                {inspectedCal.shortDate} ({inspectedCal.weekdayShort})
                {inspectedDay.dayType === 'holiday' ? (
                  <>
                    {' · '}
                    <strong className="text-violet-700">Holiday</strong>
                  </>
                ) : null}
                {' · '}
                <strong className="text-teal-700">W {formatHours(inspectedCalc?.regularHours ?? 0)}h</strong> ·{' '}
                <strong className="text-sky-700">L {formatHours(inspectedCalc?.leaveHours ?? 0)}h</strong> ·{' '}
                <strong className="text-amber-700">OT {formatHours(inspectedCalc?.otHours ?? 0)}h</strong>
              </p>
            ) : null}
          </div>

          <div className="inline-flex shrink-0 items-center rounded-lg bg-slate-100 p-0.5">
            {(
              [
                { id: 'all', label: `All (${attendance.length})` },
                { id: 'ot', label: 'OT' },
                { id: 'off', label: 'Off' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRowFilter(tab.id)}
                className={`min-h-[28px] rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  rowFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Interactive High-HD Stacked Bar Chart */}
        {(() => {
          const maxScaleHours = Math.max(
            12,
            ...attendance.map((d) => {
              const c = summary.dayCalculations.find((x) => x.dayNumber === d.dayNumber);
              return (c?.regularHours ?? 0) + (c?.leaveHours ?? 0) + (c?.otHours ?? 0);
            })
          );
          const chartHeight = 68;
          const baseline8Y = chartHeight - (8 / maxScaleHours) * chartHeight;
          const baseline4Y = chartHeight - (4 / maxScaleHours) * chartHeight;

          return (
            <div className="mt-2.5">
              <div className="relative rounded-xl border border-slate-100 bg-slate-50/70 px-1.5 pt-2 pb-1.5">
                {/* 4h & 8h Crisp Shift Reference Lines */}
                <div
                  style={{ top: `${baseline4Y + 8}px` }}
                  className="pointer-events-none absolute inset-x-1.5 flex items-center"
                >
                  <div className="w-full border-t border-dotted border-slate-200" />
                </div>
                <div
                  style={{ top: `${baseline8Y + 8}px` }}
                  className="pointer-events-none absolute inset-x-1.5 flex items-center"
                >
                  <div className="w-full border-t border-dashed border-slate-300" />
                  <span className="ml-1 rounded bg-white/90 px-1 font-mono text-[9px] font-bold text-slate-500 shadow-xs">
                    8h
                  </span>
                </div>

                <div
                  className="relative grid gap-1 sm:gap-1.5 items-end"
                  style={{
                    gridTemplateColumns: `repeat(${attendance.length}, minmax(0, 1fr))`,
                    height: `${chartHeight + 18}px`,
                  }}
                >
                  {attendance.map((day) => {
                    const calc = summary.dayCalculations.find(
                      (c) => c.dayNumber === day.dayNumber
                    );
                    const wHrs = calc?.regularHours ?? 0;
                    const lHrs = calc?.leaveHours ?? 0;
                    const otHrs = calc?.otHours ?? 0;
                    const wH = (wHrs / maxScaleHours) * chartHeight;
                    const lH = (lHrs / maxScaleHours) * chartHeight;
                    const otH = (otHrs / maxScaleHours) * chartHeight;
                    const isSelected = selectedPulseDay === day.dayNumber;
                    const isAbsent = day.dayType === 'absent';
                    const isHoliday = day.dayType === 'holiday';
                    const hasWorkedHours = wH > 0 || lH > 0 || otH > 0;
                    const holidayBarH = Math.round((8 / maxScaleHours) * chartHeight);

                    return (
                      <button
                        key={day.dayNumber}
                        type="button"
                        onClick={() => scrollToDayRow(day.dayNumber)}
                        title={`Day ${day.dateLabel}${isHoliday ? ' (Holiday)' : ''}: ${formatHours(wHrs)}h W, ${formatHours(lHrs)}h L, ${formatHours(otHrs)}h OT`}
                        className={`group flex flex-col items-center justify-end h-full rounded-lg px-0.5 py-0.5 transition-all ${
                          isSelected
                            ? 'bg-teal-50 ring-1 ring-teal-600/40 shadow-xs'
                            : 'hover:bg-white'
                        }`}
                      >
                        <div
                          className={`flex w-full max-w-[18px] flex-col-reverse overflow-hidden rounded-t-md shadow-inner ${
                            isHoliday && !hasWorkedHours
                              ? 'bg-violet-100/80'
                              : 'bg-slate-200/70'
                          }`}
                          style={{ height: `${chartHeight}px` }}
                        >
                          {wH > 0 && (
                            <div
                              style={{ height: `${wH}px` }}
                              className="w-full bg-gradient-to-t from-teal-700 to-emerald-500 transition-all duration-200"
                            />
                          )}
                          {lH > 0 && (
                            <div
                              style={{ height: `${lH}px` }}
                              className="w-full bg-gradient-to-t from-sky-600 to-sky-400 transition-all duration-200"
                            />
                          )}
                          {otH > 0 && (
                            <div
                              style={{ height: `${otH}px` }}
                              className="w-full bg-gradient-to-t from-amber-600 to-amber-400 transition-all duration-200"
                            />
                          )}
                          {isHoliday && hasWorkedHours && (
                            <div className="h-1.5 w-full shrink-0 bg-gradient-to-r from-violet-700 to-purple-500" />
                          )}
                          {isHoliday && !hasWorkedHours && (
                            <div
                              style={{ height: `${holidayBarH}px` }}
                              className="w-full bg-gradient-to-t from-violet-700 to-purple-500 transition-all duration-200"
                            />
                          )}
                          {isAbsent && !hasWorkedHours && (
                            <div className="h-2.5 w-full bg-gradient-to-t from-rose-600 to-rose-400" />
                          )}
                        </div>
                        <span
                          className={`mt-1 font-mono text-[9px] leading-none tabular-nums ${
                            isSelected
                              ? 'font-bold text-teal-800'
                              : isHoliday
                              ? 'font-bold text-violet-700'
                              : 'font-medium text-slate-600'
                          }`}
                        >
                          {day.dateLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-2 flex items-center justify-between gap-2 px-0.5 text-[10px] font-medium text-slate-600">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-sm bg-teal-600" />
                    Work
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-sm bg-sky-500" />
                    Leave
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-sm bg-amber-500" />
                    OT
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-sm bg-violet-600" />
                    Holiday
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-sm bg-rose-500" />
                    Absent
                  </span>
                </div>
                <span className="hidden sm:inline text-slate-500">Tap any bar to jump to day row</span>
              </div>
            </div>
          );
        })()}
      </section>

      {/* Calendar-Linked Daily In / Out Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="hidden lg:grid lg:grid-cols-12 lg:gap-4 border-b border-slate-200 bg-slate-50 px-5 py-3 text-xs font-semibold text-slate-600">
          <div className="col-span-2">Calendar Date</div>
          <div className="col-span-3">Day Status</div>
          <div className="col-span-3">Time In / Out</div>
          <div className="col-span-2">Quick OT</div>
          <div className="col-span-2 text-right">Reg / OT Hours</div>
        </div>

        <div className="divide-y divide-slate-100">
          {filteredAttendance.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No days match this filter. Switch to <strong>All</strong> to view all days.
            </div>
          ) : (
            filteredAttendance.map((day) => {
            const calc = summary.dayCalculations.find(
              (c) => c.dayNumber === day.dayNumber
            );
            const cal = getCalendarDayInfo(salaryMonth, day.dateLabel);
            const isOff =
              (day.dayType === 'sunday' ||
                day.dayType === 'holiday' ||
                day.dayType === 'leave' ||
                day.dayType === 'absent') &&
              (!day.inTime || !day.outTime);

            return (
              <div
                id={`day-row-${day.dayNumber}`}
                key={day.dayNumber}
                className={`day-row-cv p-4 lg:px-5 lg:py-3.5 transition-colors ${
                  selectedPulseDay === day.dayNumber
                    ? 'bg-teal-50/60 ring-1 ring-inset ring-teal-500/30'
                    : cal.isSunday || day.dayType === 'sunday' || day.dayType === 'holiday'
                    ? 'bg-slate-50/80'
                    : 'bg-white'
                }`}
              >
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-center lg:gap-4">
                  {/* Calendar Date + Weekday + Mobile Calc Summary */}
                  <div className="flex items-center justify-between lg:col-span-2">
                    <div>
                      <div className="font-mono text-sm font-bold text-slate-900">
                        {cal.shortDate}{' '}
                        <span
                          className={
                            cal.isSunday
                              ? 'font-sans text-xs font-bold text-teal-700'
                              : 'font-sans text-xs font-medium text-slate-500'
                          }
                        >
                          · {cal.weekdayShort}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {cal.isoDate}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 text-xs font-mono lg:hidden tabular-nums">
                      {day.dayType === 'absent' || (isDailyWages && isOff) ? (
                        <span className="font-sans font-semibold text-rose-700">
                          Not Paid (0.00h)
                        </span>
                      ) : day.dayType === 'leave' ? (
                        <span className="font-sans font-semibold text-teal-700">
                          Sick Leave: {formatHours(calc?.leaveHours ?? 0)}h (Paid)
                        </span>
                      ) : (
                        <>
                          <span className="text-slate-600">
                            W: <strong className="text-slate-900">{formatHours(calc?.regularHours ?? 0)}h</strong>
                          </span>
                          <span className="text-teal-700">
                            OT: <strong>{formatHours(calc?.otHours ?? 0)}h</strong>
                          </span>
                          {calc?.foodAllowanceEligible && summary.foodAllowanceRate > 0 && (
                            <span className="text-emerald-700 font-semibold">
                              +Food {summary.foodAllowanceRate}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Day Type Segmented Control */}
                  <div className="lg:col-span-3">
                    <div className="grid grid-cols-5 gap-1 rounded-xl bg-slate-100 p-1">
                      {DAY_TYPES.map((dt) => (
                        <button
                          key={dt.value}
                          type="button"
                          onClick={() => {
                            if (dt.value === 'leave' || dt.value === 'absent') {
                              onUpdateDay(day.dayNumber, {
                                dayType: dt.value,
                                inTime: '',
                                outTime: '',
                              });
                            } else if (dt.value === 'working') {
                              onUpdateDay(day.dayNumber, {
                                dayType: dt.value,
                                inTime: day.inTime || '08:00',
                                outTime: day.outTime || '17:00',
                              });
                            } else {
                              onUpdateDay(day.dayNumber, {
                                dayType: dt.value,
                                inTime: '',
                                outTime: '',
                              });
                            }
                          }}
                          className={`min-h-[38px] rounded-lg px-1 py-1 text-[10px] sm:text-[11px] leading-tight font-semibold transition-colors ${
                            day.dayType === dt.value
                              ? dt.value === 'absent'
                                ? 'bg-rose-600 text-white shadow-sm'
                                : dt.value === 'holiday'
                                ? 'bg-violet-600 text-white shadow-sm'
                                : 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {dt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* In Time & Out Time */}
                  <div className="grid grid-cols-2 gap-2.5 lg:col-span-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-500 lg:hidden">
                        Time In
                      </label>
                      <input
                        type="time"
                        value={day.inTime}
                        disabled={day.dayType === 'leave' || day.dayType === 'absent'}
                        onChange={(e) =>
                          onUpdateDay(day.dayNumber, { inTime: e.target.value })
                        }
                        className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 font-mono text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-400 focus:border-teal-700 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-500 lg:hidden">
                        Time Out
                      </label>
                      <input
                        type="time"
                        value={day.outTime}
                        disabled={day.dayType === 'leave' || day.dayType === 'absent'}
                        onChange={(e) =>
                          onUpdateDay(day.dayNumber, { outTime: e.target.value })
                        }
                        className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 font-mono text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-400 focus:border-teal-700 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Quick OT Helpers */}
                  <div className="flex items-center gap-1.5 lg:col-span-2">
                    {[0, 1, 2, 3].map((ot) => (
                      <button
                        key={ot}
                        type="button"
                        onClick={() => applyOtPreset(day, ot)}
                        className={`min-h-[38px] flex-1 rounded-lg border px-1.5 py-1 font-mono text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          day.outTime === `${17 + ot}:00` && day.dayType === 'working'
                            ? 'border-teal-700 bg-teal-50 text-teal-800'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {ot === 0 ? '17:00' : `+${ot}h`}
                      </button>
                    ))}
                  </div>

                  {/* Desktop Calc Column */}
                  <div className="hidden lg:col-span-2 lg:block lg:text-right font-mono tabular-nums">
                    {isOff ? (
                      <div className="text-xs">
                        <span className="font-semibold text-slate-900">
                          {formatHours(
                            day.dayType === 'leave'
                              ? calc?.leaveHours ?? 0
                              : calc?.regularHours ?? 0
                          )}
                          h
                        </span>
                        <span
                          className={`ml-1.5 font-sans text-[11px] capitalize ${
                            day.dayType === 'absent' || isDailyWages
                              ? 'font-semibold text-rose-700'
                              : day.dayType === 'leave'
                              ? 'font-semibold text-teal-700'
                              : 'text-slate-500'
                          }`}
                        >
                          (
                          {day.dayType === 'absent'
                            ? 'Absent · Not Paid'
                            : isDailyWages
                            ? `${day.dayType === 'leave' ? 'Sick Leave' : day.dayType} · Non-Paid`
                            : day.dayType === 'leave'
                            ? 'Sick Leave · L.Hrs'
                            : `${day.dayType} Paid`}
                          )
                        </span>
                      </div>
                    ) : (day.dayType === 'sunday' || day.dayType === 'holiday') && (calc?.otHours ?? 0) > 0 ? (
                      <div className="text-xs">
                        <span className="font-semibold text-slate-900">
                          {formatHours(calc?.regularHours ?? 0)}h
                        </span>
                        <span className="mx-1 text-slate-300">+</span>
                        <span className="font-semibold text-teal-700">
                          {formatHours(calc?.otHours ?? 0)}h OT
                        </span>
                        {calc?.foodAllowanceEligible && summary.foodAllowanceRate > 0 && (
                          <div className="text-[10px] font-semibold text-emerald-700">
                            + Food PKR {summary.foodAllowanceRate}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="text-xs">
                        <span className="font-semibold text-slate-900">
                          {formatHours(calc?.regularHours ?? 0)}h
                        </span>
                        <span className="mx-1 text-slate-300">/</span>
                        <span
                          className={
                            (calc?.otHours ?? 0) > 0
                              ? 'font-semibold text-teal-700'
                              : 'text-slate-400'
                          }
                        >
                          {formatHours(calc?.otHours ?? 0)}h OT
                        </span>
                        {calc?.foodAllowanceEligible && summary.foodAllowanceRate > 0 && (
                          <div className="text-[10px] font-semibold text-emerald-700">
                            + Food PKR {summary.foodAllowanceRate}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })
          )}
        </div>
      </section>

      {/* Bottom Save & Continue Bar */}
      <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-xs text-slate-600 font-mono tabular-nums">
          Total: <strong className="text-slate-900">{formatHours(summary.totalHours)} hrs</strong> ({formatHours(summary.totalRegularHours)}h W + {formatHours(summary.totalLeaveHours)}h L + {formatHours(summary.totalOtHours)}h OT)
          {summary.foodAllowanceDays > 0 && (
            <span className="ml-1.5 font-semibold text-emerald-700">
              · Food: {summary.foodAllowanceDays}d (PKR {formatCurrency(summary.foodAllowancePay)})
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex min-h-[46px] flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
          >
            <Save className="h-4 w-4" />
            <span>Save 15-Day Timesheet</span>
          </button>
          <button
            type="button"
            onClick={() => {
              handleSave();
              onGoToSlip();
            }}
            className="inline-flex min-h-[46px] flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap"
          >
            <Calendar className="h-4 w-4 text-teal-700" />
            <span>Save &amp; View Slip</span>
          </button>
        </div>
      </section>

      {saveFeedback && (
        <div className="flex items-center gap-2 rounded-xl border border-teal-300 bg-teal-50 px-4 py-3 text-xs font-semibold text-teal-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-700" />
          <span>{saveFeedback}</span>
        </div>
      )}

      {showClearConfirm && (
        <div
          className="no-print fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => setShowClearConfirm(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="clear-times-title"
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 id="clear-times-title" className="text-sm font-bold text-slate-900">
                    Clear All Time Entries?
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Period {salaryConfig.periodId || salaryMonth}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                aria-label="Cancel clearing times"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-slate-600">
              All entered Time In / Time Out hours and leave or absent statuses for this 15-day period will be reset. You can still undo by reloading before saving.
            </p>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={resetAllTimes}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Yes, Clear Times</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
