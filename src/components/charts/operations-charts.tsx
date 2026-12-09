"use client";

import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Badge, Panel, Progress } from "@/components/ui/primitives";
import { formatNumber, metrics, percent, resourceTotals } from "@/lib/operations";
import { useOperations } from "@/store/operations";
import { orderStatuses, priorities } from "@/types/operations";

const axis = { fill: "#91a4ba", fontSize: 11 };
const tooltip = { background: "#111b29", border: "1px solid #2b3c50", borderRadius: 8, color: "#f1f5f9" };
const orderColors = ["#64748b", "#f59e0b", "#a78bfa", "#60a5fa", "#38bdf8", "#0ea5e9", "#2dd4bf", "#f87171", "#fbbf24", "#fb923c", "#ef4444"];

export function DemandSupplyChart() {
  const scenario = useOperations(state => state.scenario);
  const data = resourceTotals(scenario).map(row => ({ ...row, label: row.id === "first-aid" ? "First aid" : row.id[0].toUpperCase() + row.id.slice(1) }));
  return <Panel title="Demand vs. available supply" subtitle="Outstanding and unreserved units across all suppliers" className="chart-panel">
    <div className="chart-legend"><span><i style={{ background: "#38bdf8" }} />Outstanding demand</span><span><i style={{ background: "#2dd4bf" }} />Available stock</span></div>
    <div className="chart-frame" role="img" aria-label={`Outstanding demand and available stock. ${data.map(row => `${row.name}: ${row.unmet} outstanding, ${row.available} available (${row.unit})`).join("; ")}`}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={data} margin={{ left: 1, right: 12, top: 10, bottom: 1 }} barGap={5}>
          <CartesianGrid vertical={false} stroke="#253446" strokeDasharray="3 4" />
          <XAxis dataKey="label" axisLine={false} tickLine={false} tick={axis} interval={0} />
          <YAxis axisLine={false} tickLine={false} tick={axis} tickFormatter={value => value >= 1000 ? `${value / 1000}k` : value} width={34} />
          <Tooltip contentStyle={tooltip} itemStyle={{ color: "#f1f5f9" }} cursor={{ fill: "#182535" }} />
          <Bar dataKey="unmet" name="Outstanding demand" fill="#38bdf8" radius={[3, 3, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          <Bar dataKey="available" name="Available stock" fill="#2dd4bf" radius={[3, 3, 0, 0]} maxBarSize={24} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  </Panel>;
}

export function OrderChart() {
  const orders = useOperations(state => state.scenario.orders);
  const data = orderStatuses.map((status, index) => ({ name: status, value: orders.filter(order => order.status === status).length, color: orderColors[index] })).filter(row => row.value);
  return <Panel title="Relief orders" subtitle="Current lifecycle distribution" className="chart-panel">
    <div className="order-chart">
      <div className="donut-frame" role="img" aria-label={data.map(row => `${row.name} ${row.value}`).join(", ")}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}><PieChart>
          <Pie data={data} dataKey="value" innerRadius="62%" outerRadius="91%" paddingAngle={3} stroke="none" isAnimationActive={false}>
            {data.map(row => <Cell key={row.name} fill={row.color} />)}
          </Pie><Tooltip contentStyle={tooltip} />
        </PieChart></ResponsiveContainer>
        <div className="donut-label"><strong>{orders.length}</strong><small>ORDERS</small></div>
      </div>
      <div className="order-chart-key">{data.map(row => <div key={row.name}><i style={{ background: row.color }} /><span>{row.name}</span><b>{row.value}</b></div>)}</div>
    </div>
  </Panel>;
}

export function DistributionPanel() {
  const scenario = useOperations(state => state.scenario);
  return <Panel title="Resource distribution" subtitle="Delivered and reserved quantities by resource"><div className="distribution-list">
    {resourceTotals(scenario).map(row => <div className="distribution-entry" key={row.id}><div>
      <span><i style={{ background: row.color }} />{row.name}</span><b>{formatNumber(row.delivered)} delivered · {formatNumber(row.reserved)} reserved</b></div>
      <Progress value={percent(row.delivered + row.reserved, row.required)} label={`${row.name} allocated percentage`} />
    </div>)}
  </div></Panel>;
}

export function ReadinessPanel() {
  const scenario = useOperations(state => state.scenario);
  const operationId = useOperations(state => state.preferences.operationId);
  const data = metrics(scenario, operationId);
  return <Panel title="Response readiness" subtitle="Incident severity and fleet utilisation"><div className="readiness-body">
    <div className="readiness-numbers"><strong>{percent(data.engaged.length, scenario.vehicles.length)}%</strong><span>Fleet utilisation<br /><small>{data.engaged.length} engaged / {scenario.vehicles.length} vehicles</small></span></div>
    <Progress value={percent(data.engaged.length, scenario.vehicles.length)} label="Fleet utilisation" />
    <div className="severity-list">{priorities.map(priority => <div key={priority}><Badge dot>{priority}</Badge><b>{data.active.filter(incident => incident.severity === priority).length}</b></div>)}</div>
  </div></Panel>;
}
