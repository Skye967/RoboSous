import { ToolSwitcher } from "./tool-switcher";

export default function Today() {
  return (
    <div className="flex flex-1 flex-col gap-3.5">
      <header className="flex flex-col gap-1">
        <ToolSwitcher />
        <h1 className="pt-2.5 font-heading text-3xl font-semibold tracking-tight">
          Good evening, Chef
        </h1>
      </header>
    </div>
  );
}
