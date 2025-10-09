"use client";

import React from "react";
import { rpcAdapter } from "@/lib/rpc-adapter";
import type {
  LoadRecordsAllResult,
  LoadRecordsResult,
  StatusRecord,
} from "@/lib/rpc-types";
import { formatDateTime } from "@/lib/utils";
import {
  Cpu,
  HardDrive,
  MemoryStick,
  Thermometer,
  Activity,
} from "lucide-react";

export type LoadType = "cpu" | "load" | "ram" | "swap" | "temp" | "disk";

interface ServerLoadChartProps {
  serverId: string;
  active: boolean;
  hours?: number;
  className?: string;
  showTypeSelector?: boolean;
  defaultLoadType?: LoadType;
}

interface LoadHistoryPoint {
  time: string;
  value: number;
}

function extractStatusRecords(
  response: LoadRecordsResult | LoadRecordsAllResult,
  serverId: string
): StatusRecord[] {
  if (!response) return [];

  const { records } = response;

  if (Array.isArray(records)) {
    return records;
  }

  if (records && typeof records === "object") {
    const fromMap = records[serverId];
    return Array.isArray(fromMap) ? fromMap : [];
  }

  return [];
}

const CHART_WIDTH = 280;
const CHART_HEIGHT = 72;

const TIME_RANGE_PRESETS = [
  { hours: 1, label: "1H" },
  { hours: 6, label: "6H" },
  { hours: 12, label: "12H" },
  { hours: 24, label: "1D" },
  { hours: 72, label: "3D" },
] as const;

const clampPercent = (value: number): number => {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
};

const ratioToPercent = (used: number, total: number): number | null => {
  if (!Number.isFinite(used) || !Number.isFinite(total) || total <= 0) {
    return null;
  }
  return (used / total) * 100;
};

type LoadTypeConfig = {
  label: string;
  color: string;
  icon: React.ReactNode;
  computePercent: (record: StatusRecord) => number | null;
};

const LOAD_TYPE_CONFIG: Record<LoadType, LoadTypeConfig> = {
  cpu: {
    label: "CPU",
    color: "text-blue-500",
    icon: <Cpu className="h-3 w-3" />,
    computePercent: (record) =>
      Number.isFinite(record.cpu) ? clampPercent(record.cpu) : null,
  },
  load: {
    label: "负载",
    color: "text-orange-500",
    icon: <Activity className="h-3 w-3" />,
    computePercent: (record) =>
      Number.isFinite(record.load) ? clampPercent(record.load * 100) : null,
  },
  ram: {
    label: "内存",
    color: "text-green-500",
    icon: <MemoryStick className="h-3 w-3" />,
    computePercent: (record) => {
      const percent = ratioToPercent(record.ram, record.ram_total);
      return percent == null ? null : clampPercent(percent);
    },
  },
  swap: {
    label: "SWAP",
    color: "text-purple-500",
    icon: <MemoryStick className="h-3 w-3" />,
    computePercent: (record) => {
      const percent = ratioToPercent(record.swap, record.swap_total);
      return percent == null ? null : clampPercent(percent);
    },
  },
  temp: {
    label: "温度",
    color: "text-red-500",
    icon: <Thermometer className="h-3 w-3" />,
    computePercent: (record) => {
      if (!Number.isFinite(record.temp) || record.temp <= 0) {
        return null;
      }
      return clampPercent(record.temp);
    },
  },
  disk: {
    label: "磁盘",
    color: "text-yellow-500",
    icon: <HardDrive className="h-3 w-3" />,
    computePercent: (record) => {
      const percent = ratioToPercent(record.disk, record.disk_total);
      return percent == null ? null : clampPercent(percent);
    },
  },
};

const LOAD_TYPE_ORDER: LoadType[] = [
  "cpu",
  "ram",
  "swap",
  "disk",
  "load",
  "temp",
];

// 简单的内存级别缓存：按 服务器 + 小时 缓存原始记录与按需计算的曲线
type SeriesCache = Partial<Record<LoadType, LoadHistoryPoint[]>>;
type HoursCacheEntry = {
  records: StatusRecord[];
  availableTypes: LoadType[];
  seriesByType: SeriesCache;
};
const loadCache: Map<string, Map<number, HoursCacheEntry>> = new Map();

