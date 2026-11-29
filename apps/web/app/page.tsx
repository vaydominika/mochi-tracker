import { WebAccountApplication } from "./account-client";

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  return <WebAccountApplication autoGoogle={params.provider === "google"} authError={typeof params.error === "string" ? params.error : ""} />;
}
