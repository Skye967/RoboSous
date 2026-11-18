import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8">
      <h1 className="font-heading text-3xl font-semibold">RoboSous</h1>
      <Button>Continue count</Button>
    </main>
  );
}
