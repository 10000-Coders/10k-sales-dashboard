"use client";

/** Donut + clickable legend card, shared by the WATI Responded leads page. */

import { Cell, Label, Pie, PieChart } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { formatWatiNumber } from "@/lib/watiFormatters";
import { cn } from "@/lib/utils";

function pct(part, total) {
  if (!total) return 0;
  return Math.round((Number(part) / Number(total)) * 1000) / 10;
}

export function buildSeries(defs, values) {
  return defs.map((d) => ({
    ...d,
    name: d.label,
    value: Number(values?.[d.key]) || 0,
    fill: `var(--color-${d.key})`,
  }));
}

export function buildChartConfig(defs) {
  const config = { value: { label: "Count" } };
  for (const d of defs) {
    config[d.key] = { label: d.label, color: d.color };
  }
  return config;
}

/** Legend beside the donut: color dot · name · count · %. Scrolls when long. */
function SideLegend({ series, total, onSliceClick, activeKey }) {
  return (
    <ul className="flex min-w-0 flex-1 flex-col gap-2.5">
      {series.map((seg) => {
        const content = (
          <>
            <span
              className="mt-1.5 inline-block h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: seg.color }}
              aria-hidden
            />
            <span className="min-w-0 flex-1 truncate text-left text-foreground">{seg.label}</span>
            <span className="shrink-0 font-semibold tabular-nums text-foreground">
              {formatWatiNumber(seg.value)}
            </span>
            <span className="w-12 shrink-0 text-right tabular-nums text-muted-foreground">
              {Math.round(pct(seg.value, total))}%
            </span>
          </>
        );
        return (
          <li key={seg.key} className="text-sm">
            {onSliceClick ? (
              <button
                type="button"
                onClick={() => onSliceClick(seg)}
                className={cn(
                  "flex w-full items-baseline gap-2.5 rounded px-1 py-0.5 hover:bg-muted/60",
                  activeKey && activeKey === seg.key && "bg-muted font-medium",
                  activeKey && activeKey !== seg.key && "opacity-60"
                )}
              >
                {content}
              </button>
            ) : (
              <div className="flex items-baseline gap-2.5">{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function DonutCard({
  title,
  description,
  series,
  ringSeries,
  chartConfig,
  centerTotal,
  centerLabel,
  pctBase: pctBaseProp,
  loading,
  emptyMessage,
  /** Click a slice or legend row: (segment) => void. */
  onSliceClick,
  activeKey,
  /** @deprecated Legend is always beside the chart (image-2 layout). */
  stacked = false,
  footer,
  className,
}) {
  void stacked;
  const sliceSum = series.reduce((sum, s) => sum + s.value, 0);
  const pctBase =
    Number(pctBaseProp) > 0
      ? Number(pctBaseProp)
      : Number(centerTotal) > 0
        ? Number(centerTotal)
        : sliceSum;
  const hasData = series.some((s) => s.value > 0);
  const chartData = (ringSeries || series).filter((s) => s.value > 0);

  return (
    <Card className={className}>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent>
        {loading ? (
          <p className="py-16 text-center text-sm text-muted-foreground">Loading chart…</p>
        ) : !hasData ? (
          <p className="py-16 text-center text-sm text-muted-foreground">
            {emptyMessage || "No data for this campaign."}
          </p>
        ) : (
          <div className="flex flex-col items-stretch gap-4 sm:flex-row sm:items-center sm:gap-6">
            <ChartContainer
              config={chartConfig}
              className="mx-auto aspect-square h-[180px] w-[180px] shrink-0 sm:mx-0"
            >
              <PieChart>
                <ChartTooltip
                  cursor={false}
                  content={
                    <ChartTooltipContent
                      hideLabel
                      nameKey="key"
                      className="min-w-[10rem] gap-2"
                    />
                  }
                />
                <Pie
                  data={chartData}
                  dataKey="value"
                  nameKey="key"
                  innerRadius={58}
                  outerRadius={82}
                  paddingAngle={1.5}
                  strokeWidth={2}
                  onClick={onSliceClick ? (entry) => onSliceClick(entry?.payload || entry) : undefined}
                  className={onSliceClick ? "cursor-pointer" : undefined}
                >
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.key}
                      fill={entry.fill}
                      opacity={activeKey && activeKey !== entry.key ? 0.35 : 1}
                    />
                  ))}
                  <Label
                    content={({ viewBox }) => {
                      if (!viewBox || !("cx" in viewBox) || !("cy" in viewBox)) {
                        return null;
                      }
                      return (
                        <text
                          x={viewBox.cx}
                          y={viewBox.cy}
                          textAnchor="middle"
                          dominantBaseline="middle"
                        >
                          <tspan
                            x={viewBox.cx}
                            y={viewBox.cy}
                            className="fill-foreground text-2xl font-bold tabular-nums"
                          >
                            {formatWatiNumber(centerTotal)}
                          </tspan>
                          <tspan
                            x={viewBox.cx}
                            y={(viewBox.cy || 0) + 20}
                            className="fill-muted-foreground text-xs"
                          >
                            {centerLabel}
                          </tspan>
                        </text>
                      );
                    }}
                  />
                </Pie>
              </PieChart>
            </ChartContainer>
            <SideLegend
              series={series}
              total={pctBase || 1}
              onSliceClick={onSliceClick}
              activeKey={activeKey}
            />
          </div>
        )}
        {footer}
      </CardContent>
    </Card>
  );
}
