import React, { useState, useMemo } from 'react';
import { 
  BarChart3, 
  FileSpreadsheet, 
  Download, 
  CalendarCheck, 
  AlertOctagon, 
  UserCheck, 
  ShieldCheck, 
  Zap, 
  Clock,
  Printer,
  FileCheck,
  FolderOpen
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { exportCustomersToExcel, exportMaintenanceToExcel, exportCashFlowToExcel, exportInventoryToExcel } from '../utils/exportUtils';
import { useAuth } from '../context/AuthContext';
import { formatDateVN, toInputDateFormat } from '../utils/dateUtils';
import { MonthlyDocumentStatsReport } from './MonthlyDocumentStatsReport';

export type ReportTabType = 'ontime' | 'overdue' | 'technician' | 'brands' | 'warranty' | 'capacity' | 'documents';

interface ReportsViewProps {
  initialReportTab?: ReportTabType;
}

export const ReportsView: React.FC<ReportsViewProps> = ({ initialReportTab = 'ontime' }) => {
  const { customers, maintenanceRecords, cashTransactions, inventory } = useData();
  const { hasPermission } = useAuth();

  const canViewReports = hasPermission('reports_view');
  const canViewPdf = hasPermission('customer_pdf_view');
  const canExportExcel = hasPermission('reports_export_excel');

  const isTabAllowed = (tab: ReportTabType) => (tab === 'documents' ? canViewPdf : canViewReports);
  const defaultAllowedTab: ReportTabType = canViewReports ? 'ontime' : 'documents';

  const [activeReportTab, setActiveReportTab] = useState<ReportTabType>(() =>
    isTabAllowed(initialReportTab) ? initialReportTab : defaultAllowedTab
  );

  const [selectedOnTimeYear, setSelectedOnTimeYear] = useState<number>(() => new Date().getFullYear());
  const [selectedOnTimeMonth, setSelectedOnTimeMonth] = useState<number>(() => new Date().getMonth() + 1);
  const [selectedOnTimeQuarter, setSelectedOnTimeQuarter] = useState<number>(() => Math.ceil((new Date().getMonth() + 1) / 3));

  const [selectedCapacityYear, setSelectedCapacityYear] = useState<number>(() => new Date().getFullYear());
  const [selectedCapacityMonth, setSelectedCapacityMonth] = useState<number>(() => new Date().getMonth() + 1);
  const [selectedCapacityQuarter, setSelectedCapacityQuarter] = useState<number>(() => Math.ceil((new Date().getMonth() + 1) / 3));

  React.useEffect(() => {
    if (initialReportTab && isTabAllowed(initialReportTab)) {
      setActiveReportTab(initialReportTab);
    } else if (!isTabAllowed(activeReportTab)) {
      setActiveReportTab(defaultAllowedTab);
    }
  }, [initialReportTab, canViewReports, canViewPdf]);

  // 1. On-time maintenance report stats (computed strictly from real maintenanceRecords & active customer schedules)
  const onTimeReport = useMemo(() => {
    const normalizeYMD = (dateStr?: string): { ymd: string; year: number; month: number; day: number } | null => {
      if (!dateStr || typeof dateStr !== 'string') return null;
      const trimmed = dateStr.trim();
      const ymdMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(trimmed);
      if (ymdMatch) {
        const year = parseInt(ymdMatch[1], 10);
        const month = parseInt(ymdMatch[2], 10);
        const day = parseInt(ymdMatch[3], 10);
        const check = new Date(Date.UTC(year, month - 1, day));
        if (
          year >= 1970 &&
          year <= 2100 &&
          check.getUTCFullYear() === year &&
          check.getUTCMonth() === month - 1 &&
          check.getUTCDate() === day
        ) {
          return {
            ymd: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
            year,
            month,
            day,
          };
        }
        return null;
      }
      const dmyMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
      if (dmyMatch) {
        const day = parseInt(dmyMatch[1], 10);
        const month = parseInt(dmyMatch[2], 10);
        const year = parseInt(dmyMatch[3], 10);
        const check = new Date(Date.UTC(year, month - 1, day));
        if (
          year >= 1970 &&
          year <= 2100 &&
          check.getUTCFullYear() === year &&
          check.getUTCMonth() === month - 1 &&
          check.getUTCDate() === day
        ) {
          return {
            ymd: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
            year,
            month,
            day,
          };
        }
        return null;
      }
      const parsed = new Date(trimmed);
      if (isNaN(parsed.getTime())) return null;
      const year = parsed.getFullYear();
      const month = parsed.getMonth() + 1;
      const day = parsed.getDate();
      return {
        ymd: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        year,
        month,
        day,
      };
    };

    const ymdToUtcMs = (ymd: string) => {
      const [y, m, d] = ymd.split('-').map(Number);
      return Date.UTC(y, m - 1, d);
    };
    const diffDaysYMD = (laterYMD: string, earlierYMD: string) =>
      Math.round((ymdToUtcMs(laterYMD) - ymdToUtcMs(earlierYMD)) / 86400000);

    type OnTimeStatus = 'ON_TIME' | 'LATE_DONE' | 'OVERDUE_OPEN' | 'DUE_TODAY' | 'UPCOMING' | 'DONE_NO_DUE';

    type OnTimeItem = {
      key: string;
      customerCode: string;
      customerName: string;
      maintenanceCode?: string;
      dueDate?: string;
      completedDate?: string;
      technicianName?: string;
      status: OnTimeStatus;
      dayDiff: number | null; // completed - due (or today - due for OVERDUE_OPEN)
      year: number;
      month: number;
      quarter: number;
    };

    type OnTimeBucket = {
      onTime: number;
      lateDone: number;
      overdueOpen: number;
      dueToday: number;
      upcoming: number;
      doneNoDue: number;
      completed: number; // onTime + lateDone + doneNoDue
      evaluatedDue: number; // onTime + lateDone + overdueOpen
      pending: number; // dueToday + upcoming
      totalScheduled: number; // evaluatedDue + pending + doneNoDue
      rate: number | null; // null when evaluatedDue === 0
      items: OnTimeItem[];
    };

    const createBucket = (): OnTimeBucket => ({
      onTime: 0,
      lateDone: 0,
      overdueOpen: 0,
      dueToday: 0,
      upcoming: 0,
      doneNoDue: 0,
      completed: 0,
      evaluatedDue: 0,
      pending: 0,
      totalScheduled: 0,
      rate: null,
      items: [],
    });

    const finalizeBucket = (b: OnTimeBucket): OnTimeBucket => {
      b.completed = b.onTime + b.lateDone + b.doneNoDue;
      b.evaluatedDue = b.onTime + b.lateDone + b.overdueOpen;
      b.pending = b.dueToday + b.upcoming;
      b.totalScheduled = b.evaluatedDue + b.pending + b.doneNoDue;
      b.rate = b.evaluatedDue > 0 ? Math.round((b.onTime / b.evaluatedDue) * 1000) / 10 : null;
      return b;
    };

    const addItemToBucket = (b: OnTimeBucket, item: OnTimeItem) => {
      if (item.status === 'ON_TIME') b.onTime += 1;
      else if (item.status === 'LATE_DONE') b.lateDone += 1;
      else if (item.status === 'OVERDUE_OPEN') b.overdueOpen += 1;
      else if (item.status === 'DUE_TODAY') b.dueToday += 1;
      else if (item.status === 'UPCOMING') b.upcoming += 1;
      else if (item.status === 'DONE_NO_DUE') b.doneNoDue += 1;
      b.items.push(item);
      finalizeBucket(b);
    };

    const mergeBucket = (target: OnTimeBucket, source: OnTimeBucket) => {
      target.onTime += source.onTime;
      target.lateDone += source.lateDone;
      target.overdueOpen += source.overdueOpen;
      target.dueToday += source.dueToday;
      target.upcoming += source.upcoming;
      target.doneNoDue += source.doneNoDue;
      finalizeBucket(target);
    };

    const localNow = new Date();
    const todayYMD = toInputDateFormat(localNow);
    const currentYear = localNow.getFullYear();

    const customerById = new Map<string, (typeof customers)[number]>();
    const customerByCode = new Map<string, (typeof customers)[number]>();
    customers.forEach(c => {
      if (c.id) customerById.set(c.id, c);
      if (c.customerCode) customerByCode.set(c.customerCode, c);
    });

    const activeCustomers = customers.filter(c => !c.isDisabled);
    const disabledCustomersCount = customers.length - activeCustomers.length;

    const allItems: OnTimeItem[] = [];
    const completedDueKeys = new Set<string>();
    let undatedRecordsCount = 0;
    let undatedCustomersCount = 0;
    let disabledRecordsCount = 0;

    // Group completed maintenance records by customer to resolve prior nextScheduledDate if scheduledDueDate is absent
    const recordsByCustomer = new Map<string, typeof maintenanceRecords>();
    maintenanceRecords.forEach(r => {
      const matched =
        (r.customerId ? customerById.get(r.customerId) : undefined) ||
        (r.customerCode ? customerByCode.get(r.customerCode) : undefined);
      if (matched?.isDisabled) {
        disabledRecordsCount += 1;
        return;
      }
      const cKey = matched?.id || r.customerId || r.customerCode || r.id;
      const list = recordsByCustomer.get(cKey) || [];
      list.push(r);
      recordsByCustomer.set(cKey, list);
    });

    recordsByCustomer.forEach((recs, cKey) => {
      const sorted = [...recs].sort((a, b) => {
        const dA = normalizeYMD(a.maintenanceDate)?.ymd || '';
        const dB = normalizeYMD(b.maintenanceDate)?.ymd || '';
        if (dA !== dB) return dA.localeCompare(dB);
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      });

      let prevNextScheduled: ReturnType<typeof normalizeYMD> = null;
      sorted.forEach(r => {
        const matched =
          (r.customerId ? customerById.get(r.customerId) : undefined) ||
          (r.customerCode ? customerByCode.get(r.customerCode) : undefined);
        const completed = normalizeYMD(r.maintenanceDate);
        const explicitDue = normalizeYMD(r.scheduledDueDate);
        const due = explicitDue || prevNextScheduled;
        prevNextScheduled = normalizeYMD(r.nextScheduledDate);

        if (!completed && !due) {
          undatedRecordsCount += 1;
          return;
        }

        const anchor = due || completed!;
        if (due && completed) {
          completedDueKeys.add(`${cKey}_${due.ymd}`);
          const diff = diffDaysYMD(completed.ymd, due.ymd);
          allItems.push({
            key: `rec_${r.id}`,
            customerCode: matched?.customerCode || r.customerCode,
            customerName: matched?.customerName || r.customerName,
            maintenanceCode: r.maintenanceCode,
            dueDate: due.ymd,
            completedDate: completed.ymd,
            technicianName: r.technicianName,
            status: diff <= 0 ? 'ON_TIME' : 'LATE_DONE',
            dayDiff: diff,
            year: anchor.year,
            month: anchor.month,
            quarter: Math.ceil(anchor.month / 3),
          });
        } else {
          // Legacy ticket without stored original due date: never fabricate on-time/late status
          allItems.push({
            key: `rec_${r.id}`,
            customerCode: matched?.customerCode || r.customerCode,
            customerName: matched?.customerName || r.customerName,
            maintenanceCode: r.maintenanceCode,
            dueDate: due?.ymd,
            completedDate: completed?.ymd,
            technicianName: r.technicianName,
            status: 'DONE_NO_DUE',
            dayDiff: null,
            year: anchor.year,
            month: anchor.month,
            quarter: Math.ceil(anchor.month / 3),
          });
        }
      });
    });

    // Add each active customer's currently open scheduled maintenance cycle (no double counting)
    activeCustomers.forEach(c => {
      const due = normalizeYMD(c.nextMaintenanceDate);
      if (!due) {
        undatedCustomersCount += 1;
        return;
      }
      const cKey = c.id || c.customerCode;
      if (completedDueKeys.has(`${cKey}_${due.ymd}`)) {
        return;
      }
      const diffFromToday = diffDaysYMD(todayYMD, due.ymd);
      const status: OnTimeStatus =
        diffFromToday > 0 ? 'OVERDUE_OPEN' : diffFromToday === 0 ? 'DUE_TODAY' : 'UPCOMING';
      allItems.push({
        key: `open_${c.id}_${due.ymd}`,
        customerCode: c.customerCode,
        customerName: c.customerName,
        dueDate: due.ymd,
        status,
        dayDiff: diffFromToday,
        year: due.year,
        month: due.month,
        quarter: Math.ceil(due.month / 3),
      });
    });

    const yearSet = new Set<number>([currentYear, selectedOnTimeYear]);
    const yearlyMap = new Map<number, OnTimeBucket>();

    allItems.forEach(item => {
      yearSet.add(item.year);
      if (!yearlyMap.has(item.year)) yearlyMap.set(item.year, createBucket());
      addItemToBucket(yearlyMap.get(item.year)!, item);
    });

    const availableYears = Array.from(yearSet).sort((a, b) => b - a);
    const yearlySummaries = Array.from(yearlyMap.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([year, bucket]) => ({ year, ...bucket }));

    const allTimeTotal = createBucket();
    yearlySummaries.forEach(y => mergeBucket(allTimeTotal, y));

    const months = Array.from({ length: 12 }, (_, idx) => {
      const month = idx + 1;
      return {
        month,
        quarter: Math.ceil(month / 3),
        label: `Tháng ${String(month).padStart(2, '0')}`,
        ...createBucket(),
      };
    });

    allItems.forEach(item => {
      if (item.year === selectedOnTimeYear) {
        addItemToBucket(months[item.month - 1], item);
      }
    });

    months.forEach(m => {
      m.items.sort((a, b) => {
        const dA = a.dueDate || a.completedDate || '';
        const dB = b.dueDate || b.completedDate || '';
        if (dA !== dB) return dA.localeCompare(dB);
        return (a.customerCode || '').localeCompare(b.customerCode || '');
      });
    });

    const quarters = [1, 2, 3, 4].map(q => {
      const start = (q - 1) * 3;
      const bucket = createBucket();
      months.slice(start, start + 3).forEach(m => mergeBucket(bucket, m));
      return {
        quarter: q,
        label: `Quý ${q}`,
        monthRange: `Tháng ${String(start + 1).padStart(2, '0')}–${String(start + 3).padStart(2, '0')}`,
        ...bucket,
      };
    });

    const yearTotal = createBucket();
    quarters.forEach(q => mergeBucket(yearTotal, q));

    const selectedMonthData = months[selectedOnTimeMonth - 1] || months[0];
    const selectedQuarterData = quarters[selectedOnTimeQuarter - 1] || quarters[0];

    return {
      todayYMD,
      availableYears,
      yearlySummaries,
      allTimeTotal,
      months,
      quarters,
      yearTotal,
      selectedMonthData,
      selectedQuarterData,
      undatedRecordsCount,
      undatedCustomersCount,
      disabledCustomersCount,
      disabledRecordsCount,
    };
  }, [customers, maintenanceRecords, selectedOnTimeYear, selectedOnTimeMonth, selectedOnTimeQuarter]);

  // 6. Installed capacity report stats (computed strictly from active customer records, zero mock data)
  const capacityReport = useMemo(() => {
    const roundExact = (val: number) => Math.round((val + Number.EPSILON) * 1000) / 1000;

    const parseYearMonth = (dateStr?: string): { year: number; month: number } | null => {
      if (!dateStr || typeof dateStr !== 'string') return null;
      const trimmed = dateStr.trim();
      const ymd = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(trimmed);
      if (ymd) {
        const year = parseInt(ymd[1], 10);
        const month = parseInt(ymd[2], 10);
        const day = parseInt(ymd[3], 10);
        if (year >= 1970 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
          return { year, month };
        }
        return null;
      }
      const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
      if (dmy) {
        const day = parseInt(dmy[1], 10);
        const month = parseInt(dmy[2], 10);
        const year = parseInt(dmy[3], 10);
        if (year >= 1970 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
          return { year, month };
        }
        return null;
      }
      const parsed = new Date(trimmed);
      if (isNaN(parsed.getTime())) return null;
      return { year: parsed.getFullYear(), month: parsed.getMonth() + 1 };
    };

    type CapacityBucket = {
      count: number;
      invKW: number;
      windKW: number;
      totalKW: number;
      panelKWp: number;
      batteryKWh: number;
    };

    type CapacityCustomerRow = {
      id: string;
      customerCode: string;
      customerName: string;
      handoverDate: string;
      invKW: number;
      windKW: number;
      totalKW: number;
      panelKWp: number;
      batteryKWh: number;
    };

    const createBucket = (): CapacityBucket => ({
      count: 0,
      invKW: 0,
      windKW: 0,
      totalKW: 0,
      panelKWp: 0,
      batteryKWh: 0,
    });

    const addToBucket = (bucket: CapacityBucket, row: CapacityCustomerRow) => {
      bucket.count += 1;
      bucket.invKW = roundExact(bucket.invKW + row.invKW);
      bucket.windKW = roundExact(bucket.windKW + row.windKW);
      bucket.totalKW = roundExact(bucket.totalKW + row.totalKW);
      bucket.panelKWp = roundExact(bucket.panelKWp + row.panelKWp);
      bucket.batteryKWh = roundExact(bucket.batteryKWh + row.batteryKWh);
    };

    const activeCustomers = customers.filter(c => !c.isDisabled);
    const disabledCount = customers.length - activeCustomers.length;

    const yearSet = new Set<number>([new Date().getFullYear(), selectedCapacityYear]);
    const cumulative = createBucket();
    const priorYears = createBucket();
    const futureYears = createBucket();
    const undated = createBucket();
    const undatedCustomers: CapacityCustomerRow[] = [];

    const months = Array.from({ length: 12 }, (_, idx) => {
      const month = idx + 1;
      return {
        month,
        quarter: Math.ceil(month / 3),
        label: `Tháng ${String(month).padStart(2, '0')}`,
        ...createBucket(),
        cumulativeKW: 0,
        customers: [] as CapacityCustomerRow[],
      };
    });

    activeCustomers.forEach(c => {
      const invKW = roundExact((c.inverters || []).reduce((s, i) => s + (Number(i.capacityKW) || 0), 0));
      const windKW = roundExact((c.windTurbines || []).reduce((s, w) => s + (Number(w.capacityKW) || 0), 0));
      const calculatedKW = roundExact(invKW + windKW);
      const storedKW = roundExact(Number(c.totalCapacityKW) || 0);
      const totalKW = calculatedKW > 0 ? calculatedKW : storedKW;
      const panelKWp = roundExact(
        ((Number(c.solarPanels?.quantity) || 0) * (Number(c.solarPanels?.wattPerPanel) || 0)) / 1000
      );
      const batteryKWh = roundExact((c.batteries || []).reduce((s, b) => s + (Number(b.capacityKWh) || 0), 0));

      const row: CapacityCustomerRow = {
        id: c.id,
        customerCode: c.customerCode,
        customerName: c.customerName,
        handoverDate: c.handoverDate || '',
        invKW,
        windKW,
        totalKW,
        panelKWp,
        batteryKWh,
      };

      addToBucket(cumulative, row);

      const ym = parseYearMonth(c.handoverDate);
      if (!ym) {
        addToBucket(undated, row);
        undatedCustomers.push(row);
        return;
      }

      yearSet.add(ym.year);

      if (ym.year < selectedCapacityYear) {
        addToBucket(priorYears, row);
      } else if (ym.year > selectedCapacityYear) {
        addToBucket(futureYears, row);
      } else {
        const target = months[ym.month - 1];
        addToBucket(target, row);
        target.customers.push(row);
      }
    });

    let runningKW = priorYears.totalKW;
    months.forEach(m => {
      runningKW = roundExact(runningKW + m.totalKW);
      m.cumulativeKW = runningKW;
      m.customers.sort((a, b) => {
        const dCmp = (a.handoverDate || '').localeCompare(b.handoverDate || '');
        if (dCmp !== 0) return dCmp;
        return (a.customerCode || '').localeCompare(b.customerCode || '');
      });
    });

    const quarters = [1, 2, 3, 4].map(q => {
      const startMonth = (q - 1) * 3;
      const qMonths = months.slice(startMonth, startMonth + 3);
      const bucket = createBucket();
      qMonths.forEach(m => {
        bucket.count += m.count;
        bucket.invKW = roundExact(bucket.invKW + m.invKW);
        bucket.windKW = roundExact(bucket.windKW + m.windKW);
        bucket.totalKW = roundExact(bucket.totalKW + m.totalKW);
        bucket.panelKWp = roundExact(bucket.panelKWp + m.panelKWp);
        bucket.batteryKWh = roundExact(bucket.batteryKWh + m.batteryKWh);
      });
      return {
        quarter: q,
        label: `Quý ${q}`,
        monthRange: `Tháng ${String(startMonth + 1).padStart(2, '0')}–${String(startMonth + 3).padStart(2, '0')}`,
        ...bucket,
        cumulativeKW: qMonths[2].cumulativeKW,
      };
    });

    const yearTotal = createBucket();
    quarters.forEach(q => {
      yearTotal.count += q.count;
      yearTotal.invKW = roundExact(yearTotal.invKW + q.invKW);
      yearTotal.windKW = roundExact(yearTotal.windKW + q.windKW);
      yearTotal.totalKW = roundExact(yearTotal.totalKW + q.totalKW);
      yearTotal.panelKWp = roundExact(yearTotal.panelKWp + q.panelKWp);
      yearTotal.batteryKWh = roundExact(yearTotal.batteryKWh + q.batteryKWh);
    });

    const selectedMonthData = months[selectedCapacityMonth - 1] || months[0];
    const selectedQuarterData = quarters[selectedCapacityQuarter - 1] || quarters[0];
    const availableYears = Array.from(yearSet).sort((a, b) => b - a);
    const hasWindCapacity = cumulative.windKW > 0;
    const endOfYearCumulativeKW = roundExact(priorYears.totalKW + yearTotal.totalKW);

    return {
      cumulative,
      priorYears,
      futureYears,
      undated,
      undatedCustomers,
      disabledCount,
      months,
      quarters,
      yearTotal,
      selectedMonthData,
      selectedQuarterData,
      availableYears,
      hasWindCapacity,
      endOfYearCumulativeKW,
    };
  }, [customers, selectedCapacityYear, selectedCapacityMonth, selectedCapacityQuarter]);

  if (!canViewReports && !canViewPdf) return null;

  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];

  // 1. Overdue maintenance list
  const overdueList = customers.filter(c => c.nextMaintenanceDate && c.nextMaintenanceDate < todayStr).map(c => {
    const diffDays = Math.ceil((now.getTime() - new Date(c.nextMaintenanceDate).getTime()) / (1000 * 3600 * 24));
    return {
      ...c,
      overdueDays: diffDays
    };
  }).sort((a, b) => b.overdueDays - a.overdueDays);

  // 2. On-time maintenance stats computed in onTimeReport memo above

  // 3. Technician stats
  const techMap: Record<string, { done: number; inProgress: number }> = {};
  maintenanceRecords.forEach(r => {
    const tech = r.technicianName || 'Chưa phân công';
    if (!techMap[tech]) techMap[tech] = { done: 0, inProgress: 0 };
    techMap[tech].done += 1;
  });

  // Assign pending to techs
  customers.filter(c => c.status === 'Cần kiểm tra' || c.status === 'Đang bảo trì').forEach((c, idx) => {
    const tech = idx % 2 === 0 ? 'Nguyễn Văn Hùng' : 'Lê Tuấn';
    if (!techMap[tech]) techMap[tech] = { done: 0, inProgress: 0 };
    techMap[tech].inProgress += 1;
  });

  // 4. Equipment Brand Stats (strictly from installed inverters, batteries & wind turbines of active customers)
  const roundBrandVal = (val: number) => Math.round((val + Number.EPSILON) * 1000) / 1000;
  const brandStats: Record<
    string,
    {
      inverters: number;
      inverterKW: number;
      batteries: number;
      batteryKWh: number;
      windTurbines: number;
      windKW: number;
      totalKW: number;
    }
  > = {};

  const ensureBrandStat = (rawBrand?: string) => {
    const normalized = (rawBrand || '').trim().replace(/\s+/g, ' ').toUpperCase();
    const key = normalized || 'KHAC';
    if (!brandStats[key]) {
      brandStats[key] = {
        inverters: 0,
        inverterKW: 0,
        batteries: 0,
        batteryKWh: 0,
        windTurbines: 0,
        windKW: 0,
        totalKW: 0,
      };
    }
    return brandStats[key];
  };

  const activeCustomersForBrands = customers.filter(c => !c.isDisabled);
  const disabledCustomersForBrandsCount = customers.length - activeCustomersForBrands.length;

  activeCustomersForBrands.forEach(c => {
    c.inverters?.forEach(inv => {
      const stat = ensureBrandStat(inv.brand);
      const kw = Number(inv.capacityKW) || 0;
      stat.inverters += 1;
      stat.inverterKW = roundBrandVal(stat.inverterKW + kw);
      stat.totalKW = roundBrandVal(stat.inverterKW + stat.windKW);
    });
    c.batteries?.forEach(bat => {
      const stat = ensureBrandStat(bat.brand);
      const kwh = Number(bat.capacityKWh) || 0;
      stat.batteries += 1;
      stat.batteryKWh = roundBrandVal(stat.batteryKWh + kwh);
    });
    c.windTurbines?.forEach(wind => {
      const stat = ensureBrandStat(wind.brand);
      const kw = Number(wind.capacityKW) || 0;
      stat.windTurbines += 1;
      stat.windKW = roundBrandVal(stat.windKW + kw);
      stat.totalKW = roundBrandVal(stat.inverterKW + stat.windKW);
    });
  });

  const brandList = Object.keys(brandStats)
    .filter(b => brandStats[b].inverters > 0 || brandStats[b].batteries > 0 || brandStats[b].windTurbines > 0)
    .sort((a, b) => {
      if (a === 'KHAC') return 1;
      if (b === 'KHAC') return -1;
      const kwDiff = brandStats[b].totalKW - brandStats[a].totalKW;
      if (kwDiff !== 0) return kwDiff;
      const batDiff = brandStats[b].batteryKWh - brandStats[a].batteryKWh;
      if (batDiff !== 0) return batDiff;
      const countDiff =
        (brandStats[b].inverters + brandStats[b].batteries + brandStats[b].windTurbines) -
        (brandStats[a].inverters + brandStats[a].batteries + brandStats[a].windTurbines);
      if (countDiff !== 0) return countDiff;
      return a.localeCompare(b, 'vi');
    });

  // 5. Warranty stats
  const inWarranty = customers.filter(c => c.warrantyExpiryDate >= todayStr);
  const expiringWarranty = inWarranty.filter(c => {
    const diffDays = Math.ceil((new Date(c.warrantyExpiryDate).getTime() - now.getTime()) / (1000 * 3600 * 24));
    return diffDays <= 90; // Sắp hết hạn trong 90 ngày
  });
  const expiredWarranty = customers.filter(c => c.warrantyExpiryDate < todayStr);

  return (
    <div className="space-y-4">
      {/* Top Banner */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-800">Trung Tâm Báo Cáo & Thống Kê Chuyên Sâu</h2>
            <span className="text-xs bg-emerald-50 text-emerald-700 font-bold px-2 py-0.5 rounded-full border border-emerald-200">
              Chuẩn 3TGE
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Báo cáo bảo dưỡng đúng hạn/quá hạn, năng suất kỹ thuật viên, hãng thiết bị, bảo hành & công suất
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canExportExcel && canViewReports && (
            <button
              onClick={() => { if (canExportExcel && canViewReports) exportCustomersToExcel(customers); }}
              className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Xuất Trọn Bộ Dữ Liệu Excel
            </button>
          )}
        </div>
      </div>

      {/* Report Categories Navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2 text-xs font-semibold">
        {[
          { id: 'ontime' as const, label: '1. Đúng hạn bảo dưỡng', icon: <CalendarCheck className="w-3.5 h-3.5" /> },
          { id: 'overdue' as const, label: `2. Quá hạn (${overdueList.length})`, icon: <AlertOctagon className="w-3.5 h-3.5 text-rose-500" /> },
          { id: 'technician' as const, label: '3. Theo kỹ thuật viên', icon: <UserCheck className="w-3.5 h-3.5" /> },
          { id: 'brands' as const, label: '4. Theo hãng thiết bị', icon: <BarChart3 className="w-3.5 h-3.5" /> },
          { id: 'warranty' as const, label: '5. Tình trạng bảo hành', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
          { id: 'capacity' as const, label: '6. Tổng công suất lắp đặt', icon: <Zap className="w-3.5 h-3.5 text-amber-500" /> },
          { id: 'documents' as const, label: '7. Hóa đơn mua vào NCC (Theo tháng)', icon: <FolderOpen className="w-3.5 h-3.5 text-amber-500" /> },
        ].filter(tab => isTabAllowed(tab.id)).map(tab => (
          <button
            key={tab.id}
            onClick={() => { if (isTabAllowed(tab.id)) setActiveReportTab(tab.id); }}
            className={`px-3 py-2 rounded-lg flex items-center gap-1.5 transition ${
              activeReportTab === tab.id
                ? 'bg-emerald-600 text-white font-bold shadow-2xs'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* REPORT CONTENT VIEWS */}

      {/* 1. ON-TIME MAINTENANCE REPORT */}
      {activeReportTab === 'ontime' && canViewReports && (() => {
        const currentYear = now.getFullYear();
        const currentMonth = now.getMonth() + 1;
        const currentQuarter = Math.ceil(currentMonth / 3);
        const isCurrentPeriod =
          selectedOnTimeYear === currentYear &&
          selectedOnTimeMonth === currentMonth &&
          selectedOnTimeQuarter === currentQuarter;

        const fmtRate = (rate: number | null) => {
          if (rate === null) return '—';
          return Number.isInteger(rate) ? `${rate}%` : `${rate.toFixed(1)}%`;
        };

        const rateTextClass = (rate: number | null, fallback = 'text-slate-400') => {
          if (rate === null) return fallback;
          if (rate >= 90) return 'text-emerald-700';
          if (rate >= 70) return 'text-amber-700';
          return 'text-rose-700';
        };

        const {
          availableYears,
          yearlySummaries,
          allTimeTotal,
          months,
          quarters,
          yearTotal,
          selectedMonthData,
          selectedQuarterData,
          undatedRecordsCount,
          undatedCustomersCount,
          disabledCustomersCount,
          disabledRecordsCount,
        } = onTimeReport;

        const monthCode = String(selectedOnTimeMonth).padStart(2, '0');
        const showNoDueCol = allTimeTotal.doneNoDue > 0;

        return (
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-800 text-base">Báo Cáo Tỷ Lệ Bảo Dưỡng Đúng Hạn</h3>
                <p className="text-xs text-slate-500">
                  Tính trực tiếp từ phiếu bảo dưỡng thực tế và lịch đến hạn của khách hàng đang hoạt động (tính đến {formatDateVN(onTimeReport.todayYMD)})
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="flex items-center gap-1.5 text-slate-600 font-semibold">
                  <span>Tháng</span>
                  <select
                    value={selectedOnTimeMonth}
                    onChange={(e) => {
                      const m = Number(e.target.value);
                      setSelectedOnTimeMonth(m);
                      setSelectedOnTimeQuarter(Math.ceil(m / 3));
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {Array.from({ length: 12 }, (_, i) => i + 1).map(m => (
                      <option key={m} value={m}>
                        Tháng {String(m).padStart(2, '0')}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-1.5 text-slate-600 font-semibold">
                  <span>Quý</span>
                  <select
                    value={selectedOnTimeQuarter}
                    onChange={(e) => setSelectedOnTimeQuarter(Number(e.target.value))}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {[1, 2, 3, 4].map(q => (
                      <option key={q} value={q}>
                        Quý {q}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-1.5 text-slate-600 font-semibold">
                  <span>Năm</span>
                  <select
                    value={selectedOnTimeYear}
                    onChange={(e) => setSelectedOnTimeYear(Number(e.target.value))}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {availableYears.map(y => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </label>

                {!isCurrentPeriod && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOnTimeYear(currentYear);
                      setSelectedOnTimeMonth(currentMonth);
                      setSelectedOnTimeQuarter(currentQuarter);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-semibold transition"
                  >
                    Về kỳ hiện tại
                  </button>
                )}

                {canExportExcel && (
                  <button
                    type="button"
                    onClick={() => { if (canExportExcel && canViewReports) exportMaintenanceToExcel(maintenanceRecords); }}
                    className="text-xs text-emerald-700 font-bold border border-emerald-300 px-3 py-1.5 rounded-lg hover:bg-emerald-50 transition"
                  >
                    Tải Danh Sách Phiếu
                  </button>
                )}
              </div>
            </div>

            {/* 3 Primary KPI Cards: Month / Quarter / Year */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
              <div className="p-4 bg-emerald-50/70 rounded-xl border border-emerald-200">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-800">
                    Tháng {monthCode}/{selectedOnTimeYear}
                  </span>
                  {selectedOnTimeYear === currentYear && selectedOnTimeMonth === currentMonth && (
                    <span className="text-[10px] font-semibold text-emerald-700">Tháng này</span>
                  )}
                </div>
                <div className={`text-2xl font-black mt-1 ${rateTextClass(selectedMonthData.rate, 'text-slate-500')}`}>
                  {fmtRate(selectedMonthData.rate)}
                </div>
                <p className="text-[11px] text-slate-700 mt-1 font-medium">
                  {selectedMonthData.evaluatedDue > 0
                    ? `${selectedMonthData.onTime}/${selectedMonthData.evaluatedDue} lượt đến hạn hoàn tất đúng hạn`
                    : 'Chưa có lượt nào đến hạn trong tháng'}
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Phiếu đã lập: {selectedMonthData.completed} &bull; Trễ hạn đã làm: {selectedMonthData.lateDone} &bull; Quá hạn chưa làm: {selectedMonthData.overdueOpen} &bull; Chưa đến hạn: {selectedMonthData.pending}
                </p>
              </div>

              <div className="p-4 bg-teal-50/70 rounded-xl border border-teal-200">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-teal-800">
                    Quý {selectedOnTimeQuarter}/{selectedOnTimeYear}
                  </span>
                  <span className="text-[10px] font-semibold text-teal-700">
                    {selectedQuarterData.monthRange}
                  </span>
                </div>
                <div className={`text-2xl font-black mt-1 ${rateTextClass(selectedQuarterData.rate, 'text-slate-500')}`}>
                  {fmtRate(selectedQuarterData.rate)}
                </div>
                <p className="text-[11px] text-slate-700 mt-1 font-medium">
                  {selectedQuarterData.evaluatedDue > 0
                    ? `${selectedQuarterData.onTime}/${selectedQuarterData.evaluatedDue} lượt đến hạn hoàn tất đúng hạn`
                    : 'Chưa có lượt nào đến hạn trong quý'}
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Phiếu đã lập: {selectedQuarterData.completed} &bull; Trễ hạn đã làm: {selectedQuarterData.lateDone} &bull; Quá hạn chưa làm: {selectedQuarterData.overdueOpen} &bull; Chưa đến hạn: {selectedQuarterData.pending}
                </p>
              </div>

              <div className="p-4 bg-blue-50/70 rounded-xl border border-blue-200">
                <span className="text-xs font-semibold text-blue-800">
                  Cả Năm {selectedOnTimeYear}
                </span>
                <div className={`text-2xl font-black mt-1 ${rateTextClass(yearTotal.rate, 'text-slate-500')}`}>
                  {fmtRate(yearTotal.rate)}
                </div>
                <p className="text-[11px] text-slate-700 mt-1 font-medium">
                  {yearTotal.evaluatedDue > 0
                    ? `${yearTotal.onTime}/${yearTotal.evaluatedDue} lượt đến hạn hoàn tất đúng hạn`
                    : 'Chưa có lượt nào đến hạn trong năm'}
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Phiếu đã lập: {yearTotal.completed} &bull; Trễ hạn đã làm: {yearTotal.lateDone} &bull; Quá hạn chưa làm: {yearTotal.overdueOpen} &bull; Chưa đến hạn: {yearTotal.pending}
                </p>
              </div>
            </div>

            {/* Yearly Summary Table */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Tổng Hợp Theo Từng Năm
              </h4>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 border-b border-slate-200 uppercase font-bold text-[10px]">
                      <th className="py-2 px-3">Năm</th>
                      <th className="py-2 px-3 text-right">Đúng Hạn</th>
                      <th className="py-2 px-3 text-right">Trễ Hạn (Đã Làm)</th>
                      <th className="py-2 px-3 text-right">Quá Hạn (Chưa Làm)</th>
                      {showNoDueCol && <th className="py-2 px-3 text-right">Đã Làm (Chưa Có Hạn Gốc)</th>}
                      <th className="py-2 px-3 text-right">Tổng Đánh Giá</th>
                      <th className="py-2 px-3 text-right">Chưa Đến Hạn</th>
                      <th className="py-2 px-3 text-right">Tổng Phiếu</th>
                      <th className="py-2 px-3 text-right">Tỷ Lệ Đúng Hạn</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700 tabular-nums">
                    {yearlySummaries.length === 0 ? (
                      <tr>
                        <td colSpan={showNoDueCol ? 9 : 8} className="py-6 text-center text-slate-500">
                          Chưa có dữ liệu lịch bảo dưỡng hoặc phiếu bảo dưỡng nào.
                        </td>
                      </tr>
                    ) : (
                      <>
                        {yearlySummaries.map(y => {
                          const isSelected = y.year === selectedOnTimeYear;
                          return (
                            <tr
                              key={y.year}
                              onClick={() => setSelectedOnTimeYear(y.year)}
                              className={`cursor-pointer transition ${
                                isSelected ? 'bg-blue-50/70 font-semibold text-slate-900' : 'hover:bg-slate-50'
                              }`}
                            >
                              <td className="py-2 px-3 font-bold text-slate-800">Năm {y.year}</td>
                              <td className="py-2 px-3 text-right text-emerald-700 font-semibold">{y.onTime}</td>
                              <td className="py-2 px-3 text-right text-amber-700">{y.lateDone}</td>
                              <td className={`py-2 px-3 text-right ${y.overdueOpen > 0 ? 'text-rose-700 font-bold' : 'text-slate-400'}`}>{y.overdueOpen}</td>
                              {showNoDueCol && <td className="py-2 px-3 text-right text-slate-600">{y.doneNoDue}</td>}
                              <td className="py-2 px-3 text-right font-semibold">{y.evaluatedDue}</td>
                              <td className="py-2 px-3 text-right text-slate-500">{y.pending}</td>
                              <td className="py-2 px-3 text-right">{y.completed}</td>
                              <td className={`py-2 px-3 text-right font-bold ${rateTextClass(y.rate)}`}>
                                {fmtRate(y.rate)}
                              </td>
                            </tr>
                          );
                        })}
                        <tr className="bg-slate-50 font-bold border-t-2 border-slate-200 text-slate-900">
                          <td className="py-2 px-3">TỔNG TẤT CẢ CÁC NĂM</td>
                          <td className="py-2 px-3 text-right text-emerald-800">{allTimeTotal.onTime}</td>
                          <td className="py-2 px-3 text-right text-amber-800">{allTimeTotal.lateDone}</td>
                          <td className="py-2 px-3 text-right text-rose-800">{allTimeTotal.overdueOpen}</td>
                          {showNoDueCol && <td className="py-2 px-3 text-right">{allTimeTotal.doneNoDue}</td>}
                          <td className="py-2 px-3 text-right">{allTimeTotal.evaluatedDue}</td>
                          <td className="py-2 px-3 text-right">{allTimeTotal.pending}</td>
                          <td className="py-2 px-3 text-right">{allTimeTotal.completed}</td>
                          <td className={`py-2 px-3 text-right ${rateTextClass(allTimeTotal.rate, 'text-slate-500')}`}>
                            {fmtRate(allTimeTotal.rate)}
                          </td>
                        </tr>
                      </>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Quarterly Breakdown Table */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Tổng Hợp Theo Từng Quý — Năm {selectedOnTimeYear}
              </h4>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 border-b border-slate-200 uppercase font-bold text-[10px]">
                      <th className="py-2 px-3">Quý</th>
                      <th className="py-2 px-3">Khoảng Thời Gian</th>
                      <th className="py-2 px-3 text-right">Đúng Hạn</th>
                      <th className="py-2 px-3 text-right">Trễ Hạn (Đã Làm)</th>
                      <th className="py-2 px-3 text-right">Quá Hạn (Chưa Làm)</th>
                      {showNoDueCol && <th className="py-2 px-3 text-right">Đã Làm (Chưa Có Hạn Gốc)</th>}
                      <th className="py-2 px-3 text-right">Tổng Đánh Giá</th>
                      <th className="py-2 px-3 text-right">Chưa Đến Hạn</th>
                      <th className="py-2 px-3 text-right">Tỷ Lệ Đúng Hạn</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700 tabular-nums">
                    {quarters.map(q => {
                      const isSelected = q.quarter === selectedOnTimeQuarter;
                      return (
                        <tr
                          key={q.quarter}
                          onClick={() => setSelectedOnTimeQuarter(q.quarter)}
                          className={`cursor-pointer transition ${
                            isSelected ? 'bg-teal-50/70 font-semibold text-slate-900' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="py-2 px-3 font-bold text-slate-800">{q.label}/{selectedOnTimeYear}</td>
                          <td className="py-2 px-3 text-slate-500">{q.monthRange}</td>
                          <td className={`py-2 px-3 text-right ${q.onTime > 0 ? 'text-emerald-700 font-semibold' : 'text-slate-400'}`}>{q.onTime}</td>
                          <td className={`py-2 px-3 text-right ${q.lateDone > 0 ? 'text-amber-700 font-semibold' : 'text-slate-400'}`}>{q.lateDone}</td>
                          <td className={`py-2 px-3 text-right ${q.overdueOpen > 0 ? 'text-rose-700 font-bold' : 'text-slate-400'}`}>{q.overdueOpen}</td>
                          {showNoDueCol && <td className="py-2 px-3 text-right text-slate-600">{q.doneNoDue}</td>}
                          <td className="py-2 px-3 text-right font-semibold">{q.evaluatedDue}</td>
                          <td className="py-2 px-3 text-right text-slate-500">{q.pending}</td>
                          <td className={`py-2 px-3 text-right font-bold ${rateTextClass(q.rate)}`}>
                            {fmtRate(q.rate)}
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="bg-slate-50 font-bold border-t-2 border-slate-200 text-slate-900">
                      <td className="py-2 px-3" colSpan={2}>TỔNG NĂM {selectedOnTimeYear}</td>
                      <td className="py-2 px-3 text-right text-emerald-800">{yearTotal.onTime}</td>
                      <td className="py-2 px-3 text-right text-amber-800">{yearTotal.lateDone}</td>
                      <td className="py-2 px-3 text-right text-rose-800">{yearTotal.overdueOpen}</td>
                      {showNoDueCol && <td className="py-2 px-3 text-right">{yearTotal.doneNoDue}</td>}
                      <td className="py-2 px-3 text-right">{yearTotal.evaluatedDue}</td>
                      <td className="py-2 px-3 text-right">{yearTotal.pending}</td>
                      <td className={`py-2 px-3 text-right ${rateTextClass(yearTotal.rate, 'text-slate-500')}`}>
                        {fmtRate(yearTotal.rate)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Monthly Breakdown Table */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Chi Tiết Theo Từng Tháng — Năm {selectedOnTimeYear}
              </h4>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 border-b border-slate-200 uppercase font-bold text-[10px]">
                      <th className="py-2 px-3">Tháng</th>
                      <th className="py-2 px-3">Quý</th>
                      <th className="py-2 px-3 text-right">Đúng Hạn</th>
                      <th className="py-2 px-3 text-right">Trễ Hạn (Đã Làm)</th>
                      <th className="py-2 px-3 text-right">Quá Hạn (Chưa Làm)</th>
                      {showNoDueCol && <th className="py-2 px-3 text-right">Đã Làm (Chưa Có Hạn Gốc)</th>}
                      <th className="py-2 px-3 text-right">Tổng Đánh Giá</th>
                      <th className="py-2 px-3 text-right">Chưa Đến Hạn</th>
                      <th className="py-2 px-3 text-right">Tỷ Lệ Đúng Hạn</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700 tabular-nums">
                    {months.map(m => {
                      const isSelected = m.month === selectedOnTimeMonth;
                      const isEmpty = m.totalScheduled === 0;
                      return (
                        <tr
                          key={m.month}
                          onClick={() => {
                            setSelectedOnTimeMonth(m.month);
                            setSelectedOnTimeQuarter(m.quarter);
                          }}
                          className={`cursor-pointer transition ${
                            isSelected
                              ? 'bg-emerald-50/70 font-semibold text-slate-900'
                              : isEmpty
                              ? 'text-slate-400 hover:bg-slate-50'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className={`py-2 px-3 font-semibold ${isSelected ? 'text-emerald-900 font-bold' : !isEmpty ? 'text-slate-800' : 'text-slate-400'}`}>
                            {m.label}/{selectedOnTimeYear}
                          </td>
                          <td className="py-2 px-3">Quý {m.quarter}</td>
                          <td className={`py-2 px-3 text-right ${m.onTime > 0 ? 'text-emerald-700 font-semibold' : 'text-slate-400'}`}>{m.onTime}</td>
                          <td className={`py-2 px-3 text-right ${m.lateDone > 0 ? 'text-amber-700 font-semibold' : 'text-slate-400'}`}>{m.lateDone}</td>
                          <td className={`py-2 px-3 text-right ${m.overdueOpen > 0 ? 'text-rose-700 font-bold' : 'text-slate-400'}`}>{m.overdueOpen}</td>
                          {showNoDueCol && <td className="py-2 px-3 text-right text-slate-600">{m.doneNoDue}</td>}
                          <td className="py-2 px-3 text-right font-semibold">{m.evaluatedDue}</td>
                          <td className="py-2 px-3 text-right text-slate-500">{m.pending}</td>
                          <td className={`py-2 px-3 text-right font-bold ${rateTextClass(m.rate)}`}>
                            {fmtRate(m.rate)}
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="bg-slate-50 font-bold border-t-2 border-slate-200 text-slate-900">
                      <td className="py-2 px-3" colSpan={2}>TỔNG NĂM {selectedOnTimeYear}</td>
                      <td className="py-2 px-3 text-right text-emerald-800">{yearTotal.onTime}</td>
                      <td className="py-2 px-3 text-right text-amber-800">{yearTotal.lateDone}</td>
                      <td className="py-2 px-3 text-right text-rose-800">{yearTotal.overdueOpen}</td>
                      {showNoDueCol && <td className="py-2 px-3 text-right">{yearTotal.doneNoDue}</td>}
                      <td className="py-2 px-3 text-right">{yearTotal.evaluatedDue}</td>
                      <td className="py-2 px-3 text-right">{yearTotal.pending}</td>
                      <td className={`py-2 px-3 text-right ${rateTextClass(yearTotal.rate, 'text-slate-500')}`}>
                        {fmtRate(yearTotal.rate)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Selected Month Detail List */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Chi Tiết Lịch & Phiếu Bảo Dưỡng — Tháng {monthCode}/{selectedOnTimeYear} ({selectedMonthData.items.length})
              </h4>
              {selectedMonthData.items.length === 0 ? (
                <div className="p-4 rounded-lg border border-dashed border-slate-200 text-center text-xs text-slate-500">
                  Không có lịch hoặc phiếu bảo dưỡng nào thuộc Tháng {monthCode}/{selectedOnTimeYear}.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 text-slate-500 border-b border-slate-200 uppercase font-bold text-[10px]">
                        <th className="py-2 px-3">Mã KH</th>
                        <th className="py-2 px-3">Khách Hàng</th>
                        <th className="py-2 px-3">Hạn Bảo Dưỡng</th>
                        <th className="py-2 px-3">Ngày Thực Hiện</th>
                        <th className="py-2 px-3">Mã Phiếu</th>
                        <th className="py-2 px-3">Chênh Lệch</th>
                        <th className="py-2 px-3 text-right">Trạng Thái</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700 tabular-nums">
                      {selectedMonthData.items.map(item => {
                        let statusLabel = '';
                        let statusClass = '';
                        let diffLabel = '—';

                        if (item.status === 'ON_TIME') {
                          statusLabel = 'Đúng hạn';
                          statusClass = 'bg-emerald-50 text-emerald-700 border-emerald-200';
                          diffLabel = item.dayDiff === 0 ? 'Đúng ngày' : `Sớm ${Math.abs(item.dayDiff || 0)} ngày`;
                        } else if (item.status === 'LATE_DONE') {
                          statusLabel = 'Trễ hạn (Đã làm)';
                          statusClass = 'bg-amber-50 text-amber-800 border-amber-200';
                          diffLabel = `Trễ ${item.dayDiff} ngày`;
                        } else if (item.status === 'OVERDUE_OPEN') {
                          statusLabel = 'Quá hạn (Chưa làm)';
                          statusClass = 'bg-rose-50 text-rose-700 border-rose-200';
                          diffLabel = `Quá hạn ${item.dayDiff} ngày`;
                        } else if (item.status === 'DUE_TODAY') {
                          statusLabel = 'Đến hạn hôm nay';
                          statusClass = 'bg-orange-50 text-orange-700 border-orange-200';
                          diffLabel = 'Hôm nay';
                        } else if (item.status === 'UPCOMING') {
                          statusLabel = 'Chưa đến hạn';
                          statusClass = 'bg-slate-100 text-slate-600 border-slate-200';
                          diffLabel = `Còn ${Math.abs(item.dayDiff || 0)} ngày`;
                        } else {
                          statusLabel = 'Đã làm (Chưa có hạn gốc)';
                          statusClass = 'bg-slate-100 text-slate-700 border-slate-200';
                        }

                        return (
                          <tr key={item.key} className="hover:bg-slate-50">
                            <td className="py-2 px-3 font-mono font-bold text-slate-800">{item.customerCode}</td>
                            <td className="py-2 px-3 font-semibold text-slate-900">{item.customerName}</td>
                            <td className="py-2 px-3">{item.dueDate ? formatDateVN(item.dueDate) : '—'}</td>
                            <td className="py-2 px-3">{item.completedDate ? formatDateVN(item.completedDate) : '—'}</td>
                            <td className="py-2 px-3 font-mono text-[11px] text-slate-600">{item.maintenanceCode || '—'}</td>
                            <td className="py-2 px-3 text-slate-600">{diffLabel}</td>
                            <td className="py-2 px-3 text-right">
                              <span className={`font-bold px-2 py-0.5 rounded text-[10px] border ${statusClass}`}>
                                {statusLabel}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Formula & Integrity Notes */}
            <div className="space-y-1 text-[11px] text-slate-500 pt-1 border-t border-slate-100">
              <p>
                Công thức: <strong className="text-slate-700">Tỷ lệ đúng hạn = Đúng hạn ÷ (Đúng hạn + Trễ hạn đã làm + Quá hạn chưa làm) × 100%</strong>. Các lịch chưa đến hạn hoặc đến hạn hôm nay chưa đưa vào mẫu số đánh giá; kỳ chưa có lượt đánh giá hiển thị &ldquo;&mdash;&rdquo;.
              </p>
              {allTimeTotal.doneNoDue > 0 && (
                <p>
                  Có {allTimeTotal.doneNoDue} phiếu bảo dưỡng cũ chưa lưu hạn gốc nên chỉ cộng vào Tổng phiếu, không tự suy đoán đúng/trễ hạn.
                </p>
              )}
              {(undatedCustomersCount > 0 || undatedRecordsCount > 0) && (
                <p className="text-amber-700 font-medium">
                  Không phân bổ được {undatedCustomersCount} lịch khách hàng và {undatedRecordsCount} phiếu do thiếu ngày hợp lệ.
                </p>
              )}
              {(disabledCustomersCount > 0 || disabledRecordsCount > 0) && (
                <p>
                  Đã loại trừ {disabledCustomersCount} hồ sơ khách hàng đang vô hiệu hóa{disabledRecordsCount > 0 ? ` và ${disabledRecordsCount} phiếu liên quan` : ''}.
                </p>
              )}
            </div>
          </div>
        );
      })()}

      {/* 2. OVERDUE MAINTENANCE REPORT */}
      {activeReportTab === 'overdue' && canViewReports && (
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
          <div className="flex justify-between items-center">
            <div>
              <h3 className="font-bold text-slate-800 text-base">Danh Sách Hệ Thống Quá Hạn Bảo Dưỡng</h3>
              <p className="text-xs text-slate-500">Cần liên hệ khách hàng và điều phối kỹ thuật viên ngay</p>
            </div>
            <span className="px-2.5 py-1 bg-rose-100 text-rose-800 font-bold rounded-lg text-xs">
              {overdueList.length} Trạm quá hạn
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-500 border-b border-slate-200 font-bold uppercase text-[10px]">
                  <th className="py-2.5 px-3">Mã KH</th>
                  <th className="py-2.5 px-3">Khách Hàng</th>
                  <th className="py-2.5 px-3">Địa Chỉ & SĐT</th>
                  <th className="py-2.5 px-3">Hạn Bảo Dưỡng</th>
                  <th className="py-2.5 px-3">Số Ngày Quá Hạn</th>
                  <th className="py-2.5 px-3">Công Suất</th>
                  <th className="py-2.5 px-3 text-right">Trạng Thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {overdueList.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-emerald-600 font-semibold">
                      🎉 Tuyệt vời! Hiện tại không có trạm điện mặt trời nào bị quá hạn bảo dưỡng.
                    </td>
                  </tr>
                ) : (
                  overdueList.map(c => (
                    <tr key={c.id} className="hover:bg-rose-50/40">
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-800">{c.customerCode}</td>
                      <td className="py-2.5 px-3 font-bold text-slate-900">{c.customerName}</td>
                      <td className="py-2.5 px-3 text-slate-600">
                        <div>{c.phoneNumber}</div>
                        <div className="text-[10px] text-slate-400 truncate max-w-[200px]">{c.address}</div>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-rose-700">{formatDateVN(c.nextMaintenanceDate)}</td>
                      <td className="py-2.5 px-3">
                        <span className="bg-rose-100 text-rose-800 font-extrabold px-2 py-0.5 rounded text-xs">
                          {c.overdueDays} ngày
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-semibold">{c.totalCapacityKW} KW</td>
                      <td className="py-2.5 px-3 text-right">
                        <span className="bg-rose-50 text-rose-700 font-bold px-2 py-0.5 rounded text-[10px] border border-rose-200">
                          {c.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. TECHNICIAN PERFORMANCE REPORT */}
      {activeReportTab === 'technician' && canViewReports && (
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
          <div>
            <h3 className="font-bold text-slate-800 text-base">Báo Cáo Hiệu Suất Theo Kỹ Thuật Viên</h3>
            <p className="text-xs text-slate-500">Số lượng công trình đã bảo dưỡng & số công trình cần theo dõi</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {Object.entries(techMap).map(([tech, data]) => (
              <div key={tech} className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <div className="font-bold text-slate-800 text-sm">{tech}</div>
                <div className="flex justify-between items-center text-xs pt-1">
                  <span className="text-slate-600">Đã hoàn thành:</span>
                  <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                    {data.done} công trình
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-600">Đang phụ trách / cần làm:</span>
                  <span className="font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
                    {data.inProgress} công trình
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. EQUIPMENT BRANDS REPORT */}
      {activeReportTab === 'brands' && canViewReports && (() => {
        const fmtNum = (v: number) => roundBrandVal(v).toLocaleString('vi-VN', { maximumFractionDigits: 3 });

        const totalInverterCount = brandList.reduce((s, b) => s + brandStats[b].inverters, 0);
        const totalInverterKW = roundBrandVal(brandList.reduce((s, b) => s + brandStats[b].inverterKW, 0));
        const totalBatteryCount = brandList.reduce((s, b) => s + brandStats[b].batteries, 0);
        const totalBatteryKWh = roundBrandVal(brandList.reduce((s, b) => s + brandStats[b].batteryKWh, 0));
        const totalWindCount = brandList.reduce((s, b) => s + brandStats[b].windTurbines, 0);
        const totalWindKW = roundBrandVal(brandList.reduce((s, b) => s + brandStats[b].windKW, 0));
        const totalAllBrandsKW = roundBrandVal(totalInverterKW + totalWindKW);

        // Largest-remainder method in basis points (0.01%) so positive shares sum strictly to 100%
        const shareBpMap: Record<string, number> = {};
        if (totalAllBrandsKW > 0) {
          const items = brandList.map(brand => {
            const exact = (brandStats[brand].totalKW / totalAllBrandsKW) * 10000;
            const floored = Math.floor(exact);
            return { brand, floored, remainder: exact - floored };
          });
          let remaining = 10000 - items.reduce((s, it) => s + it.floored, 0);
          items.forEach(it => { shareBpMap[it.brand] = it.floored; });
          [...items]
            .sort((a, b) => b.remainder - a.remainder)
            .forEach(it => {
              if (remaining > 0 && brandStats[it.brand].totalKW > 0) {
                shareBpMap[it.brand] += 1;
                remaining -= 1;
              }
            });
        }

        const fmtShareBp = (bp: number) => {
          const pct = bp / 100;
          if (Number.isInteger(pct)) return `${pct}%`;
          return `${pct.toFixed(2).replace(/\.?0+$/, '')}%`;
        };

        return (
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
            <div>
              <h3 className="font-bold text-slate-800 text-base">Báo Cáo Thống Kê Theo Hãng Thiết Bị</h3>
              <p className="text-xs text-slate-500">
                {brandList.length > 0
                  ? `Chỉ thống kê ${brandList.length} hãng thực tế đã lắp đặt (Biến tần, Pin lưu trữ, Điện gió): ${brandList.join(', ')}`
                  : 'Chỉ thống kê các hãng biến tần, pin lưu trữ và điện gió thực tế đã lắp đặt cho khách hàng'}
              </p>
            </div>

            {brandList.length > 0 && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs tabular-nums">
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                  <div className="text-[11px] font-semibold text-slate-500">Biến Tần (Inverter)</div>
                  <div className="text-base font-black text-slate-800 mt-0.5">{totalInverterCount} bộ</div>
                  <div className="text-[11px] text-slate-600">{fmtNum(totalInverterKW)} KW</div>
                </div>
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                  <div className="text-[11px] font-semibold text-slate-500">Pin Lưu Trữ</div>
                  <div className="text-base font-black text-slate-800 mt-0.5">{totalBatteryCount} bộ</div>
                  <div className="text-[11px] text-slate-600">{fmtNum(totalBatteryKWh)} KWh</div>
                </div>
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                  <div className="text-[11px] font-semibold text-slate-500">Điện Gió</div>
                  <div className="text-base font-black text-slate-800 mt-0.5">{totalWindCount} bộ</div>
                  <div className="text-[11px] text-slate-600">{fmtNum(totalWindKW)} KW</div>
                </div>
                <div className="p-3 bg-emerald-50/70 rounded-lg border border-emerald-200">
                  <div className="text-[11px] font-semibold text-emerald-800">Tổng Công Suất Phát</div>
                  <div className="text-base font-black text-emerald-700 mt-0.5">{fmtNum(totalAllBrandsKW)} KW</div>
                  <div className="text-[11px] text-emerald-700/80">Biến tần + Điện gió</div>
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-500 border-b border-slate-200 uppercase font-bold text-[10px]">
                    <th className="py-2.5 px-3">Hãng Thiết Bị</th>
                    <th className="py-2.5 px-3 text-right">Biến Tần (Inverter)</th>
                    <th className="py-2.5 px-3 text-right">Pin Lưu Trữ</th>
                    <th className="py-2.5 px-3 text-right">Điện Gió</th>
                    <th className="py-2.5 px-3 text-right">Tổng Công Suất (KW)</th>
                    <th className="py-2.5 px-3 text-right">Thị Phần (KW)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700 tabular-nums">
                  {brandList.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500 font-medium">
                        Chưa có dữ liệu hãng biến tần, pin lưu trữ hoặc điện gió nào đã lắp đặt cho khách hàng.
                      </td>
                    </tr>
                  ) : (
                    <>
                      {brandList.map(brand => {
                        const data = brandStats[brand];
                        const shareStr = totalAllBrandsKW > 0 ? fmtShareBp(shareBpMap[brand] || 0) : '0%';
                        return (
                          <tr key={brand} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3 font-bold text-slate-800">{brand}</td>
                            <td className="py-2.5 px-3 text-right">
                              <div className={`font-semibold ${data.inverters > 0 ? 'text-slate-800' : 'text-slate-400 font-normal'}`}>
                                {data.inverters} bộ
                              </div>
                              {data.inverters > 0 && (
                                <div className="text-[10px] text-slate-500">{fmtNum(data.inverterKW)} KW</div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <div className={`font-semibold ${data.batteries > 0 ? 'text-slate-800' : 'text-slate-400 font-normal'}`}>
                                {data.batteries} bộ
                              </div>
                              {data.batteries > 0 && (
                                <div className="text-[10px] text-slate-500">{fmtNum(data.batteryKWh)} KWh</div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <div className={`font-semibold ${data.windTurbines > 0 ? 'text-slate-800' : 'text-slate-400 font-normal'}`}>
                                {data.windTurbines} bộ
                              </div>
                              {data.windTurbines > 0 && (
                                <div className="text-[10px] text-slate-500">{fmtNum(data.windKW)} KW</div>
                              )}
                            </td>
                            <td className={`py-2.5 px-3 text-right font-black ${data.totalKW > 0 ? 'text-emerald-800' : 'text-slate-400 font-semibold'}`}>
                              {fmtNum(data.totalKW)} KW
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <span className="font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                                {shareStr}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                      {/* Tổng cộng footer */}
                      <tr className="bg-slate-50/80 font-bold border-t-2 border-slate-200">
                        <td className="py-2.5 px-3 text-slate-900">TỔNG CỘNG</td>
                        <td className="py-2.5 px-3 text-right text-slate-800">
                          <div>{totalInverterCount} bộ</div>
                          <div className="text-[10px] font-semibold text-slate-500">{fmtNum(totalInverterKW)} KW</div>
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-800">
                          <div>{totalBatteryCount} bộ</div>
                          <div className="text-[10px] font-semibold text-slate-500">{fmtNum(totalBatteryKWh)} KWh</div>
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-800">
                          <div>{totalWindCount} bộ</div>
                          <div className="text-[10px] font-semibold text-slate-500">{fmtNum(totalWindKW)} KW</div>
                        </td>
                        <td className="py-2.5 px-3 text-right text-emerald-900 font-extrabold">
                          {fmtNum(totalAllBrandsKW)} KW
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <span className="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded text-[11px] font-black">
                            {totalAllBrandsKW > 0 ? '100%' : '0%'}
                          </span>
                        </td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>

            <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-100">
              Tổng công suất (KW) = Biến tần (KW) + Điện gió (KW). Pin lưu trữ tính riêng theo dung lượng (KWh).
              {disabledCustomersForBrandsCount > 0 && ` Đã loại trừ ${disabledCustomersForBrandsCount} hồ sơ khách hàng đang vô hiệu hóa.`}
            </p>
          </div>
        );
      })()}

      {/* 5. WARRANTY REPORT */}
      {activeReportTab === 'warranty' && canViewReports && (
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
          <div>
            <h3 className="font-bold text-slate-800 text-base">Báo Cáo Tình Trạng Bảo Hành Hệ Thống</h3>
            <p className="text-xs text-slate-500">Còn bảo hành, sắp hết bảo hành (&le; 90 ngày) và hết bảo hành</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200">
              <span className="text-xs font-semibold text-emerald-800">Còn Bảo Hành Tiêu Chuẩn</span>
              <div className="text-2xl font-black text-emerald-900 mt-1">{inWarranty.length} Hệ thống</div>
            </div>
            <div className="p-4 bg-amber-50 rounded-xl border border-amber-200">
              <span className="text-xs font-semibold text-amber-800">Sắp Hết Bảo Hành (&le; 90 ngày)</span>
              <div className="text-2xl font-black text-amber-900 mt-1">{expiringWarranty.length} Hệ thống</div>
            </div>
            <div className="p-4 bg-rose-50 rounded-xl border border-rose-200">
              <span className="text-xs font-semibold text-rose-800">Đã Hết Thời Gian Bảo Hành</span>
              <div className="text-2xl font-black text-rose-900 mt-1">{expiredWarranty.length} Hệ thống</div>
            </div>
          </div>
        </div>
      )}

      {/* 6. INSTALLED CAPACITY REPORT */}
      {activeReportTab === 'capacity' && canViewReports && (() => {
        const currentYear = now.getFullYear();
        const currentMonth = now.getMonth() + 1;
        const currentQuarter = Math.ceil(currentMonth / 3);
        const isCurrentPeriod =
          selectedCapacityYear === currentYear &&
          selectedCapacityMonth === currentMonth &&
          selectedCapacityQuarter === currentQuarter;

        const fmtVal = (v: number) =>
          (Math.round((v + Number.EPSILON) * 1000) / 1000).toLocaleString('vi-VN', {
            maximumFractionDigits: 3,
          });

        const fmtShare = (part: number, total: number) => {
          if (total <= 0) return '0%';
          const pct = Math.round((part / total) * 1000) / 10;
          return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
        };

        const {
          cumulative,
          priorYears,
          futureYears,
          undated,
          disabledCount,
          months,
          quarters,
          yearTotal,
          selectedMonthData,
          selectedQuarterData,
          availableYears,
          hasWindCapacity,
          endOfYearCumulativeKW,
        } = capacityReport;

        const monthCode = String(selectedCapacityMonth).padStart(2, '0');

        return (
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-800 text-base">Báo Cáo Tổng Công Suất Đã Lắp Đặt</h3>
                <p className="text-xs text-slate-500">
                  Tính trực tiếp từ dữ liệu công trình đang hoạt động theo ngày bàn giao (Inverter{hasWindCapacity ? ' + Điện gió' : ''})
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="flex items-center gap-1.5 text-slate-600 font-semibold">
                  <span>Tháng</span>
                  <select
                    value={selectedCapacityMonth}
                    onChange={(e) => {
                      const m = Number(e.target.value);
                      setSelectedCapacityMonth(m);
                      setSelectedCapacityQuarter(Math.ceil(m / 3));
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {Array.from({ length: 12 }, (_, i) => i + 1).map(m => (
                      <option key={m} value={m}>
                        Tháng {String(m).padStart(2, '0')}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-1.5 text-slate-600 font-semibold">
                  <span>Quý</span>
                  <select
                    value={selectedCapacityQuarter}
                    onChange={(e) => setSelectedCapacityQuarter(Number(e.target.value))}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {[1, 2, 3, 4].map(q => (
                      <option key={q} value={q}>
                        Quý {q}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-1.5 text-slate-600 font-semibold">
                  <span>Năm</span>
                  <select
                    value={selectedCapacityYear}
                    onChange={(e) => setSelectedCapacityYear(Number(e.target.value))}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {availableYears.map(y => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </label>

                {!isCurrentPeriod && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCapacityYear(currentYear);
                      setSelectedCapacityMonth(currentMonth);
                      setSelectedCapacityQuarter(currentQuarter);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-semibold transition"
                  >
                    Về kỳ hiện tại
                  </button>
                )}
              </div>
            </div>

            {/* 3 Primary KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-600 font-semibold">
                    Công Suất Tháng {monthCode}/{selectedCapacityYear}
                  </span>
                  {selectedCapacityYear === currentYear && selectedCapacityMonth === currentMonth && (
                    <span className="text-[10px] font-semibold text-emerald-700">Tháng này</span>
                  )}
                </div>
                <div className="text-2xl font-black text-slate-800 mt-1 tabular-nums">
                  {fmtVal(selectedMonthData.totalKW)} KW
                </div>
                <p className="text-[11px] text-slate-600 mt-1 font-medium">
                  {selectedMonthData.count} công trình
                  {hasWindCapacity && selectedMonthData.totalKW > 0 && (
                    <> &bull; Inverter {fmtVal(selectedMonthData.invKW)} KW &bull; Gió {fmtVal(selectedMonthData.windKW)} KW</>
                  )}
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Tấm pin: {fmtVal(selectedMonthData.panelKWp)} kWp &bull; Lưu trữ: {fmtVal(selectedMonthData.batteryKWh)} KWh
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-600 font-semibold">
                    Công Suất Quý {selectedCapacityQuarter}/{selectedCapacityYear}
                  </span>
                  <span className="text-[10px] font-semibold text-slate-500">
                    {selectedQuarterData.monthRange}
                  </span>
                </div>
                <div className="text-2xl font-black text-slate-800 mt-1 tabular-nums">
                  {fmtVal(selectedQuarterData.totalKW)} KW
                </div>
                <p className="text-[11px] text-slate-600 mt-1 font-medium">
                  {selectedQuarterData.count} công trình
                  {hasWindCapacity && selectedQuarterData.totalKW > 0 && (
                    <> &bull; Inverter {fmtVal(selectedQuarterData.invKW)} KW &bull; Gió {fmtVal(selectedQuarterData.windKW)} KW</>
                  )}
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Tấm pin: {fmtVal(selectedQuarterData.panelKWp)} kWp &bull; Lưu trữ: {fmtVal(selectedQuarterData.batteryKWh)} KWh
                </p>
              </div>

              <div className="p-4 bg-emerald-50/70 rounded-xl border border-emerald-200">
                <span className="text-xs text-emerald-800 font-semibold">Lũy Kế Toàn Hệ Thống 3TGE</span>
                <div className="text-2xl font-black text-emerald-700 mt-1 tabular-nums">
                  {fmtVal(cumulative.totalKW)} KW
                </div>
                <p className="text-[11px] text-emerald-800 mt-1 font-medium">
                  {cumulative.count} công trình đang hoạt động
                  {hasWindCapacity && (
                    <> &bull; Inverter {fmtVal(cumulative.invKW)} KW &bull; Gió {fmtVal(cumulative.windKW)} KW</>
                  )}
                </p>
                <p className="text-[10px] text-emerald-700/80 mt-0.5">
                  Tấm pin: {fmtVal(cumulative.panelKWp)} kWp &bull; Lưu trữ: {fmtVal(cumulative.batteryKWh)} KWh
                </p>
              </div>
            </div>

            {/* Quarterly Breakdown Table */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Tổng Hợp Công Suất Theo Quý — Năm {selectedCapacityYear}
              </h4>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 border-b border-slate-200 uppercase font-bold text-[10px]">
                      <th className="py-2 px-3">Quý</th>
                      <th className="py-2 px-3">Khoảng Thời Gian</th>
                      <th className="py-2 px-3 text-right">Số Công Trình</th>
                      <th className="py-2 px-3 text-right">Inverter (KW)</th>
                      {hasWindCapacity && <th className="py-2 px-3 text-right">Điện Gió (KW)</th>}
                      <th className="py-2 px-3 text-right">Tổng Công Suất (KW)</th>
                      <th className="py-2 px-3 text-right">Tỷ Trọng Năm</th>
                      <th className="py-2 px-3 text-right">Lũy Kế Đến Hết Quý</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700 tabular-nums">
                    {quarters.map(q => {
                      const isSelected = q.quarter === selectedCapacityQuarter;
                      return (
                        <tr
                          key={q.quarter}
                          onClick={() => setSelectedCapacityQuarter(q.quarter)}
                          className={`cursor-pointer transition ${
                            isSelected ? 'bg-emerald-50/70 font-semibold text-slate-900' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="py-2 px-3 font-bold text-slate-800">{q.label}/{selectedCapacityYear}</td>
                          <td className="py-2 px-3 text-slate-500">{q.monthRange}</td>
                          <td className="py-2 px-3 text-right">{q.count}</td>
                          <td className="py-2 px-3 text-right">{fmtVal(q.invKW)}</td>
                          {hasWindCapacity && <td className="py-2 px-3 text-right">{fmtVal(q.windKW)}</td>}
                          <td className="py-2 px-3 text-right font-bold text-emerald-800">{fmtVal(q.totalKW)} KW</td>
                          <td className="py-2 px-3 text-right text-slate-600">{fmtShare(q.totalKW, yearTotal.totalKW)}</td>
                          <td className="py-2 px-3 text-right font-semibold text-slate-800">{fmtVal(q.cumulativeKW)} KW</td>
                        </tr>
                      );
                    })}
                    <tr className="bg-slate-50 font-bold border-t-2 border-slate-200 text-slate-900">
                      <td className="py-2 px-3" colSpan={2}>TỔNG NĂM {selectedCapacityYear}</td>
                      <td className="py-2 px-3 text-right">{yearTotal.count}</td>
                      <td className="py-2 px-3 text-right">{fmtVal(yearTotal.invKW)}</td>
                      {hasWindCapacity && <td className="py-2 px-3 text-right">{fmtVal(yearTotal.windKW)}</td>}
                      <td className="py-2 px-3 text-right text-emerald-900">{fmtVal(yearTotal.totalKW)} KW</td>
                      <td className="py-2 px-3 text-right">{yearTotal.totalKW > 0 ? '100%' : '0%'}</td>
                      <td className="py-2 px-3 text-right">{fmtVal(endOfYearCumulativeKW)} KW</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Monthly Breakdown Table */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Chi Tiết Công Suất Theo Tháng — Năm {selectedCapacityYear}
              </h4>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 border-b border-slate-200 uppercase font-bold text-[10px]">
                      <th className="py-2 px-3">Tháng</th>
                      <th className="py-2 px-3">Quý</th>
                      <th className="py-2 px-3 text-right">Số Công Trình</th>
                      <th className="py-2 px-3 text-right">Inverter (KW)</th>
                      {hasWindCapacity && <th className="py-2 px-3 text-right">Điện Gió (KW)</th>}
                      <th className="py-2 px-3 text-right">Tổng Công Suất (KW)</th>
                      <th className="py-2 px-3 text-right">Tỷ Trọng Năm</th>
                      <th className="py-2 px-3 text-right">Lũy Kế</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700 tabular-nums">
                    {priorYears.count > 0 && (
                      <tr className="bg-slate-50/70 text-slate-600 italic">
                        <td className="py-2 px-3" colSpan={2}>Lũy kế trước năm {selectedCapacityYear}</td>
                        <td className="py-2 px-3 text-right">{priorYears.count}</td>
                        <td className="py-2 px-3 text-right">{fmtVal(priorYears.invKW)}</td>
                        {hasWindCapacity && <td className="py-2 px-3 text-right">{fmtVal(priorYears.windKW)}</td>}
                        <td className="py-2 px-3 text-right">{fmtVal(priorYears.totalKW)} KW</td>
                        <td className="py-2 px-3 text-right">&mdash;</td>
                        <td className="py-2 px-3 text-right font-semibold">{fmtVal(priorYears.totalKW)} KW</td>
                      </tr>
                    )}
                    {months.map(m => {
                      const isSelected = m.month === selectedCapacityMonth;
                      return (
                        <tr
                          key={m.month}
                          onClick={() => {
                            setSelectedCapacityMonth(m.month);
                            setSelectedCapacityQuarter(m.quarter);
                          }}
                          className={`cursor-pointer transition ${
                            isSelected
                              ? 'bg-emerald-50/70 font-semibold text-slate-900'
                              : m.count === 0
                              ? 'text-slate-400 hover:bg-slate-50'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className={`py-2 px-3 font-semibold ${isSelected ? 'text-emerald-900 font-bold' : m.count > 0 ? 'text-slate-800' : 'text-slate-400'}`}>
                            {m.label}/{selectedCapacityYear}
                          </td>
                          <td className="py-2 px-3">Quý {m.quarter}</td>
                          <td className="py-2 px-3 text-right">{m.count}</td>
                          <td className="py-2 px-3 text-right">{fmtVal(m.invKW)}</td>
                          {hasWindCapacity && <td className="py-2 px-3 text-right">{fmtVal(m.windKW)}</td>}
                          <td className={`py-2 px-3 text-right font-bold ${m.totalKW > 0 ? 'text-emerald-800' : 'text-slate-400 font-normal'}`}>
                            {fmtVal(m.totalKW)} KW
                          </td>
                          <td className="py-2 px-3 text-right">{fmtShare(m.totalKW, yearTotal.totalKW)}</td>
                          <td className={`py-2 px-3 text-right ${m.cumulativeKW > 0 ? 'text-slate-800 font-semibold' : 'text-slate-400'}`}>
                            {fmtVal(m.cumulativeKW)} KW
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="bg-slate-50 font-bold border-t-2 border-slate-200 text-slate-900">
                      <td className="py-2 px-3" colSpan={2}>TỔNG NĂM {selectedCapacityYear}</td>
                      <td className="py-2 px-3 text-right">{yearTotal.count}</td>
                      <td className="py-2 px-3 text-right">{fmtVal(yearTotal.invKW)}</td>
                      {hasWindCapacity && <td className="py-2 px-3 text-right">{fmtVal(yearTotal.windKW)}</td>}
                      <td className="py-2 px-3 text-right text-emerald-900">{fmtVal(yearTotal.totalKW)} KW</td>
                      <td className="py-2 px-3 text-right">{yearTotal.totalKW > 0 ? '100%' : '0%'}</td>
                      <td className="py-2 px-3 text-right">{fmtVal(endOfYearCumulativeKW)} KW</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Selected Month Customer Breakdown for Direct Verification */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Danh Sách Công Trình Bàn Giao — Tháng {monthCode}/{selectedCapacityYear} ({selectedMonthData.count})
              </h4>
              {selectedMonthData.customers.length === 0 ? (
                <div className="p-4 rounded-lg border border-dashed border-slate-200 text-center text-xs text-slate-500">
                  Không có công trình nào được bàn giao trong Tháng {monthCode}/{selectedCapacityYear}.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 text-slate-500 border-b border-slate-200 uppercase font-bold text-[10px]">
                        <th className="py-2 px-3">Mã KH</th>
                        <th className="py-2 px-3">Khách Hàng</th>
                        <th className="py-2 px-3">Ngày Bàn Giao</th>
                        <th className="py-2 px-3 text-right">Inverter (KW)</th>
                        {hasWindCapacity && <th className="py-2 px-3 text-right">Điện Gió (KW)</th>}
                        <th className="py-2 px-3 text-right">Tổng Công Suất (KW)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700 tabular-nums">
                      {selectedMonthData.customers.map(row => (
                        <tr key={row.id} className="hover:bg-slate-50">
                          <td className="py-2 px-3 font-mono font-bold text-slate-800">{row.customerCode}</td>
                          <td className="py-2 px-3 font-semibold text-slate-900">{row.customerName}</td>
                          <td className="py-2 px-3 text-slate-600">{formatDateVN(row.handoverDate)}</td>
                          <td className="py-2 px-3 text-right">{fmtVal(row.invKW)}</td>
                          {hasWindCapacity && <td className="py-2 px-3 text-right">{fmtVal(row.windKW)}</td>}
                          <td className="py-2 px-3 text-right font-bold text-emerald-800">{fmtVal(row.totalKW)} KW</td>
                        </tr>
                      ))}
                      <tr className="bg-slate-50 font-bold border-t border-slate-200 text-slate-900">
                        <td className="py-2 px-3" colSpan={3}>CỘNG THÁNG {monthCode}/{selectedCapacityYear}</td>
                        <td className="py-2 px-3 text-right">{fmtVal(selectedMonthData.invKW)}</td>
                        {hasWindCapacity && <td className="py-2 px-3 text-right">{fmtVal(selectedMonthData.windKW)}</td>}
                        <td className="py-2 px-3 text-right text-emerald-900">{fmtVal(selectedMonthData.totalKW)} KW</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Conditional Data Integrity Notes */}
            {(undated.count > 0 || futureYears.count > 0 || disabledCount > 0) && (
              <div className="space-y-1 text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                {undated.count > 0 && (
                  <p className="text-amber-700 font-medium">
                    Có {undated.count} công trình ({fmtVal(undated.totalKW)} KW) chưa có ngày bàn giao hợp lệ nên được tính vào Lũy kế toàn hệ thống nhưng chưa phân bổ vào tháng/quý.
                  </p>
                )}
                {futureYears.count > 0 && (
                  <p>
                    Có {futureYears.count} công trình ({fmtVal(futureYears.totalKW)} KW) có ngày bàn giao sau năm {selectedCapacityYear} đã được cộng trong Lũy kế toàn hệ thống.
                  </p>
                )}
                {disabledCount > 0 && (
                  <p>
                    Đã loại trừ {disabledCount} hồ sơ khách hàng đang ở trạng thái vô hiệu hóa.
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* 7. MONTHLY INVOICE & CO/CQ DOCUMENTS STATS REPORT */}
      {activeReportTab === 'documents' && canViewPdf && (
        <MonthlyDocumentStatsReport />
      )}
    </div>
  );
};
