

export default function SandboxEditor() {
  const onDragStart = (e, key) => {
    e.dataTransfer.setData(DRAG_TYPE, key);
    e.dataTransfer.effectAllowed = "move";
  };
  return (
    <h2 className="px-1 pb-2 text-xs font-semibold uppercase tracking-widest text-gray-500">
      Blocks
    </h2>
  );
}
