import { ReviewWorkbenchClient } from "@/components/admin/ReviewWorkbenchClient";

export default async function AdminSessionReviewPage(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  return <ReviewWorkbenchClient sessionId={id} />;
}