const createEmptySeriesMap = (): Record<LoadType, LoadHistoryPoint[]> => {
  return LOAD_TYPE_ORDER.reduce((acc, type) => {
    acc[type] = [];
    return acc;
  }, {} as Record<LoadType, LoadHistoryPoint[]>);
};

function computeSeriesForType(
  type: LoadType,
  records: StatusRecord[]
): LoadHistoryPoint[] {
  const config = LOAD_TYPE_CONFIG[type];
  const points: LoadHistoryPoint[] = [];
  for (const record of records) {
    const percent = config.computePercent(record);
    if (percent == null) continue;
    points.push({ time: record.time, value: clampPercent(percent) });
  }
  return points;
}

function deriveAvailableTypes(records: StatusRecord[]): LoadType[] {
  const available: LoadType[] = [];
  for (const type of LOAD_TYPE_ORDER) {
    const config = LOAD_TYPE_CONFIG[type];
    // 仅需找到任意一个有效点即可判定可用，尽量早停
    let found = false;
    for (const record of records) {
      const percent = config.computePercent(record);
      if (percent != null) {
        found = true;
        break;
      }
    }
    if (found) available.push(type);
  }
  return available;
}

export const ServerLoadChart: React.FC<ServerLoadChartProps> = ({
  serverId,
  active,
  hours: initialHours = 6,
  className,
  showTypeSelector = true,
  defaultLoadType = "cpu",
}) => {
  const [seriesByType, setSeriesByType] =
    React.useState<Record<LoadType, LoadHistoryPoint[]>>(createEmptySeriesMap);
  const [availableLoadTypes, setAvailableLoadTypes] = React.useState<
    LoadType[]
  >([]);
  const [isLoading, setIsLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [selectedLoadType, setSelectedLoadType] =
    React.useState<LoadType>(defaultLoadType);
  const [selectedHours, setSelectedHours] =
    React.useState<number>(initialHours);

  const hasRequestedRef = React.useRef(false);
  const isFetchingRef = React.useRef(false);

  const resetSeriesState = React.useCallback(() => {
    setSeriesByType(createEmptySeriesMap());
    setAvailableLoadTypes([]);
    setError(null);
    setIsLoading(false);
    hasRequestedRef.current = false;
    isFetchingRef.current = false;
  }, []);

  const fetchRecords = React.useCallback(
    async (force = false): Promise<void> => {
      if (!serverId) return;
      if (isFetchingRef.current && !force) return;

      try {
        isFetchingRef.current = true;
        setIsLoading(true);
        setError(null);

        // 命中缓存则直接使用（避免重复网络与计算）
        const serverCache = loadCache.get(serverId);
        const cacheEntry = serverCache?.get(selectedHours);

        if (cacheEntry && cacheEntry.records.length > 0 && !force) {
          const nextAvailableTypes = cacheEntry.availableTypes;
          setAvailableLoadTypes(nextAvailableTypes);

          // 确保当前选择的曲线已计算
          const cachedSeries = cacheEntry.seriesByType[selectedLoadType];
          let ensuredSeries = cachedSeries;
          if (!ensuredSeries) {
            ensuredSeries = computeSeriesForType(
              selectedLoadType,
              cacheEntry.records
            );
            cacheEntry.seriesByType[selectedLoadType] = ensuredSeries;
          }
          setSeriesByType({
            ...createEmptySeriesMap(),
            [selectedLoadType]: ensuredSeries,
          });

          setSelectedLoadType((previous) => {
            if (nextAvailableTypes.length === 0) return previous;
            if (nextAvailableTypes.includes(previous)) return previous;
            if (nextAvailableTypes.includes(defaultLoadType))
              return defaultLoadType;
            return nextAvailableTypes[0];
          });
        } else {
          const response = (await rpcAdapter.getRecords({
            type: "load",
            uuid: serverId,
            hours: selectedHours,
            load_type: "all",
            maxCount: 512,
          })) as LoadRecordsResult | LoadRecordsAllResult;

          const records = extractStatusRecords(response, serverId);
          const sortedRecords = [...records].sort(
            (a, b) => new Date(a.time).getTime() - new Date(b.time).getTime()
          );

          const nextAvailableTypes = deriveAvailableTypes(sortedRecords);

          // 初始化/写入缓存（不预计算所有曲线，只在需要时计算）
          const byHours = serverCache ?? new Map<number, HoursCacheEntry>();
          const newEntry: HoursCacheEntry = {
            records: sortedRecords,
            availableTypes: nextAvailableTypes,
            seriesByType: {},
          };
          byHours.set(selectedHours, newEntry);
          if (!serverCache) loadCache.set(serverId, byHours);

          // 计算当前选中指标曲线并设置
          const ensuredSeries = nextAvailableTypes.includes(selectedLoadType)
            ? computeSeriesForType(selectedLoadType, sortedRecords)
            : [];
          newEntry.seriesByType[selectedLoadType] = ensuredSeries;

          setAvailableLoadTypes(nextAvailableTypes);
          setSeriesByType({
            ...createEmptySeriesMap(),
            [selectedLoadType]: ensuredSeries,
          });
          setSelectedLoadType((previous) => {
            if (nextAvailableTypes.length === 0) return previous;
            if (nextAvailableTypes.includes(previous)) return previous;
            if (nextAvailableTypes.includes(defaultLoadType))
              return defaultLoadType;
            return nextAvailableTypes[0];
          });
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to fetch load history";
        setError(message);
      } finally {
        isFetchingRef.current = false;
        setIsLoading(false);
      }
    },
    [serverId, selectedHours, defaultLoadType, selectedLoadType]
  );

  React.useEffect(() => {
    resetSeriesState();
  }, [serverId, selectedHours, resetSeriesState]);

  React.useEffect(() => {
    setSelectedHours(initialHours);
  }, [initialHours]);

  React.useEffect(() => {
    setSelectedLoadType(defaultLoadType);
  }, [defaultLoadType, serverId]);

  React.useEffect(() => {
    if (!active || !serverId) return;
    if (hasRequestedRef.current) return;

    hasRequestedRef.current = true;
    void fetchRecords();
  }, [active, serverId, fetchRecords]);

  // 负载类型切换处理（按需计算并缓存）
  const handleLoadTypeChange = React.useCallback(
    (newLoadType: LoadType) => {
      setSelectedLoadType(newLoadType);

      const serverCache = loadCache.get(serverId);
      const cacheEntry = serverCache?.get(selectedHours);
      if (!cacheEntry) return;

      const cachedSeries = cacheEntry.seriesByType[newLoadType];
      if (cachedSeries) {
        setSeriesByType({
          ...createEmptySeriesMap(),
          [newLoadType]: cachedSeries,
        });
        return;
      }

      const computed = computeSeriesForType(newLoadType, cacheEntry.records);
      cacheEntry.seriesByType[newLoadType] = computed;
      // 若该类型此前未标记为可用但现在有数据，则补充
      if (computed.length && !cacheEntry.availableTypes.includes(newLoadType)) {
        cacheEntry.availableTypes = [...cacheEntry.availableTypes, newLoadType];
        setAvailableLoadTypes(cacheEntry.availableTypes);
      }
      setSeriesByType({ ...createEmptySeriesMap(), [newLoadType]: computed });
    },
    [serverId, selectedHours]
  );

  const seriesForSelectedType = React.useMemo(
    () => seriesByType[selectedLoadType] ?? [],
    [seriesByType, selectedLoadType]
  );

  const polylinePoints = React.useMemo(() => {
    if (!seriesForSelectedType.length) return "";
    const step =
      seriesForSelectedType.length > 1
        ? CHART_WIDTH / (seriesForSelectedType.length - 1)
        : 0;

    return seriesForSelectedType
      .map((point, index) => {
        const normalized = clampPercent(point.value) / 100;
        const x = step * index;
        const y = CHART_HEIGHT - normalized * CHART_HEIGHT;
        return `${x.toFixed(2)},${y.toFixed(2)}`;
      })
      .join(" ");
  }, [seriesForSelectedType]);

  const lastPoint = React.useMemo(() => {
    if (!seriesForSelectedType.length) return null;
    return seriesForSelectedType[seriesForSelectedType.length - 1];
  }, [seriesForSelectedType]);

  const lastValueLabel = React.useMemo(() => {
    if (!lastPoint) return "";
    return `${clampPercent(lastPoint.value).toFixed(1)}%`;
  }, [lastPoint]);

  const lastUpdatedLabel = React.useMemo(() => {
    if (!lastPoint) return "";
    const timestamp = new Date(lastPoint.time).getTime();
    if (!Number.isFinite(timestamp)) {
      return "";
    }
    return formatDateTime(timestamp);
  }, [lastPoint]);

  const handleRetry = React.useCallback(() => {
    hasRequestedRef.current = true;
    void fetchRecords(true);
  }, [fetchRecords]);

  const handleHoursChange = React.useCallback(
    (hoursValue: number) => {
      if (hoursValue === selectedHours) return;
      setSelectedHours(hoursValue);
    },
    [selectedHours]
  );

  const hasAvailableCategories = availableLoadTypes.length > 0;
  const selectedConfig = hasAvailableCategories
    ? LOAD_TYPE_CONFIG[selectedLoadType]
    : null;
  const selectedLabel = selectedConfig?.label ?? "历史指标";
  const hasAvailableData = seriesForSelectedType.length > 0;

  const baseContainerClass =
    "p-3 rounded-lg border border-border/50 bg-background/80 shadow-sm";
  const containerClassName = className
    ? `${baseContainerClass} ${className}`
    : `mt-3 ${baseContainerClass}`;

  return (
    <div className={containerClassName}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {selectedConfig ? (
            <>
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full bg-secondary/40 ${selectedConfig.color}`}
              >
                {selectedConfig.icon}
              </span>
              <span className="text-sm font-semibold text-foreground">
                {selectedConfig.label}
              </span>
            </>
          ) : (
            <span className="text-sm font-semibold text-muted-foreground">
              历史指标
            </span>
          )}
        </div>
        {lastValueLabel ? (
          <span
            className="font-mono text-xs font-semibold text-foreground"
            suppressHydrationWarning
          >
            {lastValueLabel}
          </span>
        ) : null}
      </div>

      <div className="mt-2 flex items-center justify-center text-[10px] text-muted-foreground">
        <div className="flex items-center gap-1">
          {TIME_RANGE_PRESETS.map((option) => (
            <button
              key={option.hours}
              type="button"
              onClick={() => handleHoursChange(option.hours)}
              className={`rounded-full border px-2 py-0.5 transition-colors ${
                selectedHours === option.hours
                  ? "border-primary/40 bg-primary/15 text-primary"
                  : "border-transparent bg-secondary/40 text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 flex h-20 items-center justify-center overflow-hidden rounded-md bg-secondary/40">
        {error ? (
          <button
            type="button"
            onClick={handleRetry}
            className="text-xs text-destructive underline-offset-2 hover:underline"
          >
            {selectedLabel}历史加载失败，点击重试
          </button>
        ) : hasAvailableData && polylinePoints ? (
          <svg
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            width="100%"
            height="100%"
            preserveAspectRatio="none"
            className="text-primary"
          >
            <polyline
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={polylinePoints}
            />
          </svg>
        ) : (
          <span
            className="text-xs text-muted-foreground"
            suppressHydrationWarning
          >
            {isLoading
              ? `正在加载${selectedLabel}历史...`
              : `暂无${selectedLabel}历史数据`}
          </span>
        )}
      </div>

      {showTypeSelector && availableLoadTypes.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[10px] text-muted-foreground">
          {availableLoadTypes.map((type) => {
            const config = LOAD_TYPE_CONFIG[type];
            const isActive = type === selectedLoadType;
            return (
              <button
                key={type}
                type="button"
                onClick={() => handleLoadTypeChange(type)}
                className="group flex items-center gap-1 transition-transform hover:scale-105"
                aria-label={`查看${config.label}历史`}
              >
                <span
                  className={`block h-2.5 w-2.5 rounded-full transition-all ${
                    isActive
                      ? `${config.color} scale-125`
                      : "bg-muted-foreground/40 group-hover:bg-muted-foreground/70"
                  }`}
                />
                <span className="hidden sm:inline">{config.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {lastUpdatedLabel ? (
        <div
          className="mt-2 text-[10px] text-muted-foreground"
          suppressHydrationWarning
        >
          更新于 {lastUpdatedLabel}
        </div>
      ) : null}
    </div>
  );
};
