import {
  addEdge,
  Background,
  BackgroundVariant,
  Controls,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from "@xyflow/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTheme } from "../hooks/useTheme";
import "@xyflow/react/dist/style.css";
import { Plus, X } from "lucide-react";
import AddNodeModule from "../components/projects/AddNodeModule";

const DRAG_TYPE = "application/x-pipeline-block";

function Canvas({ projectId }) {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [panelOpen, setPanelOpen] = useState(false);
  const { theme } = useTheme();

  const { screenToFlowPosition } = useReactFlow();
  const wrapperRef = useRef(null);

  useEffect(() => {
    async function fetchCanvasData() {
      try {
        setNodes([]);
        setEdges([]);
      } catch (error) {
        console.error("Error loading canvas data:", error);
      } finally {
        setIsLoading(false);
      }
    }
    fetchCanvasData();
  }, [setNodes, setEdges]);

  const addBlockNode = useCallback(
    (block, position) => {
      setNodes((nds) =>
        nds.concat({
          id: crypto.randomUUID(),
          position,
          data: { label: block.label, block },
        })
      );
    },
    [setNodes]
  );

  const onConnect = useCallback(
    (params) => setEdges((eds) => addEdge(params, eds)),
    [setEdges]
  );

  const onDragOver = useCallback((e) => {
    e.preventDefault(); // without this, drop never fires
    e.dataTransfer.dropEffect = "copy";
  }, []);

  const onDrop = useCallback(
    (e) => {
      e.preventDefault();
      const raw = e.dataTransfer.getData(DRAG_TYPE);
      if (!raw) return;

      const block = JSON.parse(raw);
      const position = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      addBlockNode(block, position);
      setPanelOpen(false);
    },
    [screenToFlowPosition, addBlockNode]
  );

  // click-to-add: drop the node in the middle of the visible canvas
  const onSelectBlock = useCallback(
    (block) => {
      const rect = wrapperRef.current.getBoundingClientRect();
      const position = screenToFlowPosition({
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      });
      addBlockNode(block, position);
    },
    [screenToFlowPosition, addBlockNode]
  );

  return (
    <div className="flex h-full bg-white">
      <div ref={wrapperRef} className="relative min-h-0 flex-1">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onDragOver={onDragOver}
          onDrop={onDrop}
          deleteKeyCode={["Delete"]}
          fitView
          fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
          minZoom={0.2}
          maxZoom={1.5}
          colorMode={theme === "dark" ? "dark" : "light"}
          style={{ background: "#f6f6f2" }}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={22}
            size={1.5}
            color="#cfcfc6"
          />
          <Controls showInteractive={false} />
          <Panel
            position="top-left"
            className="flex flex-col gap-4"
            style={{ margin: 24 }}
          >
            <button
              onClick={() => setPanelOpen((open) => !open)}
              className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-active text-xl font-bold text-active-ink"
            >
              {panelOpen ? <X size={24} /> : <Plus size={24} />}
            </button>
            {panelOpen && (
              <AddNodeModule
                onClose={() => setPanelOpen(false)}
                onSelect={onSelectBlock}
              />
            )}
          </Panel>
        </ReactFlow>
      </div>
    </div>
  );
}

export default function CreateProjectPage(props) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  );
}