"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

// Validated with the dataviz palette checker on both themes' surfaces. Axes and grid follow the theme via currentColor.
export const SERIES = { leads: "#4f8ef0", won: "#2fb57a" };
const AXIS = { stroke: "currentColor", tick: { fill: "currentColor", fontSize: 11 }, fontSize: 11, tickLine: false, axisLine: false } as const;

function TipBox({ title, rows }: { title: string; rows: { label: string; value: string | number; color?: string }[] }) {
  return (
    <div className="rounded-md border border-line-strong bg-raised px-2.5 py-2 text-xs shadow-xl">
      <div className="mb-1 text-muted">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2">
          {r.color && <span className="size-2 rounded-sm" style={{ background: r.color }} />}
          <span className="text-muted">{r.label}</span>
          <span className="tabular ml-auto pl-3 font-medium text-fg">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

const fmtDay = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });

export function LeadsTrend({ data }: { data: { day: string; leads: number; won: number }[] }) {
  return (
    <div>
      <div className="mb-2 flex items-center gap-4 text-[11px] text-muted" aria-hidden>
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: SERIES.leads }} />New leads</span>
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: SERIES.won }} />Won</span>
      </div>
      <div className="h-56 text-faint">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -24 }} barGap={1} barCategoryGap="22%">
            <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.12} />
            <XAxis dataKey="day" tickFormatter={fmtDay} {...AXIS} minTickGap={28} />
            <YAxis allowDecimals={false} {...AXIS} />
            <Tooltip
              cursor={{ fill: "currentColor", fillOpacity: 0.06 }}
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <TipBox title={fmtDay(String(label))} rows={[{ label: "New leads", value: payload[0]?.payload.leads, color: SERIES.leads }, { label: "Won", value: payload[0]?.payload.won, color: SERIES.won }]} />
                ) : null
              }
            />
            <Bar dataKey="leads" fill={SERIES.leads} radius={[3, 3, 0, 0]} maxBarSize={10} />
            <Bar dataKey="won" fill={SERIES.won} radius={[3, 3, 0, 0]} maxBarSize={10} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function HBars({ data, color = SERIES.leads, valueLabel = "Leads" }: { data: { label: string; value: number }[]; color?: string; valueLabel?: string }) {
  return (
    <div className="text-muted" style={{ height: Math.max(120, data.length * 30) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 28, bottom: 0, left: 0 }} barCategoryGap={6}>
          <XAxis type="number" hide allowDecimals={false} />
          <YAxis type="category" dataKey="label" width={118} {...AXIS} tick={{ fill: "currentColor", fontSize: 12 }} />
          <Tooltip cursor={{ fill: "currentColor", fillOpacity: 0.06 }} content={({ active, payload }) => (active && payload?.length ? <TipBox title={String(payload[0].payload.label)} rows={[{ label: valueLabel, value: payload[0].payload.value, color }]} /> : null)} />
          <Bar dataKey="value" fill={color} radius={[0, 4, 4, 0]} maxBarSize={16} label={{ position: "right", fill: "currentColor", fontSize: 11 }} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
