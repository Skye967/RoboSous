import { ItemScreen } from "../item-screen";

export default function EditItem({ params }: PageProps<"/order/guide/[id]">) {
  return <ItemScreen id={params.then((p) => p.id)} />;
}
