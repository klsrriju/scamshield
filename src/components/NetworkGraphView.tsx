import React, { useEffect, useMemo, useState } from 'react';
import { FlaskConical, Network, Search, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { SCAM_CATEGORIES } from '../shared/incidentGuides.ts';
import type { DatasetScope, GraphNode, NetworkGraphData } from '../shared/types.ts';
import { DemoBanner } from './DemoBanner.tsx';
import { CrimsonNetwork3D } from './three/CrimsonNetwork3D.tsx';
import { Button, EmptyState, Panel, Select } from './ui/Primitives.tsx';

interface NetworkGraphViewProps {
  scope: DatasetScope;
  onScopeChange: (s: DatasetScope) => void;
  onSearchIdentifier: (q: string) => void;
}

const NODE_COLORS: Record<GraphNode['type'], string> = {
  category: '#E11D48',
  phone: '#F59E0B',
  upi: '#10B981',
  url: '#EF4444',
  domain: '#F97316',
  email: '#38BDF8',
  social: '#A78BFA',
};

export function NetworkGraphView({
  scope,
  onScopeChange,
  onSearchIdentifier,
}: NetworkGraphViewProps) {
  const [data, setData] = useState<NetworkGraphData | null>(null);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setSelectedNodeId(null);
    apiRequest<NetworkGraphData>(
      `/api/intelligence/graph?scope=${scope}&category=${encodeURIComponent(categoryFilter)}`,
    )
      .then((res) => {
        if (active) setData(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [scope, categoryFilter]);

  // Deterministic two-ring layout: categories near center, identifiers on outer ring
  const positioned = useMemo(() => {
    if (!data || data.nodes.length === 0) return { nodes: [], byId: new Map<string, { x: number; y: number; node: GraphNode }>() };
    const cx = 460;
    const cy = 270;
    const catNodes = data.nodes.filter((n) => n.type === 'category');
    const idNodes = data.nodes.filter((n) => n.type !== 'category');

    const byId = new Map<string, { x: number; y: number; node: GraphNode }>();

    catNodes.forEach((node, idx) => {
      if (catNodes.length === 1) {
        byId.set(node.id, { x: cx, y: cy, node });
      } else {
        const angle = (idx / catNodes.length) * Math.PI * 2 - Math.PI / 2;
        byId.set(node.id, {
          x: cx + Math.cos(angle) * 95,
          y: cy + Math.sin(angle) * 80,
          node,
        });
      }
    });

    idNodes.forEach((node, idx) => {
      const angle = (idx / Math.max(1, idNodes.length)) * Math.PI * 2 - Math.PI / 2;
      const rx = Math.min(340, 195 + idNodes.length * 8);
      const ry = Math.min(205, 165 + idNodes.length * 3);
      byId.set(node.id, {
        x: cx + Math.cos(angle) * rx,
        y: cy + Math.sin(angle) * ry,
        node,
      });
    });

    return {
      nodes: Array.from(byId.values()),
      byId,
    };
  }, [data]);

  const selectedNode = selectedNodeId ? positioned.byId.get(selectedNodeId)?.node ?? null : null;

  return (
    <div className="space-y-6">
      {scope === 'demo' && <DemoBanner onSwitchToLive={() => onScopeChange('live')} />}

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F8ECEF]">
            Scam Network Relationship Graph
          </h1>
          <p className="text-sm text-[#B89AA3] mt-1">
            {data?.disclaimer ||
              'Edges represent reported associations across community submissions — NOT proven criminal relationships.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex items-center p-1 rounded-lg bg-[#16090D] border border-[#381822]"
            role="group"
            aria-label="Graph view mode"
          >
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === '3d'
                  ? 'bg-rose-600 text-white'
                  : 'text-[#B89AA3] hover:text-[#F8ECEF]'
              }`}
            >
              3D Orbit
            </button>
            <button
              type="button"
              onClick={() => setViewMode('2d')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === '2d'
                  ? 'bg-rose-600 text-white'
                  : 'text-[#B89AA3] hover:text-[#F8ECEF]'
              }`}
            >
              2D Graph
            </button>
          </div>
          <div className="w-48">
            <Select
              aria-label="Filter graph by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">All categories</option>
              {SCAM_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
          {viewMode === '2d' && (
            <>
              <Button
                variant="secondary"
                size="sm"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
              >
                <ZoomOut className="w-4 h-4" />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
              >
                <ZoomIn className="w-4 h-4" />
              </Button>
              <Button variant="ghost" size="sm" aria-label="Reset zoom" onClick={() => setZoom(1)}>
                <RotateCcw className="w-4 h-4" />
              </Button>
            </>
          )}
        </div>
      </div>

      {loading ? (
        <Panel className="p-16 text-center text-sm text-[#B89AA3]">
          Loading relationship graph…
        </Panel>
      ) : !data || data.nodes.length === 0 ? (
        <Panel className="p-8">
          <EmptyState
            icon={<Network className="w-5 h-5" />}
            title="No reported associations to visualize yet"
            description="Once reports with shared phone numbers, URLs, UPI IDs, or emails exist, ScamShield maps reported associations here. Switch to the isolated Demo Environment to inspect a fictional sample network."
            action={
              scope === 'live' ? (
                <Button variant="secondary" onClick={() => onScopeChange('demo')}>
                  <FlaskConical className="w-4 h-4" />
                  Explore fictional demo graph
                </Button>
              ) : undefined
            }
          />
        </Panel>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Panel className="lg:col-span-8 overflow-hidden">
            <div className="px-4 py-3 border-b border-[#381822] flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[#B89AA3]">
              {Object.entries(NODE_COLORS).map(([type, color]) => (
                <span key={type} className="inline-flex items-center gap-1.5 capitalize">
                  <span
                    className="w-2.5 h-2.5 rounded-full inline-block"
                    style={{ backgroundColor: color }}
                  />
                  {type}
                </span>
              ))}
              <span className="ml-auto text-[#8E6E78]">Line = Reported association</span>
            </div>

            {viewMode === '3d' ? (
              <CrimsonNetwork3D
                data={data}
                nodeColors={NODE_COLORS}
                selectedNodeId={selectedNodeId}
                onSelectNode={setSelectedNodeId}
              />
            ) : (
            <div className="bg-[#14080C] overflow-auto">
              <svg
                viewBox="0 0 920 540"
                className="w-full h-[460px] select-none"
                role="img"
                aria-label="Interactive network graph of reported associations between scam indicators and categories"
              >
                <g transform={`translate(460 270) scale(${zoom}) translate(-460 -270)`}>
                  {data.edges.map((edge) => {
                    const a = positioned.byId.get(edge.source);
                    const b = positioned.byId.get(edge.target);
                    if (!a || !b) return null;
                    const highlighted =
                      selectedNodeId === edge.source || selectedNodeId === edge.target;
                    return (
                      <g key={edge.id}>
                        <line
                          x1={a.x}
                          y1={a.y}
                          x2={b.x}
                          y2={b.y}
                          stroke={highlighted ? '#FB7185' : '#4F2231'}
                          strokeWidth={highlighted ? 2.2 : Math.min(2.5, 1 + edge.weight * 0.4)}
                          strokeOpacity={selectedNodeId && !highlighted ? 0.25 : 0.85}
                        />
                        {highlighted && (
                          <text
                            x={(a.x + b.x) / 2}
                            y={(a.y + b.y) / 2 - 4}
                            textAnchor="middle"
                            fill="#FDA4AF"
                            fontSize="9"
                          >
                            Reported association
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {positioned.nodes.map(({ x, y, node }) => {
                    const isSelected = selectedNodeId === node.id;
                    const radius = node.type === 'category' ? 20 : 12 + Math.min(8, node.independentCount * 2);
                    const fill = NODE_COLORS[node.type];
                    return (
                      <g
                        key={node.id}
                        transform={`translate(${x}, ${y})`}
                        className="cursor-pointer"
                        onClick={() => setSelectedNodeId(node.id)}
                      >
                        <circle
                          r={radius + (isSelected ? 4 : 0)}
                          fill={fill}
                          fillOpacity={isSelected ? 0.28 : 0.16}
                          stroke={fill}
                          strokeWidth={isSelected ? 2.5 : 1.5}
                        />
                        <circle r={4} fill={fill} />
                        <text
                          y={radius + 14}
                          textAnchor="middle"
                          fill="#E5CDD4"
                          fontSize="10"
                          className="font-mono"
                        >
                          {node.label}
                        </text>
                      </g>
                    );
                  })}
                </g>
              </svg>
            </div>
            )}
          </Panel>

          <Panel className="lg:col-span-4 p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#F8ECEF]">Node details</h2>
            {!selectedNode ? (
              <p className="text-sm text-[#B89AA3] leading-relaxed">
                Click any identifier or category node on the graph to view its masked details, independent report count, and reported associations.
              </p>
            ) : (
              <div className="space-y-4">
                <div>
                  <p className="text-xs text-[#8E6E78] capitalize">{selectedNode.type}</p>
                  <p className="font-mono text-sm text-[#F8ECEF] break-all mt-0.5">
                    {selectedNode.fullMaskedLabel}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#381822]">
                  <div>
                    <p className="text-xs text-[#8E6E78]">Independent</p>
                    <p className="font-mono text-lg font-semibold tabular-nums text-[#F8ECEF]">
                      {selectedNode.independentCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#8E6E78]">Total linked</p>
                    <p className="font-mono text-lg font-semibold tabular-nums text-[#B89AA3]">
                      {selectedNode.reportCount}
                    </p>
                  </div>
                </div>
                {selectedNode.neutralStatuses && selectedNode.neutralStatuses.length > 0 && (
                  <div className="text-xs text-[#B89AA3]">
                    <span className="text-[#8E6E78]">Statuses: </span>
                    {selectedNode.neutralStatuses.join(', ')}
                  </div>
                )}
                <p className="text-xs text-[#8E6E78] leading-relaxed pt-2 border-t border-[#381822]">
                  Connections represent reported associations submitted inside the same incident report. They do not confirm criminal links.
                </p>
                {selectedNode.type !== 'category' && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="w-full"
                    onClick={() => onSearchIdentifier(selectedNode.fullMaskedLabel.replace(/•+/g, ''))}
                  >
                    <Search className="w-3.5 h-3.5" />
                    Search related reports
                  </Button>
                )}
              </div>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
