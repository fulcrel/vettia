import { CandidateInterviewClient } from "@/components/candidate/CandidateInterviewClient";

export default async function CandidateInvitePage(props: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await props.params;
  return <CandidateInterviewClient token={token} />;
}
