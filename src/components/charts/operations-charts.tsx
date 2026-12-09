"use client";

import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Badge, Panel, Progress } from "@/components/ui/primitives";
import { formatNumber, metrics, percent, resourceTotals } from "@/lib/operations";
import { useOperations } from "@/store/operations";
import { orderStatuses, priorities } from "@/types/operations";

const axis = { fill: "#64748B", fontSize: 11 };
const tooltip = { background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 8, color: "#172033", boxShadow: "0 8px 20px rgba(23,32,51,0.08)" };
const orderColors = ["#94A3B8", "#B45309", "#6D28D9", "#0369A1", "#2563EB", "#0284C7", "#15803D", "#DC2626", "#D97706", "#EA580C", "#B91C1C"];

export function DemandSupplyChart() {
  const scenario = useOperations(state => state.scenario);
  const data = resourceTotals(scenario).map(row => ({ ...row, label: row.id === "first-aid" ? "First aid" : row.id[0].toUpperCase() + row.id.slice(1) }));
  return <Panel title="Supply vs. outstanding demand" subtitle="Unreserved warehouse stock compared against remaining camp needs" className="chart-panel">
    <div className="chart-legend"><span><i style={{ background: "#2563EB" }} />Outstanding demand</span><span><i style={{ background: "#15803D" }} />Available stock</span></div>
    <div className="chart-frame" role="img" aria-label={`Outstanding demand and available stock. ${data.map(row => `${row.name}: ${row.unmet} outstanding, ${row.available} available (${row.unit})`).join("; ")}`}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={data} margin={{ left: 1, right: 12, top: 10, bottom: 1 }} barGap={5}>
          <CartesianGrid vertical={false} stroke="#E2E8F0" strokeDasharray="3 4" />
          <XAxis dataKey="label" axisLine={false} tickLine={false} tick={axis} interval={0} />
          <YAxis axisLine={false} tickLine={false} tick={axis} tickFormatter={value => value >= 1000 ? `${value / 1000}k` : value} width={34} />
          <Tooltip contentStyle={tooltip} itemStyle={{ color: "#172033" }} cursor={{ fill: "#F1F5F9" }} />
          <Bar dataKey="unmet" name="Outstanding demand" fill="#2563EB" radius={[3, 3, 0, 0]} maxBarSize={22} isAnimationActive={false} />
          <Bar dataKey="available" name="Available stock" fill="#15803D" radius={[3, 3, 0, 0]} maxBarSize={22} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  </Panel>;
}

export function OrderChart() {
  const orders = useOperations(state => state.scenario.orders);
  const data = orderStatuses.map((status, index) => ({ name: status, value: orders.filter(order => order.status === status).length, color: orderColors[index] })).filter(row => row.value);
  return <Panel title="Response plan orders" subtitle="Distribution across approval, transit, and completion" className="chart-panel">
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
  return <Panel title="Resource fulfilment breakdown" subtitle="Delivered and reserved quantities by essential supply"><div className="distribution-list">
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
  return <Panel title="Fleet & incident readiness" subtitle="Active emergencies by severity and vehicle engagement"><div className="readiness-body">
    <div className="readiness-numbers"><strong>{percent(data.engaged.length, scenario.vehicles.length)}%</strong><span>Fleet utilisation<br /><small>{data.engaged.length} engaged / {scenario.vehicles.length} vehicles</small></span></div>
    <Progress value={percent(data.engaged.length, scenario.vehicles.length)} label="Fleet utilisation" />
    <div className="severity-list">{priorities.map(priority => <div key={priority}><Badge dot>{priority}</Badge><b>{data.active.filter(incident => incident.severity === priority).length}</b></div>)}</div>
  </div></Panel>;
}
