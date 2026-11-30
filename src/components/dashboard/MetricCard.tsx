import { Card, CardContent } from "@/components/ui/card";
import { TrendingDown, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import type { ReactNode } from "react";
import { metricDescription } from "@/lib/metricPresentation";
import type { MetricAvailability } from "@/lib/metricAvailability";
import { metricAvailabilityLabel } from "@/lib/metricAvailabilityLabel";
import { MetricLoadingIndicator } from "@/components/dashboard/MetricLoadingIndicator";

interface MetricCardProps {
  title: string;
  value: number;
  variation?: number;
  icon: ReactNode;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  colorByValue?: boolean;
  tooltip?: string;
  unavailableReason?: string | null;
  availability?: MetricAvailability;
}

export function MetricCard({ title, value, variation, icon, prefix, suffix, decimals = 2, colorByValue, tooltip, unavailableReason, availability }: MetricCardProps) {
  const isPositive = (variation ?? 0) >= 0;
  const description = metricDescription(title, tooltip);
  const valueTone = metricValueTone(title, value);
  const metricTone = metricCategoryTone(title);
  const metricToneClasses = {
    // A moldura segue a fase; a cor semântica continua apenas no valor/variação.
    success: "border-cardBorderActive bg-primary/10 text-primary shadow-phase-glow",
    expense: "border-cardBorderActive bg-primary/10 text-primary shadow-phase-glow",
    phase: "border-cardBorderActive bg-primary/10 text-primary shadow-phase-glow",
    neutral: "border-cardBorderActive bg-primary/10 text-primary shadow-phase-glow",
  }[metricTone];
  const availabilityLabel = metricAvailabilityLabel(availability);
  const unavailable = !availabilityLabel.isAvailable;
  const statusLabel = availabilityLabel.label;
  const fullValue = unavailable ? statusLabel : `${prefix ?? ""}${Math.abs(value).toLocaleString("pt-BR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}${suffix ?? ""}`;
  const formattedLength = fullValue.length;
  const valueSize = formattedLength > 17
    ? "text-sm sm:text-base 2xl:text-lg"
    : formattedLength > 12
      ? "text-base sm:text-lg 2xl:text-xl"
      : "text-lg sm:text-xl 2xl:text-2xl";

  return (
    <Card className="dashboard-terra-card gd-metric-card group h-full min-w-0 cursor-default overflow-hidden border border-cardBorder bg-card shadow-phase-glow transition-shadow hover:shadow-phase-glow-lg" title={description} aria-label={`${title}. ${description}`}>
      <CardContent className="gd-metric-card-content flex h-full min-h-[96px] min-w-0 flex-col justify-center p-3 sm:min-h-[104px] sm:p-4 xl:min-h-[112px] xl:p-5">
        <div className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <div className="flex min-w-0 flex-col items-start justify-center gap-1 text-left">
            <p className="line-clamp-2 max-w-full break-words text-[9px] font-bold uppercase leading-[1.18] tracking-[.08em] text-muted-foreground sm:text-[10px] xl:text-xs" title={title}>{title}</p>
            <p data-value-size={formattedLength > 17 ? "long" : formattedLength > 12 ? "medium" : "regular"} className={cn("dashboard-terra-metric-value min-w-0 max-w-full overflow-hidden text-ellipsis whitespace-nowrap font-bold leading-tight tabular-nums", valueSize, unavailable && "text-muted-foreground", !unavailable && valueTone === "positive" && "text-emerald-500 dark:text-emerald-400", !unavailable && valueTone === "negative" && "text-red-500 dark:text-red-400")} title={availability?.reason || unavailableReason || fullValue}>
              {unavailable
                ? availability?.state === "loading" ? <MetricLoadingIndicator /> : statusLabel
                : <AnimatedNumber value={value} prefix={prefix} suffix={suffix} decimals={decimals} duration={700} />}
            </p>
          </div>
          <div className={cn("gd-metric-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-full border sm:h-10 sm:w-10", metricToneClasses)}>
            {icon}
          </div>
        </div>
        {variation !== undefined && (
          <div className={cn("mt-2 flex w-full min-w-0 items-center gap-1 overflow-hidden text-[10px] font-medium sm:text-xs", isPositive ? "text-emerald-600" : "text-red-500")}>
            {isPositive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
            <AnimatedNumber value={variation} prefix={isPositive ? "+" : ""} suffix="%" decimals={1} duration={500} />
            <span className="ml-1 hidden truncate font-normal text-muted-foreground sm:inline">vs período anterior</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function metricCategoryTone(title: string): "success" | "expense" | "phase" | "neutral" {
  const normalized = title.toLocaleLowerCase();
  if (/faturamento|receita|lucro|margem|vendas/.test(normalized)) return "success";
  if (/gasto|investimento|cpc|cpl|cac|cpm|despesa/.test(normalized)) return "expense";
  if (/roas|convers[aã]o|taxa/.test(normalized)) return "phase";
  return "neutral";
}

function metricValueTone(title: string, value: number): "positive" | "negative" | "neutral" {
  const normalized = title.toLocaleLowerCase();
  if (value < 0) return "negative";
  if (/cpl|cpm|cpc|cac|investimento|gasto|despesa|tr[aá]fego pago/.test(normalized)) return "negative";
  if (/receita|faturamento|lucro|margem|roas|convers[aã]o|leads|vendas|resultado|saldo/.test(normalized)) return value > 0 ? "positive" : "neutral";
  return "neutral";
}
