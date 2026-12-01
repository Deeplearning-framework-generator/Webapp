import { Box } from "lucide-react";

export function BlockDraggable({ block, onClick }) {
    const onDragStart = (event) => {
        event.dataTransfer.setData("application/reactflow", JSON.stringify(block));
        event.dataTransfer.effectAllowed = "copy";
    };
    return (
    <div
      draggable
      onDragStart={onDragStart}
      onClick={() => onClick(block)}
      className="flex cursor-grab select-none flex-col gap-1 rounded-lg border border-line bg-surface p-3 hover:border-black/30 hover:shadow-sm active:cursor-grabbing"
    >
      <div className="flex items-center gap-2">
        <Box size={16} />
        <span className="text-sm font-medium">{block.label}</span>
      </div>
      {block.description && (
        <p className="line-clamp-2 text-xs opacity-60">{block.description}</p>
      )}
    </div>
    );
}